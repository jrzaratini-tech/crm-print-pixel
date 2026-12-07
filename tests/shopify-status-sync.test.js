const assert = require('node:assert/strict');
const { test } = require('node:test');

process.env.SHOPIFY_SHOP_DOMAIN = 'print-pixel.myshopify.com';
process.env.SHOPIFY_ADMIN_ACCESS_TOKEN = 'test-token';
const { app } = require('../server.js');
const { db } = require('../firebase.js');

test('mudança do estado no CRM atualiza o pedido Shopify e não repete sem transição', async () => {
  const originalFetch = global.fetch;
  const requests = [];
  let server;
  try {
    global.fetch = async (url, options) => {
      if (!String(url).startsWith('https://print-pixel.myshopify.com/')) return originalFetch(url, options);
      requests.push(JSON.parse(options.body));
      return new Response(JSON.stringify({ data: {
        tagsRemove: { userErrors: [] },
        metafieldsSet: { userErrors: [] },
        tagsAdd: { node: { id: 'gid://shopify/Order/88001' }, userErrors: [] }
      } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    await db.collection('events').doc('shopify-order-88001').set({
      schema: 'pedido', payload: { source: 'shopify', externalOrderId: '88001', status: 'pendente' },
      timestamp: new Date().toISOString(), deleted: false
    });
    server = app.listen(0);
    await new Promise(resolve => server.once('listening', resolve));
    const url = `http://127.0.0.1:${server.address().port}/api/database/commit`;
    const commit = () => originalFetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'shopify-order-88001', schema: 'pedido', pageId: 'pedidos', payload: { status: 'processamento' } })
    });
    const first = await commit();
    const firstBody = await first.json();
    assert.equal(first.status, 200);
    assert.equal(firstBody.shopifySync?.status, 'synced');
    assert.equal(requests.length, 1);
    assert.deepEqual(requests[0].variables.add, ['CRM: Em processamento']);
    assert.equal(requests[0].variables.metafields[0].value, 'processamento');
    const secondBody = await (await commit()).json();
    assert.equal(secondBody.shopifySync, undefined);
    assert.equal(requests.length, 1);
  } finally {
    global.fetch = originalFetch;
    if (server) await new Promise(resolve => server.close(resolve));
  }
});

test('falha da API Shopify mantém o estado no CRM e deixa tarefa para repetição', async () => {
  const originalFetch = global.fetch;
  let server;
  try {
    global.fetch = (url, options) => String(url).startsWith('https://print-pixel.myshopify.com/')
      ? Promise.resolve(new Response(JSON.stringify({ errors: [{ message: 'Serviço indisponível' }] }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      : originalFetch(url, options);
    await db.collection('events').doc('shopify-order-88002').set({
      schema: 'pedido', payload: { source: 'shopify', externalOrderId: '88002', status: 'pendente' },
      timestamp: new Date().toISOString(), deleted: false
    });
    server = app.listen(0);
    await new Promise(resolve => server.once('listening', resolve));
    const response = await originalFetch(`http://127.0.0.1:${server.address().port}/api/database/commit`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'shopify-order-88002', schema: 'pedido', payload: { status: 'processamento' } })
    });
    const body = await response.json();
    assert.equal(body.shopifySync?.status, 'queued');
    assert.equal((await db.collection('events').doc('shopify-order-88002').get()).data().payload.status, 'processamento');
    const job = await db.collection('integration_jobs').doc(body.shopifySync.jobId).get();
    assert.equal(job.data().status, 'retry_wait');
  } finally {
    global.fetch = originalFetch;
    if (server) await new Promise(resolve => server.close(resolve));
  }
});
