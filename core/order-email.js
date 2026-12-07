const STATUS_LABELS = Object.freeze({
  pendente: 'Pedido recebido',
  aceite: 'Pedido aceite',
  processamento: 'Em produção',
  concluido: 'Produção concluída',
  pronto_levantamento: 'Pronto para levantamento',
  enviado: 'Pedido enviado',
  entregue: 'Pedido entregue',
  avaliacao_google: 'Avalie-nos no Google',
  cancelado: 'Pedido cancelado'
});

const STATUS_MESSAGES = Object.freeze({
  pendente: 'Recebemos o seu pedido e estamos a verificar os detalhes. Enviaremos uma nova atualização quando avançar para produção.',
  aceite: 'O seu pedido foi aceite. Estamos a preparar a produção e avisaremos quando avançar para a próxima etapa.',
  processamento: 'O seu pedido foi aceite e já está em produção. Avisaremos quando estiver pronto.',
  concluido: 'A produção do seu pedido foi concluída. Entraremos em contacto com os próximos passos de entrega ou levantamento.',
  pronto_levantamento: 'O seu pedido está pronto para levantamento. Pode recolhê-lo na nossa loja durante o horário indicado abaixo.',
  enviado: 'O seu pedido foi enviado. Avisaremos quando a entrega estiver concluída.',
  entregue: 'O seu pedido foi entregue. Obrigado por escolher a Print Pixel Studio.',
  avaliacao_google: 'Obrigado por escolher a Print Pixel Studio. Gostaríamos de conhecer a sua experiência. No Google, pode atribuir de 1 a 5 estrelas e deixar um comentário com a sua opinião.',
  cancelado: 'O seu pedido foi cancelado. Se tiver alguma dúvida, responda a este email.'
});

const GOOGLE_REVIEW_URL = 'https://search.google.com/local/writereview?placeid=ChIJY8xSxwFlJA0ReQ-tByjkD0s';

function validEmail(value) {
  const email = String(value || '').trim();
  return email.length <= 254 && /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,63}$/.test(email) ? email : '';
}

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function composeOrderStatusEmail(order = {}, status = '') {
  if (!Object.hasOwn(STATUS_LABELS, status)) throw new Error('Estado do pedido inválido para email.');
  const number = String(order.numero || order.id || 'sem número').replace(/[\r\n]/g, ' ').trim().slice(0, 100);
  const firstName = String(order.cliente || '').trim().split(/\s+/)[0].slice(0, 80);
  const greeting = firstName ? `Olá ${firstName},` : 'Olá,';
  const subject = `${STATUS_LABELS[status]} · Pedido ${number} | Print Pixel Studio`;
  const pickup = status === 'pronto_levantamento';
  const pickupAddress = 'Rua Francisco Alexandre Ferreira, 207 R/C, 4400-469 Vila Nova de Gaia';
  const pickupHours = 'Segunda a sexta-feira: 09:00–14:00 e 15:00–18:00. Sábado e domingo: encerrado.';
  const pickupMapUrl = 'https://www.google.com/maps/search/?api=1&query=Rua+Francisco+Alexandre+Ferreira+207+4400-469+Vila+Nova+de+Gaia';
  const pickupText = pickup ? `\n\nLocal de levantamento: Print Pixel Studio\n${pickupAddress}\nHorário de levantamento: ${pickupHours}\nVer no Google Maps: ${pickupMapUrl}\nEm feriados, confirme o horário antes de se deslocar.` : '';
  const pickupHtml = pickup ? `<p><strong>Local de levantamento</strong><br>Print Pixel Studio<br>${escapeHtml(pickupAddress)}<br><a href="${pickupMapUrl}">Ver no Google Maps</a></p><p><strong>Horário de levantamento</strong><br>${escapeHtml(pickupHours)}<br><small>Em feriados, confirme o horário antes de se deslocar.</small></p>` : '';
  const review = status === 'avaliacao_google';
  const reviewText = review ? `\n\nAvaliar no Google (estrelas e comentário): ${GOOGLE_REVIEW_URL}\nA sua opinião sincera ajuda-nos a melhorar.` : '';
  const reviewHtml = review ? `<p style="font-size:27px;color:#e8a820;letter-spacing:3px" aria-label="Avaliação de uma a cinco estrelas">☆ ☆ ☆ ☆ ☆</p><p><a href="${GOOGLE_REVIEW_URL}" style="display:inline-block;background:#0a7892;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;font-weight:bold">Avaliar no Google</a></p><p>Escolha de 1 a 5 estrelas e escreva o seu comentário diretamente no Google. A sua opinião sincera ajuda-nos a melhorar.</p>` : '';
  const text = `${greeting}\n\n${STATUS_MESSAGES[status]}\n\nPedido: ${number}\nEstado: ${STATUS_LABELS[status]}${pickupText}${reviewText}\n\nSe tiver alguma dúvida, responda a este email.\n\nPrint Pixel Studio`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#17212b;line-height:1.6"><h1 style="color:#0a7892;font-size:24px">${escapeHtml(STATUS_LABELS[status])}</h1><p>${escapeHtml(greeting)}</p><p>${escapeHtml(STATUS_MESSAGES[status])}</p><p><strong>Pedido:</strong> ${escapeHtml(number)}<br><strong>Estado:</strong> ${escapeHtml(STATUS_LABELS[status])}</p>${pickupHtml}${reviewHtml}<p>Se tiver alguma dúvida, responda a este email.</p><p style="border-top:1px solid #d5e0e5;padding-top:16px">Print Pixel Studio</p></div>`;
  return { subject, text, html };
}

module.exports = { STATUS_LABELS, composeOrderStatusEmail, validEmail };
