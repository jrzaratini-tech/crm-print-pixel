(() => {
  'use strict';

  const TOKEN_KEY = 'printpixel_producao_token';
  let token = localStorage.getItem(TOKEN_KEY) || '';
  let assignments = [];
  let tasks = [];
  let currentWorker = null;
  let currentOrderId = '';
  let deferredInstall = null;
  const $ = id => document.getElementById(id);
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const money = value => Number(value || 0).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });
  const auth = () => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });

  async function api(path, options = {}) {
    const response = await fetch(path, { ...options, headers: { ...auth(), ...(options.headers || {}) } });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.message || 'Nao foi possivel concluir a operacao.');
    return body;
  }

  function showNotice(message) {
    $('notice').textContent = message;
    $('notice').hidden = false;
  }

  function showLogin(message = '') {
    token = '';
    localStorage.removeItem(TOKEN_KEY);
    $('appShell').hidden = true;
    $('logoutBtn').hidden = true;
    $('loginShell').hidden = false;
    $('loginNotice').hidden = !message;
    $('loginNotice').textContent = message;
  }

  function showApp() {
    $('loginShell').hidden = true;
    $('appShell').hidden = false;
    $('logoutBtn').hidden = false;
  }

  function isDone(assignment) {
    if (assignment.extraPayment) return true;
    return assignment.steps.length > 0 && assignment.steps.every(step => step.done);
  }

  function orderStatus(assignment) {
    return String(assignment.order?.status || 'pendente').toLowerCase();
  }

  function isOrderClosed(assignment) {
    return ['concluido', 'entregue'].includes(orderStatus(assignment));
  }

  function isOrderCancelled(assignment) {
    return orderStatus(assignment) === 'cancelado';
  }

  function isOrderDelivered(assignment) {
    return orderStatus(assignment) === 'entregue';
  }

  function isPaid(assignment) {
    return assignment.paymentStatus === 'paid';
  }

  function groupAssignments() {
    const unpaid = assignments.filter(item => !isPaid(item));
    return {
      open: unpaid.filter(item => !item.extraPayment && !isOrderCancelled(item) && !isOrderClosed(item) && !isDone(item)).sort(compareOperationalPriority),
      ready: unpaid.filter(item => !item.extraPayment && orderStatus(item) === 'concluido' && !isDone(item)).sort((first, second) => operationalInfo(first).weight - operationalInfo(second).weight),
      receivable: unpaid.filter(item => item.extraPayment || (!isOrderCancelled(item) && isDone(item))),
      history: assignments.filter(item => isPaid(item) || isOrderCancelled(item) || (isOrderDelivered(item) && !isDone(item)))
    };
  }

  function parseOperationalDate(value, endOfDay = false) {
    if (!value) return null;
    const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const date = match
      ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0)
      : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function sameDay(first, second) {
    return first && second && first.getFullYear() === second.getFullYear() && first.getMonth() === second.getMonth() && first.getDate() === second.getDate();
  }

  function operationalInfo(assignment) {
    const status = orderStatus(assignment);
    if (status === 'concluido') return { weight: 6, kind: 'ready', label: 'Pronto para entregar' };
    if (status === 'entregue') return { weight: 7, kind: 'ready', label: 'Entregue' };
    if (status === 'cancelado') return { weight: 8, kind: 'ready', label: 'Cancelado' };
    const now = new Date();
    const due = parseOperationalDate(assignment.order?.dataEntrega, true);
    if (due && due < now) {
      const days = Math.max(1, Math.ceil((now - due) / 86400000));
      return { weight: 0, kind: 'urgent', label: `Atrasado ${days} dia${days === 1 ? '' : 's'}`, due };
    }
    if (due && sameDay(due, now)) return { weight: 1, kind: 'urgent', label: 'Entrega hoje', due };
    return { weight: status === 'processamento' ? 2 : 3, kind: 'open', label: status === 'processamento' ? 'Em produção' : 'Por produzir', due };
  }

  function compareOperationalPriority(first, second) {
    const a = operationalInfo(first);
    const b = operationalInfo(second);
    if (a.weight !== b.weight) return a.weight - b.weight;
    const dueDifference = (a.due?.getTime() ?? Number.MAX_SAFE_INTEGER) - (b.due?.getTime() ?? Number.MAX_SAFE_INTEGER);
    if (dueDifference) return dueDifference;
    return (parseOperationalDate(first.order?.dataEntrada)?.getTime() || 0) - (parseOperationalDate(second.order?.dataEntrada)?.getTime() || 0);
  }

  function sumCommission(list) {
    return list.reduce((sum, item) => sum + (Number(item.commission) || 0), 0);
  }

  function assignedStepValue(assignment) {
    if (assignment.extraPayment) return Number(assignment.commission) || 0;
    const workerId = currentWorker?.id || '';
    return (assignment.steps || [])
      .filter(step => step.done && (!step.completedByWorkerId || step.completedByWorkerId === workerId))
      .reduce((sum, step) => sum + (Number(step.commissionValue) || 0), 0);
  }

  function renderCard(assignment, status) {
    const order = assignment.order;
    const card = document.createElement('article');
    const operation = operationalInfo(assignment);
    card.className = `order ${status} ${operation.kind === 'urgent' ? 'urgent' : ''}`;
    const historyLabel = isPaid(assignment) ? 'Pago' : isOrderCancelled(assignment) ? 'Cancelado' : operation.label;
    const label = status === 'history' ? historyLabel : status === 'done' ? 'A receber' : operation.label;
    const tagClass = status === 'history' ? (isPaid(assignment) ? 'paid' : 'ready') : status === 'done' ? 'waiting' : status === 'ready' ? 'ready' : operation.kind === 'urgent' ? 'urgent' : '';
    if (assignment.extraPayment) {
      card.innerHTML = `
      <div class="row">
        <div>
          <h2>Pagamento extra</h2>
          <p>${escapeHtml(assignment.description || 'Credito adicional')}</p>
        </div>
        <span class="tag ${tagClass}">${label}</span>
      </div>
      <div class="meta">
        <span>Valor: ${money(assignment.commission)}</span>
        <span>${isPaid(assignment) ? `Pago em ${new Date(assignment.paidAt).toLocaleDateString('pt-PT')}` : 'Aguardando pagamento'}</span>
      </div>
      <button type="button">${status === 'history' ? 'Abrir historico' : 'Ver detalhe'}</button>`;
      card.querySelector('button').addEventListener('click', () => openOrder(assignment.id));
      return card;
    }
    card.innerHTML = `
      <div class="row">
        <div>
          <h2>${escapeHtml(order.numero)}</h2>
          <p>${escapeHtml(assignment.product?.nome || 'Servico geral da O.S.')} - ${escapeHtml(order.cliente)}</p>
        </div>
        <span class="tag ${tagClass}">${label}</span>
      </div>
      <div class="meta">
        <span>Entrega: ${escapeHtml(order.dataEntrega || 'Nao definida')}</span>
        <span>Estado no CRM: ${escapeHtml(operation.label)}</span>
        <span>Comissao total: ${money(assignment.commission)}</span>
        <span>Ja atribuido: ${money(assignedStepValue(assignment))}</span>
        <span>${assignment.steps.filter(step => step.done).length}/${assignment.steps.length} etapas</span>
        <span>${isPaid(assignment) ? `Pago em ${new Date(assignment.paidAt).toLocaleDateString('pt-PT')}` : escapeHtml(order.empresa || '')}</span>
      </div>
      <button type="button">${status === 'history' ? 'Abrir historico' : status === 'ready' ? 'Ver trabalho pronto' : 'Abrir trabalho'}</button>`;
    card.querySelector('button').addEventListener('click', () => openOrder(assignment.id));
    return card;
  }

  function renderList(id, list, status, emptyMessage) {
    const node = $(id);
    node.replaceChildren();
    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'list-empty';
      empty.textContent = emptyMessage;
      node.append(empty);
      return;
    }
    list.forEach(assignment => node.append(renderCard(assignment, status)));
  }

  function render() {
    const grouped = groupAssignments();
    const activeAssignments = [...grouped.open, ...grouped.ready, ...grouped.receivable];
    const activeTasks = tasks.filter(task => task.paymentStatus !== 'paid' && task.status !== 'cancelled');
    const assignedTasks = tasks.filter(task => task.status === 'assigned');
    const completedTasks = tasks.filter(task => task.status === 'completed' && task.paymentStatus !== 'paid');
    const paidTasks = tasks.filter(task => task.paymentStatus === 'paid');
    $('totalCount').textContent = activeAssignments.length + activeTasks.length;
    $('openCount').textContent = grouped.open.length + assignedTasks.length;
    $('readyCount').textContent = grouped.ready.length;
    $('doneCount').textContent = grouped.receivable.length + completedTasks.length;
    $('paidCount').textContent = grouped.history.length + paidTasks.length;
    $('assignedValue').textContent = money(sumCommission(activeAssignments) + assignedTasks.reduce((sum, task) => sum + Number(task.amount || 0), 0));
    $('receivableValue').textContent = money(sumCommission(grouped.receivable) + completedTasks.reduce((sum, task) => sum + Number(task.amount || 0), 0));
    if (!activeAssignments.length && !activeTasks.length) showNotice('Nenhum trabalho ativo foi direcionado para voce neste momento.');
    else $('notice').hidden = true;
    renderList('openList', grouped.open, 'open', 'Nenhum trabalho aguardando produção.');
    $('readySection').hidden = grouped.ready.length === 0;
    renderList('readyList', grouped.ready, 'ready', 'Nenhum trabalho pronto para entrega.');
    renderList('receivableList', grouped.receivable, 'done', 'Nenhum trabalho concluido aguardando pagamento.');
    renderList('paidList', grouped.history, 'history', 'Nenhum trabalho no historico.');
    renderTasks();
  }

  function renderTasks() {
    const visibleTasks = tasks.filter(task => task.paymentStatus !== 'paid' && task.status !== 'cancelled');
    const paidTasks = tasks.filter(task => task.paymentStatus === 'paid');
    $('taskSection').hidden = visibleTasks.length === 0;
    $('taskList').replaceChildren();
    [...visibleTasks.map(task => ({ task, target: $('taskList') })), ...paidTasks.map(task => ({ task, target: $('paidList') }))].forEach(({ task, target }) => {
      const card = document.createElement('article');
      const taskPaid = task.paymentStatus === 'paid';
      const canComplete = task.canComplete === true || (task.status === 'assigned' && task.assignedWorkerId === currentWorker?.id);
      card.className = `order ${taskPaid ? 'paid' : task.status === 'completed' ? 'done' : task.status === 'assigned' ? 'ready' : ''}`;
      const rejected = (task.rejectedWorkerIds || []).includes(currentWorker?.id);
      const status = taskPaid ? 'Pago'
        : task.status === 'completed' ? 'Concluída — a pagar'
        : task.status === 'assigned' ? 'Em processo'
          : rejected ? 'Oferta recusada' : 'Nova oferta';
      card.innerHTML = `
        <div class="row"><div><h2>${escapeHtml(task.title)}</h2><p>${escapeHtml(task.description || 'Sem instruções adicionais')}</p></div><span class="tag ${taskPaid ? 'paid' : task.status === 'completed' ? 'waiting' : task.status === 'assigned' ? 'ready' : 'waiting'}">${status}</span></div>
        <div class="meta"><span>Valor: ${money(task.amount)}</span><span>${task.candidateWorkerIds?.length > 1 ? 'Oferta enviada a várias pessoas' : 'Oferta individual'}</span></div>
        <div class="task-actions">
          ${task.status === 'offered' && !rejected ? '<button type="button" data-task-accept>Aceitar</button><button type="button" class="secondary" data-task-reject>Recusar</button>' : ''}
          ${canComplete ? '<button type="button" data-task-complete>Concluir tarefa</button>' : ''}
          ${task.status === 'completed' && !taskPaid ? '<span class="task-result">Conclusão enviada. Aguardando pagamento.</span>' : ''}
          ${taskPaid ? `<span class="task-result">Pago${task.paidAt ? ` em ${new Date(task.paidAt).toLocaleDateString('pt-PT')}` : ''}.</span>` : ''}
        </div>`;
      card.querySelector('[data-task-accept]')?.addEventListener('click', () => answerTask(task.id, 'accept'));
      card.querySelector('[data-task-reject]')?.addEventListener('click', () => answerTask(task.id, 'reject'));
      card.querySelector('[data-task-complete]')?.addEventListener('click', () => completeTask(task.id));
      target.append(card);
    });
  }

  async function answerTask(id, response) {
    if (response === 'reject' && !confirm('Recusar esta tarefa?')) return;
    try {
      await api(`/api/colaborador/tarefas/${encodeURIComponent(id)}/resposta`, { method: 'POST', body: JSON.stringify({ response }) });
      await load();
      if (response === 'accept') showNotice('Tarefa aceita. Ela agora ficou reservada para você.');
    } catch (error) {
      alert(error.message);
      await load();
    }
  }

  async function completeTask(id) {
    if (!confirm('Confirmar que terminou esta tarefa? Depois disso, ela será enviada para A Pagar.')) return;
    try {
      await api(`/api/colaborador/tarefas/${encodeURIComponent(id)}/concluir`, { method: 'POST', body: '{}' });
      await load();
      showNotice('Tarefa concluída. O valor já foi enviado para A Pagar.');
    } catch (error) {
      alert(error.message);
    }
  }

  async function load() {
    if (!token) return showLogin();
    try {
      localStorage.setItem(TOKEN_KEY, token);
      const result = await api('/api/colaborador/session');
      showApp();
      currentWorker = result.worker;
      $('workerName').textContent = result.worker.name;
      assignments = result.assignments;
      tasks = result.tasks || [];
      render();
      if (currentOrderId) openOrder(currentOrderId);
    } catch (error) {
      showLogin(error.message);
    }
  }

  async function openOrder(assignmentId) {
    currentOrderId = assignmentId;
    const assignment = assignments.find(item => item.id === assignmentId);
    if (!assignment) return;
    const paid = isPaid(assignment);
    if (assignment.extraPayment) {
      $('orderDetail').innerHTML = `
      <h2>Pagamento extra</h2>
      <p>${escapeHtml(currentWorker?.name || '')}</p>
      <div class="box">
        <b>Detalhe do pagamento</b>
        <p>Valor: <strong>${money(assignment.commission)}</strong></p>
        <p>Descricao: ${escapeHtml(assignment.description || 'Credito adicional')}</p>
        <p>Status do pagamento: <strong>${paid ? `Pago em ${new Date(assignment.paidAt).toLocaleString('pt-PT')}` : 'Aguardando pagamento'}</strong></p>
      </div>`;
      if (!$('orderDialog').open) $('orderDialog').showModal();
      return;
    }
    const orderId = assignment.orderId;
    const order = assignment.order;
    const products = assignment.product ? [assignment.product] : order.produtos;
    const operation = operationalInfo(assignment);
    // Um pedido pode ser encerrado no CRM antes de o colaborador registar as
    // etapas que executou. Nesse caso, mantenha as etapas pendentes editaveis;
    // apenas entrega, cancelamento ou pagamento tornam o trabalho imutavel.
    const workLocked = paid || isOrderDelivered(assignment) || isOrderCancelled(assignment);
    $('orderDetail').innerHTML = `
      <h2>${escapeHtml(order.numero)} - ${escapeHtml(order.cliente)}</h2>
      <p>${escapeHtml(order.empresa)}</p>
      <div class="box">
        <b>Informacoes do trabalho</b>
        <p>Entrega: ${escapeHtml(order.dataEntrega || 'Nao definida')}</p>
        <p>Estado no CRM: <strong>${escapeHtml(operation.label)}</strong></p>
        <p>Morada: ${escapeHtml(order.morada || 'Nao informada')}</p>
        <p>Contacto: ${escapeHtml(order.telemovel || 'Nao informado')}</p>
        <p>Comissao total atribuida: <strong>${money(assignment.commission)}</strong></p>
        <p>Ja marcado para voce: <strong>${money(assignedStepValue(assignment))}</strong></p>
        <p>Status do pagamento: <strong>${paid ? `Pago em ${new Date(assignment.paidAt).toLocaleString('pt-PT')}` : isDone(assignment) ? 'Concluido e aguardando pagamento' : isOrderClosed(assignment) ? 'Produção encerrada no CRM; etapas pendentes' : 'Em andamento'}</strong></p>
        <p>${escapeHtml(order.observacoes || '')}</p>
      </div>
      <div class="box">
        <b>Artigo direcionado</b>
        ${products.map(product => `<div class="product"><strong>${escapeHtml(product.nome)}</strong><p>${escapeHtml(product.tamanho || '')} - Qtd. ${escapeHtml(product.quantidade)}</p><p>${escapeHtml(product.observacoes || '')}</p></div>`).join('')}
      </div>
      <div class="box">
        <b>Etapas</b>
        ${assignment.steps.map(step => {
          const lockedByOther = step.done && step.completedByWorkerId && step.completedByWorkerId !== currentWorker?.id;
          const owner = step.completedByWorkerName ? ` · feito por ${escapeHtml(step.completedByWorkerName)}` : '';
          return `<div class="step">
          <label><input type="checkbox" data-step="${escapeHtml(step.id)}" ${step.done ? 'checked' : ''} ${workLocked || lockedByOther ? 'disabled' : ''}><span>${escapeHtml(step.label)}</span></label>
          <small>${Number(step.actualMinutes || 0)} min realizados · ${money(step.commissionValue || 0)}${owner}</small>
        </div>`;
        }).join('')}
      </div>`;
    $('orderDetail').querySelectorAll('[data-step]').forEach(input => input.addEventListener('change', async event => {
      const stepId = event.target.dataset.step;
      const willCompleteAll = event.target.checked && assignment.steps.every(step => step.id === stepId ? true : step.done);
      if (willCompleteAll && !confirm('Todos os processos deste trabalho foram executados e conferidos?')) {
        event.target.checked = false;
        return;
      }
      let qualityEvidence;
      if (event.target.checked && stepId === 'controlo_qualidade') {
        const note = prompt('Confirme que verificou acabamento visual, medidas, funcionamento/segurança e limpeza. Registe uma observação:');
        if (!note || note.trim().length < 5) { event.target.checked = false; return; }
        qualityEvidence = { visual: true, dimensions: true, functionality: true, cleanliness: true, note: note.trim() };
      }
      await api(`/api/colaborador/ordens/${encodeURIComponent(orderId)}/etapas`, { method: 'POST', body: JSON.stringify({ productId: assignment.productId, stepId: event.target.dataset.step, done: event.target.checked, qualityEvidence }) });
      await load();
    }));
    if (!$('orderDialog').open) $('orderDialog').showModal();
  }

  $('closeDialog').addEventListener('click', () => {
    currentOrderId = '';
    $('orderDialog').close();
  });

  $('loginForm').addEventListener('submit', async event => {
    event.preventDefault();
    try {
      const response = await fetch('/api/colaborador/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: $('username').value, password: $('password').value })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || 'Nao foi possivel entrar.');
      token = result.token;
      $('password').value = '';
      await load();
    } catch (error) {
      $('loginNotice').hidden = false;
      $('loginNotice').textContent = error.message;
    }
  });

  $('logoutBtn').addEventListener('click', () => showLogin());
  $('historyToggle').addEventListener('click', () => {
    $('paidSection').hidden = !$('paidSection').hidden;
  });
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredInstall = event;
    $('installBtn').hidden = false;
  });
  $('installBtn').addEventListener('click', async () => {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    await deferredInstall.userChoice;
    deferredInstall = null;
    $('installBtn').hidden = true;
  });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
  load();
})();
