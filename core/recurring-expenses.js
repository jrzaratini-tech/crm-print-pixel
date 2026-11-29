'use strict';

const DEFAULT_TIME_ZONE = 'Europe/Lisbon';

function text(value, max = 200) {
  return String(value || '').trim().slice(0, max);
}

function money(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number * 100) / 100 : 0;
}

function localDateParts(value = new Date(), timeZone = DEFAULT_TIME_ZONE) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(value).reduce((result, part) => {
    if (part.type !== 'literal') result[part.type] = part.value;
    return result;
  }, {});
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    monthKey: `${parts.year}-${parts.month}`
  };
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function dueDateForMonth(recurring = {}, year, month) {
  const requestedDay = Math.max(1, Math.min(31, Number(recurring.dayOfMonth) || 1));
  const day = Math.min(requestedDay, daysInMonth(year, month));
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function shouldMaterialize(recurring = {}, now = new Date(), timeZone = DEFAULT_TIME_ZONE) {
  if (recurring.active === false) return false;
  const today = localDateParts(now, timeZone);
  const startMonth = text(recurring.startMonth, 7);
  const endMonth = text(recurring.endMonth, 7);
  if (startMonth && today.monthKey < startMonth) return false;
  if (endMonth && today.monthKey > endMonth) return false;
  const dueDate = dueDateForMonth(recurring, today.year, today.month);
  return `${today.monthKey}-${String(today.day).padStart(2, '0')}` >= dueDate;
}

function occurrenceId(recurringId, monthKey) {
  const safeId = text(recurringId, 100).replace(/[^a-zA-Z0-9_-]/g, '_');
  return `recurring-${safeId}-${monthKey}`;
}

function normalizeRecurringInput(input = {}, existing = {}) {
  const expenseType = text(input.expenseType ?? existing.expenseType, 20).toLowerCase() === 'salary' ? 'salary' : 'company';
  const amount = money(input.amount ?? existing.amount);
  const dayOfMonth = Math.max(1, Math.min(31, Number(input.dayOfMonth ?? existing.dayOfMonth) || 1));
  const hasTaxpayer = input.hasTaxpayer === true || input.hasTaxpayer === 'true';
  const startMonth = text(input.startMonth ?? existing.startMonth, 7);
  const endMonth = text(input.endMonth ?? existing.endMonth, 7);
  return {
    description: text(input.description ?? existing.description, 180),
    expenseType,
    supplier: expenseType === 'salary' ? text((input.supplier ?? existing.supplier) || 'Salário', 160) : text(input.supplier ?? existing.supplier, 160),
    hasTaxpayer: expenseType === 'company' && hasTaxpayer,
    taxpayerNumber: expenseType === 'company' && hasTaxpayer ? text(input.taxpayerNumber ?? existing.taxpayerNumber, 30).replace(/\s/g, '') : '',
    category: expenseType === 'salary' ? 'SALÁRIO' : text((input.category ?? existing.category) || 'OUTROS', 80).toUpperCase(),
    amount,
    dayOfMonth,
    startMonth,
    endMonth,
    paymentMethod: text((input.paymentMethod ?? existing.paymentMethod) || 'transferencia', 60),
    notes: text(input.notes ?? existing.notes, 1000),
    active: input.active === undefined ? existing.active !== false : input.active !== false && input.active !== 'false'
  };
}

function validateRecurring(recurring = {}) {
  const errors = [];
  if (!recurring.description) errors.push('A descrição é obrigatória.');
  if (!(recurring.amount > 0)) errors.push('O valor deve ser maior que zero.');
  if (!/^\d{4}-\d{2}$/.test(recurring.startMonth || '')) errors.push('O mês inicial é obrigatório.');
  if (recurring.endMonth && !/^\d{4}-\d{2}$/.test(recurring.endMonth)) errors.push('O mês final é inválido.');
  if (recurring.endMonth && recurring.endMonth < recurring.startMonth) errors.push('O mês final não pode ser anterior ao mês inicial.');
  if (recurring.hasTaxpayer && !recurring.taxpayerNumber) errors.push('Informe o contribuinte/NIF ou desative essa opção.');
  return errors;
}

function expensePayload(recurringId, recurring, dueDate, monthKey) {
  const salaryOnly = recurring.expenseType === 'salary';
  return {
    fornecedor: recurring.supplier || (salaryOnly ? 'Salário' : 'Sem fornecedor'),
    nifFornecedor: recurring.hasTaxpayer ? recurring.taxpayerNumber : '',
    descricao: recurring.description,
    numeroFatura: '',
    dataCompra: dueDate,
    dataVencimento: dueDate,
    dataPagamento: '',
    valorBruto: recurring.amount,
    valorIVA: 0,
    valorTotal: recurring.amount,
    valorPago: 0,
    saldoPendente: recurring.amount,
    comIVA: 'nao',
    ivaDedutivel: false,
    statusPagamento: 'pendente',
    categoria: salaryOnly ? 'SALÁRIO' : recurring.category,
    tipoDespesa: salaryOnly ? 'salario' : 'recorrente_empresa',
    formaPagamento: recurring.paymentMethod,
    observacoes: recurring.notes,
    origemLancamento: 'despesa_recorrente',
    salaryOnly,
    recurringExpenseId: recurringId,
    recurringMonth: monthKey,
    generatedAutomatically: true
  };
}

module.exports = {
  DEFAULT_TIME_ZONE,
  dueDateForMonth,
  expensePayload,
  localDateParts,
  normalizeRecurringInput,
  occurrenceId,
  shouldMaterialize,
  validateRecurring
};
