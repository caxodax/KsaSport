import { getServiceSupabase } from '@/lib/supabase'
import { checkAdminPermission } from '@/lib/auth-admin'
import { parseDateRange } from '@/lib/dateRange'
import { getTodayRates } from '@/lib/exchangeRate'
import { getCachedTeams, getCachedCategories } from '@/lib/catalogCache'
import {
  computeAthleteCreditSummary,
  normalizeCurrency,
  type AthleteCreditSummary,
  type CantinaCurrency,
} from '@/lib/cantinaCurrency'
import CantinaHub from './CantinaHub'

export const revalidate = 0

export default async function CantinaPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  await checkAdminPermission('manage_catalog')
  const resolvedParams = await searchParams
  const { startDate, endDate, formattedRange } = parseDateRange(resolvedParams)
  const supabase = getServiceSupabase()

  // 1. Obtener Categorías de Comida, Productos, Historial Filtrado y Saldos Globales
  const [
    { data: foodCategories },
    { data: foodProducts },
    { data: athletes },
    { data: creditAccounts },
    { data: foodOrders },
    { data: foodPayments },
    { data: allOrdersForBalance },
    { data: allCompletedPaymentsForBalance },
    teams,
    sportCategories,
    rates
  ] = await Promise.all([
    supabase.from('food_categories').select('*').order('name'),
    supabase.from('food_products').select('*, food_categories(name)').order('name'),
    supabase.from('athletes').select('id, name, cedula, avatar_url, team_id, teams(id, name, category)').order('name'),
    supabase.from('food_credit_accounts').select('*'),
    supabase.from('food_orders')
      .select('*, athletes(name, cedula, teams(name, category)), food_order_items(*)')
      .gte('created_at', startDate.toISOString())
      .lte('created_at', endDate.toISOString())
      .order('created_at', { ascending: false }),
    supabase.from('food_payments')
      .select('*, athletes(name, cedula, teams(name, category))')
      .gte('created_at', startDate.toISOString())
      .lte('created_at', endDate.toISOString())
      .order('created_at', { ascending: false }),
    supabase.from('food_orders').select('*, food_order_items(*)'),
    supabase.from('food_payments').select('*').eq('status', 'Completado'),
    getCachedTeams(),
    getCachedCategories(),
    getTodayRates()
  ])

  const productCurrencyMap = new Map<string, CantinaCurrency>()
  for (const p of foodProducts || []) {
    if (p?.id) {
      productCurrencyMap.set(p.id, normalizeCurrency(p.currency))
    }
  }

  const ordersByAthlete = new Map<string, any[]>()
  for (const order of allOrdersForBalance || []) {
    if (!order?.athlete_id) continue
    const list = ordersByAthlete.get(order.athlete_id) || []
    list.push(order)
    ordersByAthlete.set(order.athlete_id, list)
  }

  const paymentsByAthlete = new Map<string, any[]>()
  for (const payment of allCompletedPaymentsForBalance || []) {
    if (!payment?.athlete_id) continue
    const list = paymentsByAthlete.get(payment.athlete_id) || []
    list.push(payment)
    paymentsByAthlete.set(payment.athlete_id, list)
  }

  const accountByAthlete = new Map<string, any>()
  for (const acc of creditAccounts || []) {
    if (acc?.athlete_id) {
      accountByAthlete.set(acc.athlete_id, acc)
    }
  }

  const athleteIds = new Set<string>()
  for (const a of athletes || []) if (a?.id) athleteIds.add(a.id)
  for (const id of accountByAthlete.keys()) athleteIds.add(id)
  for (const id of ordersByAthlete.keys()) athleteIds.add(id)
  for (const id of paymentsByAthlete.keys()) athleteIds.add(id)

  const creditSummaries: Record<string, AthleteCreditSummary> = {}
  for (const athleteId of athleteIds) {
    creditSummaries[athleteId] = computeAthleteCreditSummary(
      ordersByAthlete.get(athleteId) || [],
      paymentsByAthlete.get(athleteId) || [],
      accountByAthlete.get(athleteId) || null,
      productCurrencyMap
    )
  }

  return (
    <div className="p-3 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full">
      <CantinaHub
        foodCategories={foodCategories || []}
        foodProducts={foodProducts || []}
        athletes={athletes || []}
        creditAccounts={creditAccounts || []}
        creditSummaries={creditSummaries}
        foodOrders={foodOrders || []}
        foodPayments={foodPayments || []}
        teams={teams || []}
        sportCategories={sportCategories || []}
        rates={rates}
        dateRangeStr={formattedRange}
      />
    </div>
  )
}
