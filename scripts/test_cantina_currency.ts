import assert from 'node:assert/strict';
import {
  CANTINA_CURRENCIES,
  normalizeCurrency,
  currencySymbol,
  formatCantinaMoney,
  getRateForCurrency,
  resolveOrderItemsWithCurrency,
  resolveOrderCurrency,
  resolvePaymentCurrency,
  computeAthleteCreditSummary,
  computeSummaryBs,
  // @ts-expect-error -- node --experimental-strip-types requires explicit .ts extension
} from '../src/lib/cantinaCurrency.ts';

// Helper assertions for core utilities
assert.deepEqual([...CANTINA_CURRENCIES], ['EUR', 'USD', 'USDT']);
assert.equal(normalizeCurrency('usd'), 'USD');
assert.equal(normalizeCurrency(' USDT '), 'USDT');
assert.equal(normalizeCurrency('eur'), 'EUR');
assert.equal(normalizeCurrency(null), 'EUR');
assert.equal(normalizeCurrency('VES'), 'EUR');

assert.equal(currencySymbol('USD'), '$');
assert.equal(currencySymbol('USDT'), 'USDT ');
assert.equal(currencySymbol('EUR'), '€');

assert.equal(formatCantinaMoney(20, 'USD'), '$20.00');
assert.equal(formatCantinaMoney(20, 'EUR'), '€20.00');
assert.equal(formatCantinaMoney(20, 'USDT'), 'USDT 20.00');

const rates = { usd: 940.7704, eur: 1006.784, usdt: 980.5 };
assert.equal(getRateForCurrency(rates, 'USD'), 940.7704);
assert.equal(getRateForCurrency(rates, 'EUR'), 1006.784);
assert.equal(getRateForCurrency(rates, 'USDT'), 980.5);
assert.equal(getRateForCurrency({ usd: 940, usdt_promedio: 970 }, 'USDT'), 970);
assert.equal(getRateForCurrency({ usd: 940 }, 'USDT'), 940);

// 1. Francy Marchan case: Jersey $20 USD
{
  const orders = [
    {
      id: 'ord-1',
      total: 20,
      food_order_items: [
        {
          product_id: 'prod-jersey',
          product_name: 'Jersey',
          quantity: 1,
          unit_price: 20,
          subtotal: 20,
          currency: 'USD',
        },
      ],
    },
  ];
  const summary = computeAthleteCreditSummary(orders, [], { balance: 20, credit_limit: 50 });
  assert.equal(summary.balances.USD, 20);
  assert.equal(summary.balances.EUR, 0);
  assert.equal(summary.balances.USDT, 0);
  assert.equal(summary.primaryCurrency, 'USD');
  assert.deepEqual(summary.activeCurrencies, ['USD']);
  assert.equal(summary.totalNominal, 20);
  assert.equal(summary.hasDebt, true);
  assert.equal(summary.hasMixedCurrencies, false);
  assert.equal(computeSummaryBs(summary, rates), 18815.41);
  assert.notEqual(computeSummaryBs(summary, rates), 20135.68);
  assert.equal(resolveOrderCurrency(orders[0]), 'USD');
}

// 2. Mixed currencies: $20 USD + €5 EUR + 10 USDT
{
  const productMap = new Map([
    ['p-usd', 'USD' as const],
    ['p-eur', 'EUR' as const],
    ['p-usdt', 'USDT' as const],
  ]);
  const orders = [
    {
      id: 'ord-mix',
      total: 35,
      food_order_items: [
        { product_id: 'p-usd', quantity: 1, unit_price: 20, subtotal: 20 },
        { product_id: 'p-eur', quantity: 1, unit_price: 5, subtotal: 5 },
        { product_id: 'p-usdt', quantity: 2, unit_price: 5 }, // no subtotal -> 5 * 2 = 10
      ],
    },
  ];
  const resolved = resolveOrderItemsWithCurrency(orders[0], productMap);
  assert.deepEqual(
    resolved.map((i: any) => i.currency),
    ['USD', 'EUR', 'USDT']
  );
  const summary = computeAthleteCreditSummary(orders, [], { credit_limit: 100 }, productMap);
  assert.equal(summary.balances.USD, 20);
  assert.equal(summary.balances.EUR, 5);
  assert.equal(summary.balances.USDT, 10);
  assert.equal(summary.hasMixedCurrencies, true);
  assert.deepEqual(summary.activeCurrencies, ['EUR', 'USD', 'USDT']);
  assert.equal(summary.totalNominal, 35);
  assert.equal(summary.creditLimit, 100);
  const expectedBs = Number((5 * 1006.784 + 20 * 940.7704 + 10 * 980.5).toFixed(2));
  assert.equal(computeSummaryBs(summary, rates), expectedBs);
}

// 3. Partial & full USD payments reduce ONLY USD balance; overpayment clamps to 0 without bleeding into EUR
{
  const orders = [
    {
      id: 'ord-usd',
      total: 20,
      currency: 'USD',
      food_order_items: [{ subtotal: 20, currency: 'USD' }],
    },
    {
      id: 'ord-eur',
      total: 10,
      currency: 'EUR',
      food_order_items: [{ subtotal: 10, currency: 'EUR' }],
    },
  ];

  // Partial USD payment
  const partial = computeAthleteCreditSummary(orders, [
    { amount: 8, currency: 'USD', status: 'Completado' },
    { amount: 12, currency: 'USD', status: 'Pendiente' }, // ignored
  ]);
  assert.equal(partial.balances.USD, 12);
  assert.equal(partial.balances.EUR, 10);

  // Full + overpayment in USD does not reduce EUR
  const overpaid = computeAthleteCreditSummary(orders, [
    { amount: 25, currency: 'USD', status: 'Completado' },
  ]);
  assert.equal(overpaid.balances.USD, 0);
  assert.equal(overpaid.balances.EUR, 10);
  assert.equal(overpaid.primaryCurrency, 'EUR');
  assert.equal(overpaid.hasMixedCurrencies, false);
}

// 4. Legacy null-currency payment inferred to USD when athlete only has USD orders
{
  const orders = [
    {
      id: 'ord-legacy',
      total: 20,
      food_order_items: [{ subtotal: 20, currency: 'USD' }],
    },
  ];
  assert.equal(resolvePaymentCurrency({ amount: 5, currency: null }, 'USD'), 'USD');
  assert.equal(resolvePaymentCurrency({ amount: 5 }, null), 'EUR');
  const summary = computeAthleteCreditSummary(orders, [
    { amount: 5, currency: null, status: 'Completado' },
  ]);
  assert.equal(summary.balances.USD, 15);
  assert.equal(summary.balances.EUR, 0);
  assert.equal(summary.primaryCurrency, 'USD');
}

// 5. Fallback to food_credit_accounts when no orders/payments exist
{
  const fallbackUsd = computeAthleteCreditSummary([], [], {
    balance: 18.5,
    credit_limit: 60,
    currency: 'USD',
  });
  assert.equal(fallbackUsd.balances.USD, 18.5);
  assert.equal(fallbackUsd.balances.EUR, 0);
  assert.equal(fallbackUsd.primaryCurrency, 'USD');
  assert.equal(fallbackUsd.creditLimit, 60);
  assert.equal(fallbackUsd.hasDebt, true);

  const fallbackDefault = computeAthleteCreditSummary([], [], { balance: 12 });
  assert.equal(fallbackDefault.balances.EUR, 12);
  assert.equal(fallbackDefault.primaryCurrency, 'EUR');
}

console.log('ALL cantinaCurrency tests passed.');
