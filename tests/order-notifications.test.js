const assert = require('node:assert/strict');
const { test } = require('node:test');
const nodemailer = require('nodemailer');
const ORDER_EMAIL = require('../core/order-email.js');

process.env.CRM_SMTP_HOST = 'smtp.example.test';
process.env.CRM_SMTP_PORT = '587';
process.env.CRM_SMTP_USER = 'financeiro@printpixel.pt';
process.env.CRM_SMTP_PASSWORD = 'test-password';
const sent = [];
let failNext = false;
nodemailer.createTransport = () => ({ sendMail: async message => {
  if (failNext) { failNext = false; throw new Error('SMTP temporariamente indisponível'); }
  sent.push(message);
  return { messageId: `test-${sent.length}` };
} });
const { app } = require('../server.js');
const { db } = require('../firebase.js');

test('modelo de email valida o destinatário e escapa dados do pedido', () => {
  assert.equal(ORDER_EMAIL.validEmail('cliente@example.com'), 'cliente@example.com');
  assert.equal(ORDER_EMAIL.validEmail('invalido'), '');
  const message = ORDER_EMAIL.composeOrderStatusEmail({ numero: '<script>', cliente: 'Ana' }, 'pronto_levantamento');
  assert.match(message.subject, /Pronto para levantamento/);
  assert.match(message.html, /&lt;script&gt;/);
  assert.doesNotMatch(message.html, /<script>/);
  assert.match(message.text, /Rua Francisco Alexandre Ferreira, 207 R\/C, 4400-469 Vila Nova de Gaia/);
  assert.match(message.text, /09:00–14:00 e 15:00–18:00/);
  assert.match(message.html, /Ver no Google Maps/);
  const otherStatus = ORDER_EMAIL.composeOrderStatusEmail({ numero: 'PP-1' }, 'aceite');
  assert.doesNotMatch(otherStatus.text, /Local de levantamento/);
  const review = ORDER_EMAIL.composeOrderStatusEmail({ numero: 'PP-1', cliente: 'Ana' }, 'avaliacao_google');
  assert.match(review.subject, /Avalie-nos no Google/);
  assert.match(review.text, /1 a 5 estrelas e deixar um comentário/);
  assert.match(review.html, /☆ ☆ ☆ ☆ ☆/);
  assert.match(review.html, /Avaliar no Google/);
  assert.match(review.html, /search\.google\.com\/local\/writereview\?placeid=ChIJY8xSxwFlJA0ReQ-tByjkD0s/);
});

test('operador escolhe notificar ao mudar estado e pode reenviar o estado atual', async () => {
  const id = 'manual-order-email-1';
  await db.collection('events').doc(id).set({ schema: 'pedido', payload: { numero: 'PP-100', cliente: 'Ana Silva', email: 'ana@example.com', status: 'pendente' }, timestamp: new Date().toISOString(), deleted: false });
  const server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (path, body) => {
    const response = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };
  try {
    const settings = await (await fetch(`${base}/api/orders/notification-settings`)).json();
    assert.equal(settings.configured, true);
    const changed = await post(`/api/orders/${id}/status`, { status: 'processamento', notifyCustomer: true });
    assert.equal(changed.status, 200);
    assert.equal(changed.body.notification.status, 'sent');
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, 'ana@example.com');
    assert.match(sent[0].text, /já está em produção/);
    assert.equal((await db.collection('events').doc(id).get()).data().payload.status, 'processamento');

    const duplicate = await post(`/api/orders/${id}/status`, { status: 'processamento', notifyCustomer: true });
    assert.equal(duplicate.status, 409);
    assert.equal(sent.length, 1);

    const resent = await post(`/api/orders/${id}/notify`, {});
    assert.equal(resent.body.notification.status, 'sent');
    assert.equal(sent.length, 2);

    const silent = await post(`/api/orders/${id}/status`, { status: 'pronto_levantamento', notifyCustomer: false });
    assert.equal(silent.status, 200);
    assert.equal(silent.body.notification, null);
    assert.equal(sent.length, 2);

    const form = await post('/api/database/commit', {
      schema: 'pedido', pageId: 'novo_pedido', notifyCustomer: true,
      payload: { numero: 'PP-101', cliente: 'Bruno', email: 'bruno@example.com', status: 'aceite' }
    });
    assert.equal(form.status, 200);
    assert.equal(form.body.notification.status, 'sent');
    assert.equal(sent[2].to, 'bruno@example.com');
    assert.match(sent[2].subject, /Pedido aceite/);

    const missingEmail = await post('/api/database/commit', {
      schema: 'pedido', pageId: 'novo_pedido', notifyCustomer: true,
      payload: { numero: 'PP-102', cliente: 'Sem email', status: 'aceite' }
    });
    assert.equal(missingEmail.status, 422);
    assert.equal(sent.length, 3);

    failNext = true;
    const queued = await post(`/api/orders/${id}/status`, { status: 'enviado', notifyCustomer: true });
    assert.equal(queued.status, 200);
    assert.equal(queued.body.notification.status, 'queued');
    const jobId = queued.body.notification.jobId;
    assert.equal((await db.collection('integration_jobs').doc(jobId).get()).data().status, 'retry_wait');
    assert.equal(sent.length, 3);
    assert.equal((await post(`/api/integration-jobs/${jobId}/retry`, {})).status, 200);
    const processed = await post(`/api/integration-jobs/${jobId}/process`, {});
    assert.equal(processed.body.job.status, 'succeeded');
    assert.equal(sent.length, 4);

    const delivered = await post(`/api/orders/${id}/status`, { status: 'entregue', notifyCustomer: false });
    assert.equal(delivered.status, 200);
    const reviewInvite = await post(`/api/orders/${id}/status`, { status: 'avaliacao_google', notifyCustomer: true });
    assert.equal(reviewInvite.status, 200);
    assert.equal(reviewInvite.body.notification.status, 'sent');
    assert.equal((await db.collection('events').doc(id).get()).data().payload.status, 'avaliacao_google');
    assert.equal(sent.length, 5);
    assert.equal(sent[4].to, 'ana@example.com');
    assert.match(sent[4].html, /Avaliar no Google/);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
