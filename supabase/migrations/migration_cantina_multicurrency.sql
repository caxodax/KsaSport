-- ==============================================================================
-- Migración: Soporte Multi-Moneda en Órdenes, Pagos y Cuentas de Cantina
-- ==============================================================================

-- 1. Agregar columna currency a food_orders y food_payments (idempotente)
ALTER TABLE public.food_orders
ADD COLUMN IF NOT EXISTS currency VARCHAR(10) NOT NULL DEFAULT 'EUR';

COMMENT ON COLUMN public.food_orders.currency IS 'Moneda base de la orden de cantina: EUR, USD, USDT';

ALTER TABLE public.food_payments
ADD COLUMN IF NOT EXISTS currency VARCHAR(10) NOT NULL DEFAULT 'EUR';

COMMENT ON COLUMN public.food_payments.currency IS 'Moneda base del pago/abono de cantina: EUR, USD, USDT';

-- 2. Backfill food_orders.currency desde el primer ítem no nulo en food_order_items
UPDATE public.food_orders o
SET currency = sub.currency
FROM (
    SELECT DISTINCT ON (order_id) order_id, currency
    FROM public.food_order_items
    WHERE currency IS NOT NULL AND TRIM(currency) <> ''
    ORDER BY order_id, id
) sub
WHERE o.id = sub.order_id
  AND o.currency = 'EUR'
  AND sub.currency <> 'EUR';

-- 3. Backfill food_credit_accounts.currency para atletas con todas sus órdenes en una sola moneda
UPDATE public.food_credit_accounts a
SET currency = sub.single_currency
FROM (
    SELECT athlete_id, MIN(currency) AS single_currency
    FROM public.food_orders
    WHERE currency IS NOT NULL AND TRIM(currency) <> ''
    GROUP BY athlete_id
    HAVING COUNT(DISTINCT currency) = 1
) sub
WHERE a.athlete_id = sub.athlete_id
  AND a.currency IS DISTINCT FROM sub.single_currency;

-- 4. Backfill food_payments.currency para atletas con una sola moneda de orden (solo EUR -> otra moneda)
UPDATE public.food_payments p
SET currency = sub.single_currency
FROM (
    SELECT athlete_id, MIN(currency) AS single_currency
    FROM public.food_orders
    WHERE currency IS NOT NULL AND TRIM(currency) <> ''
    GROUP BY athlete_id
    HAVING COUNT(DISTINCT currency) = 1
) sub
WHERE p.athlete_id = sub.athlete_id
  AND p.currency = 'EUR'
  AND sub.single_currency <> 'EUR';

-- 5. Índices por moneda
CREATE INDEX IF NOT EXISTS idx_food_orders_currency ON public.food_orders(currency);
CREATE INDEX IF NOT EXISTS idx_food_payments_currency ON public.food_payments(currency);
