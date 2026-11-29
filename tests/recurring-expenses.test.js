const assert = require('node:assert/strict');
const test = require('node:test');
const RECURRING = require('../core/recurring-expenses.js');

test('ajusta o dia 31 para o último dia do mês', () => {
  assert.equal(RECURRING.dueDateForMonth({ dayOfMonth: 31 }, 2026, 2), '2026-02-28');
  assert.equal(RECURRING.dueDateForMonth({ dayOfMonth: 31 }, 2028, 2), '2028-02-29');
});

test('só materializa a recorrência quando chega o vencimento', () => {
  const recurring = { active: true, startMonth: '2026-11', dayOfMonth: 15 };
  assert.equal(RECURRING.shouldMaterialize(recurring, new Date('2026-11-14T12:00:00Z'), 'UTC'), false);
  assert.equal(RECURRING.shouldMaterialize(recurring, new Date('2026-11-15T12:00:00Z'), 'UTC'), true);
  assert.equal(RECURRING.shouldMaterialize({ ...recurring, active: false }, new Date('2026-11-20T12:00:00Z'), 'UTC'), false);
});

test('gera despesa pendente de salário sem contribuinte', () => {
  const recurring = RECURRING.normalizeRecurringInput({
    description: 'Salário mensal', expenseType: 'salary', amount: 1200,
    dayOfMonth: 5, startMonth: '2026-11', hasTaxpayer: true, taxpayerNumber: '123'
  });
  const payload = RECURRING.expensePayload('rec-1', recurring, '2026-11-05', '2026-11');
  assert.equal(payload.categoria, 'SALÁRIO');
  assert.equal(payload.salaryOnly, true);
  assert.equal(payload.nifFornecedor, '');
  assert.equal(payload.statusPagamento, 'pendente');
  assert.equal(payload.saldoPendente, 1200);
});

test('usa ID mensal determinístico para impedir duplicados', () => {
  assert.equal(RECURRING.occurrenceId('rec_abc', '2026-11'), 'recurring-rec_abc-2026-11');
  assert.equal(RECURRING.occurrenceId('rec_abc', '2026-11'), 'recurring-rec_abc-2026-11');
});
