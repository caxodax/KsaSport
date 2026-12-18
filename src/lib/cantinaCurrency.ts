export type CantinaCurrency = 'EUR' | 'USD' | 'USDT';

export const CANTINA_CURRENCIES = ['EUR', 'USD', 'USDT'] as const;

export function normalizeCurrency(val?: string | null): CantinaCurrency {
  const upper = typeof val === 'string' ? val.trim().toUpperCase() : '';
  if (upper === 'USD') return 'USD';
  if (upper === 'USDT') return 'USDT';
  return 'EUR';
}

export function currencySymbol(c?: string | null): string {
  const curr = normalizeCurrency(c);
  if (curr === 'USD') return '$';
  if (curr === 'USDT') return 'USDT ';
  return '€';
}

export function formatCantinaMoney(amount: number, currency?: string | null): string {
  const n = Number(amount || 0);
  const curr = normalizeCurrency(currency);
  const formatted = Math.abs(n).toFixed(2);
  return n < 0 ? `-${currencySymbol(curr)}${formatted}` : `${currencySymbol(curr)}${formatted}`;
}

export function getRateForCurrency(rates: any, currency?: string | null): number {
  const curr = normalizeCurrency(currency);
  if (curr === 'USD') return Number(rates?.usd || 0);
  if (curr === 'USDT') return Number(rates?.usdt || rates?.usdt_promedio || rates?.usd || 0);
  return Number(rates?.eur || 0);
}

export function resolveOrderItemsWithCurrency(
  order: any,
  productCurrencyMap?: Map<string, CantinaCurrency>
): Array<Record<string, any> & { currency: CantinaCurrency }> {
  const items = Array.isArray(order?.food_order_items) ? order.food_order_items : [];
  return items.map((item: any) => ({
    ...item,
    currency: normalizeCurrency(
      item?.currency ||
        (item?.product_id ? productCurrencyMap?.get(item.product_id) : undefined) ||
        order?.currency
    ),
  }));
}

export function resolveOrderCurrency(
  order: any,
  productCurrencyMap?: Map<string, CantinaCurrency>
): CantinaCurrency {
  if (order?.currency) return normalizeCurrency(order.currency);
  const items = resolveOrderItemsWithCurrency(order, productCurrencyMap);
  if (items.length === 0) return 'EUR';
  const unique = new Set<CantinaCurrency>(items.map((item) => item.currency));
  return unique.size === 1 ? items[0].currency : 'EUR';
}

export function resolvePaymentCurrency(
  payment: any,
  athleteSingleOrderCurrency?: CantinaCurrency | null
): CantinaCurrency {
  if (payment?.currency) return normalizeCurrency(payment.currency);
  return athleteSingleOrderCurrency || 'EUR';
}

export interface AthleteCreditSummary {
  balances: Record<CantinaCurrency, number>;
  activeCurrencies: CantinaCurrency[];
  primaryCurrency: CantinaCurrency;
  totalNominal: number;
  creditLimit: number;
  hasDebt: boolean;
  hasMixedCurrencies: boolean;
}

export function computeAthleteCreditSummary(
  orders: any[],
  completedPayments: any[],
  account?: { balance?: number; credit_limit?: number; currency?: string } | null,
  productCurrencyMap?: Map<string, CantinaCurrency>
): AthleteCreditSummary {
  const charged: Record<CantinaCurrency, number> = { EUR: 0, USD: 0, USDT: 0 };
  const paid: Record<CantinaCurrency, number> = { EUR: 0, USD: 0, USDT: 0 };
  const orderCurrencies = new Set<CantinaCurrency>();

  const safeOrders = Array.isArray(orders) ? orders : [];
  for (const order of safeOrders) {
    const items = resolveOrderItemsWithCurrency(order, productCurrencyMap);
    if (items.length > 0) {
      for (const item of items) {
        const curr = item.currency;
        const amt =
          item.subtotal !== undefined && item.subtotal !== null
            ? Number(item.subtotal)
            : Number(item.unit_price || 0) * Number(item.quantity ?? 1);
        charged[curr] += Number.isFinite(amt) ? amt : 0;
        orderCurrencies.add(curr);
      }
    } else {
      const curr = resolveOrderCurrency(order, productCurrencyMap);
      const amt = Number(order?.total || 0);
      charged[curr] += Number.isFinite(amt) ? amt : 0;
      orderCurrencies.add(curr);
    }
  }

  const singleOrderCurrency: CantinaCurrency | null =
    orderCurrencies.size === 1 ? Array.from(orderCurrencies)[0] : null;

  const safePayments = (Array.isArray(completedPayments) ? completedPayments : []).filter(
    (p) => p?.status === undefined || p?.status === null || p.status === 'Completado'
  );
  for (const payment of safePayments) {
    const curr = resolvePaymentCurrency(payment, singleOrderCurrency);
    const amt = Number(payment?.amount || 0);
    paid[curr] += Number.isFinite(amt) ? amt : 0;
  }

  const balances: Record<CantinaCurrency, number> = {
    EUR: Math.max(0, Number((charged.EUR - paid.EUR).toFixed(2))),
    USD: Math.max(0, Number((charged.USD - paid.USD).toFixed(2))),
    USDT: Math.max(0, Number((charged.USDT - paid.USDT).toFixed(2))),
  };

  const fallbackBalance = Number(account?.balance || 0);
  if (safeOrders.length === 0 && safePayments.length === 0 && fallbackBalance > 0) {
    balances[normalizeCurrency(account?.currency)] = Number(fallbackBalance.toFixed(2));
  }

  const activeCurrencies = CANTINA_CURRENCIES.filter((c) => balances[c] > 0);
  const primaryCurrency: CantinaCurrency =
    activeCurrencies[0] || singleOrderCurrency || normalizeCurrency(account?.currency);
  const totalNominal = Number(
    CANTINA_CURRENCIES.reduce((sum, c) => sum + balances[c], 0).toFixed(2)
  );
  const creditLimit = Number(account?.credit_limit ?? 50);

  return {
    balances,
    activeCurrencies,
    primaryCurrency,
    totalNominal,
    creditLimit,
    hasDebt: totalNominal > 0,
    hasMixedCurrencies: activeCurrencies.length > 1,
  };
}

export function computeSummaryBs(summary: AthleteCreditSummary, rates: any): number {
  const total = CANTINA_CURRENCIES.reduce(
    (sum, c) => sum + (summary.balances[c] || 0) * getRateForCurrency(rates, c),
    0
  );
  return Number(total.toFixed(2));
}
