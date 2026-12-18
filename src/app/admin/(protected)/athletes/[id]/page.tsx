import { getServiceSupabase } from '@/lib/supabase'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, User, Calendar, CreditCard, ShieldCheck, Activity, Trophy, MessageCircle, ExternalLink, Receipt, UtensilsCrossed, PlusCircle, Smartphone, Bell, Lock } from 'lucide-react'
import ExemptionManager from './ExemptionManager'
import TournamentEnrollmentManager from './TournamentEnrollmentManager'
import ManualPaymentModal from './ManualPaymentModal'
import VoidPaymentButton from './VoidPaymentButton'
import ResetAthletePasswordModal from './ResetAthletePasswordModal'
import { formatCedula } from '@/lib/cedula'
import { formatLocalDate, isPaymentLate, resolveMensualidadPeriod } from '@/lib/dateUtils'
import { findParentProduct, getEffectiveOptInProductId } from '@/lib/productHierarchy'
import { checkAdminPermission } from '@/lib/auth-admin'
import {
  computeAthleteCreditSummary,
  formatCantinaMoney,
  normalizeCurrency,
  type CantinaCurrency
} from '@/lib/cantinaCurrency'

export const revalidate = 0

export default async function AthleteProfilePage({
  params
}: {
  params: Promise<{ id: string }>
}) {
  const { user, permissions, isSuperAdmin } = await checkAdminPermission(['view_roster', 'view_lineup']);
  const canViewFinances = isSuperAdmin || permissions.includes('view_finances');
  const canViewContact = isSuperAdmin || permissions.includes('view_athlete_contact');

  const resolvedParams = await params
  const supabase = getServiceSupabase()

  // 1. Fetch Athlete Data
  const { data: athlete, error } = await supabase
    .from('athletes')
    .select('*, teams(name, category)')
    .eq('id', resolvedParams.id)
    .single()

  if (error || !athlete) {
    notFound()
  }

  // 1.0 Aislamiento estricto de equipo para personal técnico
  if (!isSuperAdmin) {
    const { data: staffData } = await supabase.from('staff').select('team_id').eq('user_id', user.id).single();
    if (staffData?.team_id && athlete.team_id !== staffData.team_id) {
      notFound();
    }
  }

  // 1.1 Fetch Auth User info if registered in app
  let authUserEmail: string | null = null
  if (athlete.user_id) {
    try {
      const { data: userData } = await supabase.auth.admin.getUserById(athlete.user_id)
      if (userData?.user) {
        authUserEmail = userData.user.email || null
      }
    } catch (e) {
      console.error('Error fetching auth user for athlete:', e)
    }
  }

  // 1.2 Fetch Push Notification / PWA Subscriptions
  const { data: pushSubs } = await supabase
    .from('push_subscriptions')
    .select('id, created_at, user_agent')
    .eq('athlete_id', athlete.id)

  const hasPush = Boolean(pushSubs && pushSubs.length > 0)

  // 2. Fetch Active Products (for Exemption, Tournaments and Payment Modal)
  const { data: products } = await supabase
    .from('products')
    .select('id, name, price, allows_installments, requires_opt_in, description, categories, parent_product_id, start_date, end_date, is_active')
    .eq('is_active', true)
    .order('created_at', { ascending: false })

  // 3. Fetch current exemptions
  const { data: exemptions } = await supabase
    .from('athlete_exemptions')
    .select('product_id')
    .eq('athlete_id', athlete.id)

  const exemptionIds = exemptions?.map(e => e.product_id) || []
  const exemptionSet = new Set(exemptionIds)

  // 4. Fetch opt-ins (Tournaments)
  const { data: optIns } = await supabase
    .from('athlete_product_opt_ins')
    .select('product_id')
    .eq('athlete_id', athlete.id)
  
  const optInIds = new Set(optIns?.map(o => o.product_id) || [])

  // 5. Fetch all payments from this athlete
  const { data: payments } = await supabase
    .from('payments')
    .select('*, products(name)')
    .eq('athlete_id', athlete.id)
    .order('created_at', { ascending: false })

  // 5.1 Fetch Cantina Credit Account
  const { data: foodCredit } = await supabase
    .from('food_credit_accounts')
    .select('*')
    .eq('athlete_id', athlete.id)
    .maybeSingle()

  let cantinaDebtLabel = ''
  if (canViewFinances && Number(foodCredit?.balance || 0) > 0) {
    const [
      { data: foodOrders },
      { data: foodPayments },
      { data: foodProducts }
    ] = await Promise.all([
      supabase
        .from('food_orders')
        .select('*, food_order_items(*)')
        .eq('athlete_id', athlete.id),
      supabase
        .from('food_payments')
        .select('*')
        .eq('athlete_id', athlete.id)
        .eq('status', 'Completado'),
      supabase
        .from('food_products')
        .select('id, currency')
    ])

    const productCurrencyMap = new Map<string, CantinaCurrency>()
    for (const prod of foodProducts || []) {
      productCurrencyMap.set(prod.id, normalizeCurrency(prod.currency))
    }

    const creditSummary = computeAthleteCreditSummary(
      foodOrders || [],
      foodPayments || [],
      foodCredit,
      productCurrencyMap
    )

    if (creditSummary.activeCurrencies.length === 1) {
      const c = creditSummary.activeCurrencies[0]
      cantinaDebtLabel = `Deuda: ${formatCantinaMoney(creditSummary.balances[c], c)} ${c}`
    } else if (creditSummary.activeCurrencies.length > 1) {
      cantinaDebtLabel = `Deuda: ${creditSummary.activeCurrencies.map(c => formatCantinaMoney(creditSummary.balances[c], c)).join(' + ')}`
    } else {
      const c = creditSummary.primaryCurrency
      cantinaDebtLabel = `Deuda: ${formatCantinaMoney(Number(foodCredit?.balance || 0), c)} ${c}`
    }
  }

  // 5.2 Fetch Settings & Categories for penalty and grace days calculation
  const [{ data: settingsData }, { data: categoriesData }] = await Promise.all([
    supabase.from('club_settings').select('grace_period_days, penalty_amount').eq('id', 1).maybeSingle(),
    supabase.from('categories').select('name, grace_period_days, penalty_amount')
  ])

  const defaultGrace = settingsData?.grace_period_days ?? 5
  const defaultPenalty = Number(settingsData?.penalty_amount ?? 10)

  const athleteCategory = (athlete.teams as any)?.category?.trim()
  const catRule = categoriesData?.find(c => c.name?.trim().toLowerCase() === athleteCategory?.toLowerCase())
  const effectiveGrace = (catRule?.grace_period_days !== null && catRule?.grace_period_days !== undefined)
    ? Number(catRule.grace_period_days)
    : defaultGrace
  const effectivePenalty = (catRule?.penalty_amount !== null && catRule?.penalty_amount !== undefined)
    ? Number(catRule.penalty_amount)
    : defaultPenalty

  // 6. Calcular Estado de Cuenta Financiero
  interface StatementItem {
    id: string
    name: string
    basePrice: number
    facturado: number
    pagado: number
    saldo: number
    isExempt: boolean
    penaltyApplied: number
    isWaived: boolean
  }

  const statement: StatementItem[] = []
  
  for (const product of (products || [])) {
    // Si es producto con opt-in (o derivado) y la jugadora NO aceptó la convocatoria, ignorar
    const effOptInId = getEffectiveOptInProductId(product, products || [])
    if (effOptInId && !optInIds.has(effOptInId)) {
      continue
    }
    
    // Si la jugadora está exonerada (directo o del torneo padre), su deuda base es 0
    const parentProd = findParentProduct(product, products || [])
    const isExempt = Boolean(exemptionSet.has(product.id) || (parentProd && exemptionSet.has(parentProd.id)))
    
    // Calcular pagos válidos estrictamente desde la tabla de pagos
    const productPayments = payments?.filter(p => p.product_id === product.id) || []
    const pagado = productPayments
      .filter(p => p.status === 'Completado')
      .reduce((sum, p) => sum + Number(p.amount), 0)

    // Evaluar penalidad de mora para mensualidades
    const isMensualidad = product.name.toLowerCase().includes('mensualidad') || product.name.toLowerCase().includes('cuota')
    let penaltyApplied = 0
    let isWaived = false

    if (isMensualidad && !isExempt) {
      const period = resolveMensualidadPeriod(product.name, product.start_date, product.end_date)
      const year = period?.year ?? null
      const month = period?.month ?? null

      if (year && month) {
        const isPastDeadline = isPaymentLate(null, year, month, effectiveGrace)
        
        // Verificar si algún pago tiene la marca de mora exonerada
        isWaived = productPayments.some(pay => 
          pay.concept?.toLowerCase().includes('mora exonerada') || 
          pay.concept?.toLowerCase().includes('sin penalidad')
        )

        // Verificar si la atleta pagó a tiempo (algún pago completado en o antes de la fecha límite)
        const paidOnTime = productPayments.some(pay => 
          pay.status === 'Completado' && !isPaymentLate(pay.created_at, year, month, effectiveGrace)
        )

        // Aplica penalidad si venció la fecha de gracia, no fue exonerada y no pagó a tiempo
        if (isPastDeadline && !isWaived && !paidOnTime) {
          penaltyApplied = effectivePenalty
        }
      }
    }
      
    const basePrice = isExempt ? 0 : Number(product.price)
    const facturado = isExempt ? 0 : (basePrice + penaltyApplied)
    
    // Solo mostramos en el Estado de Cuenta si es un producto a cuotas (meses/ligas),
    // si han pagado algo, si tiene penalidad activa, o si es la mensualidad activa de la categoría
    const isCategoryMatch = !product.categories || product.categories.length === 0 || product.categories.includes('Global') || (athleteCategory && product.categories.includes(athleteCategory))
    const isRelevantProduct = product.allows_installments || productPayments.length > 0 || penaltyApplied > 0 || (isMensualidad && product.is_active && isCategoryMatch)

    if (isRelevantProduct) {
      statement.push({
        id: product.id,
        name: product.name,
        basePrice,
        facturado,
        pagado,
        saldo: Math.max(0, facturado - pagado),
        isExempt,
        penaltyApplied,
        isWaived
      })
    }
  }

  // 6.1 Torneos activos para el gestor de inscripciones
  const tournamentProducts = (products || []).filter(p => Boolean(p.requires_opt_in))

  // 6.2 Preparar lista de productos para el Modal de Pagos y Abonos
  const productsForPaymentModal = (products || []).map(p => {
    const parentProd = findParentProduct(p, products || [])
    const isExempt = Boolean(exemptionSet.has(p.id) || (parentProd && exemptionSet.has(parentProd.id)))

    const productPayments = payments?.filter(pay => pay.product_id === p.id) || []
    const amountPaid = productPayments
      .filter(pay => pay.status === 'Completado')
      .reduce((sum, pay) => sum + Number(pay.amount), 0)

    const basePrice = Number(p.price)
    const stmtItem = statement.find(s => s.id === p.id)
    const penaltyApplied = stmtItem?.penaltyApplied ?? 0
    const facturado = isExempt ? 0 : (basePrice + penaltyApplied)
    const amountPending = isExempt ? 0 : Math.max(0, facturado - amountPaid)

    const effOptInId = getEffectiveOptInProductId(p, products || [])
    const isEnrolled = effOptInId ? optInIds.has(effOptInId) : (p.requires_opt_in ? optInIds.has(p.id) : true)

    return {
      id: p.id,
      name: p.name,
      price: basePrice,
      requires_opt_in: Boolean(p.requires_opt_in) || Boolean(effOptInId),
      allows_installments: Boolean(p.allows_installments),
      isEnrolled,
      amountPaid,
      amountPending,
      isExempt,
      start_date: p.start_date,
      end_date: p.end_date,
      gracePeriodDays: effectiveGrace,
      penaltyAmount: effectivePenalty,
      penaltyApplied
    }
  })

  // 7. Totales Financieros
  const totalFacturado = statement.reduce((sum, item) => sum + item.facturado, 0)
  const totalPagado = statement.reduce((sum, item) => sum + item.pagado, 0)
  const saldoTotal = statement.reduce((sum, item) => sum + item.saldo, 0)

  // 8. Variables de Estatus y Ribbon
  const isSolvente = athlete.status === 'Solvente'
  const isMoroso = athlete.status === 'Moroso'
  const ribbonBorder = isSolvente 
    ? 'border-l-[6px] border-l-emerald-500' 
    : isMoroso 
    ? 'border-l-[6px] border-l-rose-500' 
    : 'border-l-[6px] border-l-slate-400'

  // Helper de iniciales para avatar
  const getInitials = (name: string) => {
    const parts = name.trim().split(' ')
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase()
    }
    return name.slice(0, 2).toUpperCase()
  }

  // Helper para URL de WhatsApp
  const formatWhatsAppUrl = (phone: string, name: string) => {
    const digits = phone.replace(/\D/g, '')
    const cleanPhone = digits.startsWith('0') ? '58' + digits.slice(1) : digits.startsWith('58') ? digits : '58' + digits
    const msg = encodeURIComponent(`Hola ${name}, te contactamos desde la administración de KsaSport.`)
    return `https://wa.me/${cleanPhone}?text=${msg}`
  }

  return (
    <div className="min-h-full bg-slate-100/70 p-4 sm:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        
        {/* Botón Volver al Directorio */}
        <div className="flex items-center justify-between">
          <Link 
            href="/admin/athletes" 
            className="inline-flex items-center gap-2 text-xs font-black text-slate-600 hover:text-gray-900 transition-all bg-white px-4 py-2.5 rounded-2xl shadow-2xs border border-slate-200/90 hover:border-slate-300 hover:shadow-xs group"
          >
            <ArrowLeft className="w-4 h-4 text-slate-400 group-hover:-translate-x-0.5 transition-transform" />
            <span>Volver al Directorio de Atletas</span>
          </Link>
        </div>

        {/* HEADER: Perfil 360 del Atleta con Ribbon Semántico */}
        <div className={`bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 ${ribbonBorder} shadow-[0_4px_20px_-4px_rgba(0,0,0,0.06),0_2px_4px_-1px_rgba(0,0,0,0.03)] relative overflow-hidden`}>
          {athlete.has_alliance && (
            <div className="absolute top-0 right-0 bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 text-[11px] font-black px-4 py-2 rounded-bl-2xl shadow-sm uppercase tracking-widest flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" />
              Talento Alianza
            </div>
          )}
          
          <div className="flex flex-col xl:flex-row gap-6 xl:gap-8 justify-between xl:items-center">
            {/* Información y Avatar */}
            <div className="flex flex-col md:flex-row gap-6 md:gap-8 items-start md:items-center flex-1 min-w-0">
              {/* Avatar con Aro, Relieve y Micro-indicador de Estatus */}
              <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-3xl border-4 border-white bg-gradient-to-br from-rose-50 via-red-50 to-amber-50 flex items-center justify-center overflow-hidden shrink-0 shadow-lg ring-1 ring-slate-200">
                {athlete.avatar_url ? (
                  <img src={athlete.avatar_url} alt={athlete.name} className="w-full h-full object-cover" />
                ) : (
                  <span className="text-3xl sm:text-4xl font-black text-kasa-vinotinto tracking-wider">
                    {getInitials(athlete.name)}
                  </span>
                )}
                <span 
                  className={`absolute bottom-1 right-1 w-4 h-4 rounded-full border-2 border-white shadow-xs ${
                    isSolvente ? 'bg-emerald-500' : isMoroso ? 'bg-rose-500 animate-pulse' : 'bg-slate-400'
                  }`}
                  title={`Estatus: ${athlete.status}`}
                />
              </div>
              
              {/* Información Principal y Badges */}
              <div className="flex-1 space-y-3 min-w-0">
                <div>
                  <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black text-gray-900 leading-tight tracking-tight truncate">
                    {athlete.name}
                  </h1>
                  
                  <div className="flex flex-wrap items-center gap-2 sm:gap-3 mt-2">
                    <span className="text-slate-600 font-bold bg-slate-100 px-3 py-1 rounded-xl text-xs border border-slate-200/80 shadow-2xs">
                      C.I: {formatCedula(athlete.cedula)}
                    </span>

                    <span className="text-kasa-vinotinto font-black bg-red-50 px-3 py-1 rounded-xl text-xs border border-red-200/80 shadow-2xs flex items-center gap-1.5">
                      <Trophy className="w-3.5 h-3.5" />
                      {/* @ts-ignore */}
                      <span>{athlete.teams?.name || 'Sin equipo asignado'}</span>
                      {/* @ts-ignore */}
                      {athlete.teams?.category && (
                        <span className="text-[10px] text-slate-400 font-bold ml-0.5">
                          • {athlete.teams.category}
                        </span>
                      )}
                    </span>

                    {athlete.position && (
                      <span className="inline-block font-mono text-xs font-black text-white bg-gray-950 px-2.5 py-1 rounded-xl border border-gray-800 shadow-xs tracking-wider">
                        Pos: {athlete.position}
                      </span>
                    )}
                  </div>
                </div>
                
                {/* Estatus Financiero y Botón de WhatsApp */}
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <div className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border shadow-2xs ${
                    isSolvente 
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300' 
                      : isMoroso 
                      ? 'bg-rose-50 text-rose-800 border-rose-300' 
                      : 'bg-slate-100 text-slate-700 border-slate-300'
                  }`}>
                    <span className={`w-2.5 h-2.5 rounded-full ${
                      isSolvente ? 'bg-emerald-500' : isMoroso ? 'bg-rose-500 animate-pulse' : 'bg-slate-400'
                    }`} />
                    <div>
                      <p className="text-[9px] uppercase font-black tracking-wider opacity-75 leading-none">
                        {canViewFinances ? 'Estatus Financiero' : 'Habilitación Deportiva'}
                      </p>
                      <p className="font-black text-xs mt-0.5">
                        {canViewFinances 
                          ? athlete.status 
                          : isSolvente 
                          ? 'Habilitada para Juego' 
                          : 'No Convocable'}
                      </p>
                    </div>
                  </div>

                  {/* Acceso App Móvil */}
                  <div className={`inline-flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl border shadow-2xs ${
                    athlete.user_id 
                      ? 'bg-indigo-50 text-indigo-900 border-indigo-200' 
                      : 'bg-slate-50 text-slate-600 border-slate-200'
                  }`}>
                    <div className="flex items-center gap-2">
                      <Smartphone className={`w-4 h-4 ${athlete.user_id ? 'text-indigo-600' : 'text-slate-400'}`} />
                      <div>
                        <p className="text-[9px] uppercase font-black tracking-wider opacity-75 leading-none">Acceso App Móvil</p>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <p className="font-black text-xs">
                            {athlete.user_id ? 'Registrada' : 'Sin Cuenta'}
                          </p>
                          {authUserEmail && (
                            <span className="text-[10px] font-mono font-bold text-indigo-700 bg-white/90 px-1.5 py-0.5 rounded border border-indigo-200 max-w-[200px] truncate" title={authUserEmail}>
                              {authUserEmail}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {athlete.user_id && (
                      <ResetAthletePasswordModal
                        athleteId={athlete.id}
                        athleteName={athlete.name}
                        userEmail={authUserEmail}
                        hasAccount={Boolean(athlete.user_id)}
                      />
                    )}
                  </div>

                  {/* Alertas Push / PWA */}
                  <div className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border shadow-2xs ${
                    hasPush 
                      ? 'bg-emerald-50 text-emerald-900 border-emerald-200' 
                      : 'bg-slate-50 text-slate-600 border-slate-200'
                  }`}>
                    <Bell className={`w-4 h-4 ${hasPush ? 'text-emerald-600' : 'text-slate-400'}`} />
                    <div>
                      <p className="text-[9px] uppercase font-black tracking-wider opacity-75 leading-none">PWA / Notificaciones</p>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <p className="font-black text-xs">
                          {hasPush ? 'Push Activo' : 'Sin Alertas'}
                        </p>
                        {pushSubs && pushSubs.length > 0 && (
                          <span className="text-[9px] font-black uppercase text-emerald-700 bg-emerald-100/90 px-1.5 py-0.5 rounded border border-emerald-200" title="Dispositivo con notificaciones push del navegador / PWA activas">
                            {pushSubs.length} {pushSubs.length === 1 ? 'disp.' : 'disps.'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {canViewFinances && athlete.paid_until && (
                    <div className="flex items-center gap-2 bg-slate-50 px-3.5 py-2 rounded-xl border border-slate-200 shadow-2xs">
                      <Calendar className="w-4 h-4 text-slate-400" />
                      <div>
                        <p className="text-[9px] uppercase font-black text-slate-400 tracking-wider leading-none">
                          {isSolvente ? 'Válido Hasta' : 'Pendiente Desde'}
                        </p>
                        <p className="font-bold text-gray-900 text-xs mt-0.5">
                          {formatLocalDate(athlete.paid_until, { month: 'short', year: 'numeric', day: 'numeric' })}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Botón WhatsApp / Contacto */}
                  {canViewContact ? (
                    athlete.phone ? (
                      <a
                        href={formatWhatsAppUrl(athlete.phone, athlete.name)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-bold text-xs rounded-xl shadow-sm hover:shadow-md transition-all transform hover:-translate-y-0.5"
                        title={`Abrir chat de WhatsApp con ${athlete.phone}`}
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>WhatsApp ({athlete.phone})</span>
                      </a>
                    ) : (
                      <span className="text-xs text-slate-400 font-medium italic">
                        Sin teléfono registrado
                      </span>
                    )
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-400 font-medium" title="Teléfono reservado para la administración">
                      <Lock className="w-3.5 h-3.5 text-slate-400" />
                      <span>Contacto reservado</span>
                    </span>
                  )}

                  {/* Badge y acceso rápido a Créditos (solo si tiene permiso de finanzas) */}
                  {canViewFinances && (
                    <Link
                      href="/admin/cantina"
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 transition-colors shadow-2xs"
                      title="Ver en Créditos KsaSports"
                    >
                      <CreditCard className="w-4 h-4 text-amber-700" />
                      <div>
                        <p className="text-[9px] uppercase font-black text-amber-800 tracking-wider leading-none">Créditos</p>
                        <p className="font-black text-xs text-amber-900 mt-0.5">
                          {cantinaDebtLabel || 'Al día'}
                        </p>
                      </div>
                    </Link>
                  )}
                </div>
              </div>
            </div>

            {/* Métricas de Campo Integradas en el Card (Responsive First-Mobile) */}
            <div className="w-full xl:w-auto xl:border-l border-slate-200/80 xl:pl-8 pt-4 xl:pt-0 border-t xl:border-t-0 shrink-0">
              <div className="flex items-center gap-1.5 mb-2.5">
                <Activity className="w-4 h-4 text-kasa-vinotinto" />
                <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider">
                  Métricas de Campo
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2 sm:gap-3">
                <div className="bg-sky-50/90 px-3 py-2.5 rounded-2xl border border-sky-200/90 text-center min-w-[62px] sm:min-w-[72px] shadow-2xs">
                  <p className="text-[9px] sm:text-[10px] font-black text-sky-800 uppercase tracking-wider">AVG</p>
                  <p className="text-base sm:text-xl font-mono font-black text-sky-950 mt-0.5">{athlete.stats_avg ?? '-'}</p>
                </div>
                <div className="bg-indigo-50/90 px-3 py-2.5 rounded-2xl border border-indigo-200/90 text-center min-w-[62px] sm:min-w-[72px] shadow-2xs">
                  <p className="text-[9px] sm:text-[10px] font-black text-indigo-800 uppercase tracking-wider">HITS</p>
                  <p className="text-base sm:text-xl font-mono font-black text-indigo-950 mt-0.5">{athlete.stats_hits ?? '-'}</p>
                </div>
                <div className="bg-amber-50/90 px-3 py-2.5 rounded-2xl border border-amber-200/90 text-center min-w-[62px] sm:min-w-[72px] shadow-2xs">
                  <p className="text-[9px] sm:text-[10px] font-black text-amber-800 uppercase tracking-wider">CI</p>
                  <p className="text-base sm:text-xl font-mono font-black text-amber-950 mt-0.5">{athlete.stats_rbi ?? '-'}</p>
                </div>
                <div className="bg-emerald-50/90 px-3 py-2.5 rounded-2xl border border-emerald-200/90 text-center min-w-[62px] sm:min-w-[72px] shadow-2xs">
                  <p className="text-[9px] sm:text-[10px] font-black text-emerald-800 uppercase tracking-wider">CA</p>
                  <p className="text-base sm:text-xl font-mono font-black text-emerald-950 mt-0.5">{athlete.stats_runs ?? '-'}</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* CUERPO PRINCIPAL */}
        {canViewFinances ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          
          {/* Columna Izquierda: Convocatorias a Ligas y Exoneraciones */}
          <div className="lg:col-span-1 space-y-6">
            <TournamentEnrollmentManager 
              athleteId={athlete.id} 
              tournamentProducts={tournamentProducts}
              initialEnrolledIds={Array.from(optInIds)}
            />

            <ExemptionManager 
              athleteId={athlete.id} 
              products={products || []} 
              initialExemptions={exemptionIds}
              initialHasAlliance={athlete.has_alliance || false}
            />
          </div>

          {/* Columna Finanzas: Estado de Cuenta e Historial de Reportes */}
          <div className="lg:col-span-2 space-y-6">
            
            {/* Estado de Cuenta */}
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.06),0_2px_4px_-1px_rgba(0,0,0,0.03)] overflow-hidden">
              <div className="p-5 sm:p-6 border-b border-slate-200/80 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-50/70">
                <div className="space-y-1.5">
                  <h3 className="font-black text-gray-900 text-lg flex items-center gap-2">
                    <CreditCard className="w-5 h-5 text-kasa-vinotinto" />
                    Estado de Cuenta
                  </h3>

                  {/* Resumen financiero integrado y limpio */}
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold pt-0.5">
                    <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 shadow-2xs">
                      Facturado: <strong className="text-gray-900 font-mono">${totalFacturado.toFixed(2)}</strong>
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 shadow-2xs">
                      Abonado: <strong className="font-mono">${totalPagado.toFixed(2)}</strong>
                    </span>
                    <span className={`px-2.5 py-1 rounded-lg border shadow-2xs ${
                      saldoTotal > 0 
                        ? 'bg-rose-50 border-rose-200 text-rose-800' 
                        : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    }`}>
                      Saldo: <strong className="font-mono">${saldoTotal.toFixed(2)}</strong> {saldoTotal === 0 && '• Al día'}
                    </span>
                  </div>
                </div>

                {/* Botón de Modal para Registrar Abono / Pago Manual */}
                <ManualPaymentModal
                  athleteId={athlete.id}
                  athleteName={athlete.name}
                  products={productsForPaymentModal}
                />
              </div>
              
              {/* Vista Móvil: Tarjetas Táctiles de Estado de Cuenta */}
              <div className="md:hidden divide-y divide-slate-100">
                {statement.map(item => (
                  <div key={item.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-bold text-gray-900 text-sm block">{item.name}</span>
                        {item.penaltyApplied > 0 && (
                          <span className="inline-block mt-1 bg-rose-50 text-rose-800 border border-rose-200 text-[10px] px-2 py-0.5 rounded-md font-black uppercase tracking-wider shadow-2xs">
                            + Recargo por mora (${item.penaltyApplied.toFixed(2)})
                          </span>
                        )}
                        {item.isWaived && (
                          <span className="inline-block mt-1 bg-amber-50 text-amber-900 border border-amber-200 text-[10px] px-2 py-0.5 rounded-md font-black uppercase tracking-wider shadow-2xs">
                            Mora Exonerada
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {item.isExempt && (
                          <span className="bg-amber-100/80 text-amber-900 border border-amber-300 text-[10px] px-2 py-0.5 rounded-md font-black uppercase tracking-wider">
                            🤝 Exonerado
                          </span>
                        )}
                        {item.pagado > 0 && item.saldo > 0 && (
                          <span className="bg-sky-50 text-sky-800 border border-sky-200 text-[10px] px-2 py-0.5 rounded-md font-black uppercase tracking-wider">
                            Abono parcial
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100 text-center">
                      <div>
                        <p className="text-[10px] uppercase font-bold text-slate-400">Facturado</p>
                        <p className="font-mono font-bold text-xs text-slate-700 mt-0.5">${item.facturado.toFixed(2)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase font-bold text-emerald-600">Abonado</p>
                        <p className="font-mono font-black text-xs text-emerald-700 mt-0.5">${item.pagado.toFixed(2)}</p>
                      </div>
                      <div>
                        <p className={`text-[10px] uppercase font-bold ${item.saldo > 0 ? 'text-rose-500' : 'text-slate-400'}`}>Saldo</p>
                        <p className={`font-mono font-black text-xs mt-0.5 ${item.saldo > 0 ? 'text-rose-600' : 'text-slate-800'}`}>
                          ${item.saldo.toFixed(2)}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
                {statement.length === 0 && (
                  <div className="py-8 text-center px-4">
                    <CreditCard className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm font-bold text-gray-700">No hay obligaciones financieras activas</p>
                    <p className="text-xs text-slate-400 mt-0.5">La atleta no posee compromisos de pago vigentes.</p>
                  </div>
                )}
              </div>

              {/* Vista Desktop: Tabla Tradicional de Estado de Cuenta */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/90 border-b border-slate-200">
                      <th className="py-3.5 px-6 text-xs font-black text-slate-500 uppercase tracking-wider">Concepto</th>
                      <th className="py-3.5 px-6 text-xs font-black text-slate-500 uppercase tracking-wider text-right">Facturado</th>
                      <th className="py-3.5 px-6 text-xs font-black text-slate-500 uppercase tracking-wider text-right">Abonado</th>
                      <th className="py-3.5 px-6 text-xs font-black text-slate-500 uppercase tracking-wider text-right">Saldo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {statement.map(item => (
                      <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-4 px-6 font-bold text-gray-900 text-sm">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span>{item.name}</span>
                            {item.penaltyApplied > 0 && (
                              <span className="bg-rose-50 text-rose-800 border border-rose-300 text-[10px] px-2 py-0.5 rounded-md font-black uppercase tracking-wider shadow-2xs">
                                + Recargo por mora (${item.penaltyApplied.toFixed(2)})
                              </span>
                            )}
                            {item.isWaived && (
                              <span className="bg-amber-50 text-amber-900 border border-amber-300 text-[10px] px-2 py-0.5 rounded-md font-black uppercase tracking-wider shadow-2xs">
                                Mora Exonerada
                              </span>
                            )}
                            {item.isExempt && (
                              <span className="bg-amber-100/80 text-amber-900 border border-amber-300 text-[10px] px-2 py-0.5 rounded-md font-black uppercase tracking-wider shadow-2xs">
                                🤝 Exonerado
                              </span>
                            )}
                            {item.pagado > 0 && item.saldo > 0 && (
                              <span className="bg-sky-50 text-sky-800 border border-sky-200 text-[10px] px-2 py-0.5 rounded-md font-black uppercase tracking-wider shadow-2xs">
                                Abono parcial
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-4 px-6 text-right font-semibold text-slate-600 font-mono text-sm">
                          ${item.facturado.toFixed(2)}
                        </td>
                        <td className="py-4 px-6 text-right font-black text-emerald-700 font-mono text-sm">
                          ${item.pagado.toFixed(2)}
                        </td>
                        <td className={`py-4 px-6 text-right font-black font-mono text-sm ${item.saldo > 0 ? 'text-rose-600' : 'text-slate-800'}`}>
                          ${item.saldo.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                    {statement.length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-10 text-center">
                          <CreditCard className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                          <p className="text-sm font-bold text-gray-700">No hay obligaciones financieras activas</p>
                          <p className="text-xs text-slate-400 mt-0.5">La atleta no posee compromisos de pago vigentes.</p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Historial de Pagos */}
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.06),0_2px_4px_-1px_rgba(0,0,0,0.03)] overflow-hidden">
              <div className="p-5 sm:p-6 border-b border-slate-200/80 flex items-center justify-between bg-slate-50/70">
                <div>
                  <h3 className="font-black text-gray-900 text-lg flex items-center gap-2">
                    <Receipt className="w-5 h-5 text-kasa-vinotinto" />
                    Historial de Reportes
                  </h3>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">Pagos y transacciones reportadas por la jugadora.</p>
                </div>
                <span className="text-xs font-black text-slate-500 bg-white px-3 py-1 rounded-xl border border-slate-200 shadow-2xs">
                  {payments?.length || 0} {payments?.length === 1 ? 'pago' : 'pagos'}
                </span>
              </div>
              
              {/* Vista Móvil: Tarjetas Táctiles de Pagos */}
              <div className="md:hidden divide-y divide-slate-100">
                {payments?.map(pay => {
                  const isVoided = pay.status === 'Anulado'

                  return (
                    <div key={pay.id} className={`p-4 space-y-3 ${isVoided ? 'opacity-60 bg-slate-50/40' : ''}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-gray-900">
                          {formatLocalDate(pay.created_at, { day: '2-digit', month: 'short', year: 'numeric' })}
                        </span>
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-black rounded-full border ${
                          pay.status === 'Completado' ? 'bg-emerald-50 text-emerald-800 border-emerald-300' :
                          pay.status === 'Rechazado' ? 'bg-rose-50 text-rose-800 border-rose-300' :
                          pay.status === 'Anulado' ? 'bg-slate-100 text-slate-600 border-slate-300 line-through' :
                          'bg-amber-50 text-amber-800 border-amber-300'
                        }`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${
                            pay.status === 'Completado' ? 'bg-emerald-500' :
                            pay.status === 'Rechazado' ? 'bg-rose-500' :
                            pay.status === 'Anulado' ? 'bg-slate-400' :
                            'bg-amber-500'
                          }`} />
                          {pay.status}
                        </span>
                      </div>

                      {/* Auditoría Móvil */}
                      {(pay.created_by_email || pay.approved_by_email || pay.voided_by_email) && (
                        <div className="text-[10px] bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-100 flex items-center justify-between text-slate-500 font-medium">
                          {pay.created_by_email && <span>👤 <strong className="text-slate-700">{pay.created_by_email}</strong></span>}
                          {pay.approved_by_email && <span>✓ <strong className="text-emerald-700">{pay.approved_by_email}</strong></span>}
                          {pay.voided_by_email && <span>✕ <strong className="text-rose-700">{pay.voided_by_email}</strong></span>}
                          {pay.recorded_at && <span className="text-[9px] text-slate-400">{formatLocalDate(pay.recorded_at, { hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short' })}</span>}
                        </div>
                      )}

                      <div className="flex items-baseline justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-gray-900 truncate">
                            {(pay.products as any)?.name || 'Cuota'}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {pay.method || 'Método no especificado'} {pay.reference ? `• Ref #${pay.reference}` : ''}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className={`font-mono font-black text-base ${isVoided ? 'line-through text-slate-400' : 'text-gray-900'}`}>
                            {(pay.rate_type === 'EUR' ? '€' : '$')}{Number(pay.amount).toFixed(2)}
                          </span>
                          {pay.payment_currency === 'VES' && pay.transferred_amount ? (
                            <p className={`text-[11px] font-mono font-bold ${isVoided ? 'line-through text-slate-400' : 'text-slate-600'}`}>
                              Bs. {Number(pay.transferred_amount).toLocaleString('es-VE', { minimumFractionDigits: 2 })}
                            </p>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                        <div>
                          {pay.receipt_url ? (
                            <a 
                              href={pay.receipt_url} 
                              target="_blank" 
                              rel="noopener noreferrer" 
                              className="inline-flex items-center gap-1 text-xs font-bold text-kasa-vinotinto hover:underline py-1.5"
                            >
                              Ver Comprobante <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : (
                            <span className="text-[11px] text-slate-400 italic">Sin comprobante</span>
                          )}
                        </div>

                        <div>
                          <VoidPaymentButton
                            paymentId={pay.id}
                            concept={(pay.products as any)?.name || pay.concept || 'Pago'}
                            amount={Number(pay.amount)}
                            rateType={pay.rate_type || 'USD'}
                            athleteName={athlete.name}
                            status={pay.status}
                          />
                        </div>
                      </div>
                    </div>
                  )
                })}
                {(!payments || payments.length === 0) && (
                  <div className="py-8 text-center px-4">
                    <Receipt className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm font-bold text-gray-700">No hay pagos registrados</p>
                    <p className="text-xs text-slate-400 mt-0.5">Aún no se han reportado transferencias o abonos.</p>
                  </div>
                )}
              </div>

              {/* Vista Desktop: Tabla Tradicional de Pagos */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/90 border-b border-slate-200">
                      <th className="py-3.5 px-6 text-xs font-black text-slate-500 uppercase tracking-wider">Fecha y Método</th>
                      <th className="py-3.5 px-6 text-xs font-black text-slate-500 uppercase tracking-wider">Monto / Concepto</th>
                      <th className="py-3.5 px-6 text-xs font-black text-slate-500 uppercase tracking-wider text-right">Estatus</th>
                      <th className="py-3.5 px-6 text-xs font-black text-slate-500 uppercase tracking-wider text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {payments?.map(pay => {
                      const isVoided = pay.status === 'Anulado'

                      return (
                        <tr key={pay.id} className={`hover:bg-slate-50/70 transition-colors ${isVoided ? 'opacity-60 bg-slate-50/40' : ''}`}>
                          <td className="py-4 px-6 whitespace-nowrap">
                            <div className="font-bold text-gray-900 text-sm">
                              {formatLocalDate(pay.created_at, { day: '2-digit', month: 'short', year: 'numeric' })}
                            </div>
                            <div className="text-xs font-semibold text-slate-400 mt-0.5">
                              {pay.method || 'Método no especificado'} {pay.reference ? `• Ref #${pay.reference}` : ''}
                            </div>
                          </td>
                          <td className="py-4 px-6">
                            <div className={`font-mono font-black text-sm ${isVoided ? 'line-through text-slate-400' : 'text-gray-900'}`}>
                              {(pay.rate_type === 'EUR' ? '€' : '$')}{Number(pay.amount).toFixed(2)} <span className="text-[10px] text-slate-400 font-normal">{pay.rate_type || 'USD'}</span>
                            </div>
                            {pay.payment_currency === 'VES' && pay.transferred_amount ? (
                              <div className={`text-xs font-mono font-bold ${isVoided ? 'line-through text-slate-400' : 'text-slate-700'}`}>
                                Bs. {Number(pay.transferred_amount).toLocaleString('es-VE', { minimumFractionDigits: 2 })}
                                {pay.exchange_rate && Number(pay.exchange_rate) > 1 && (
                                  <span className="text-[10px] text-slate-400 font-normal ml-1">(@ {Number(pay.exchange_rate).toFixed(2)} Bs.)</span>
                                )}
                              </div>
                            ) : null}
                            <div className="text-xs text-slate-500 font-medium mt-0.5">{(pay.products as any)?.name || 'Cuota'}</div>
                            {pay.receipt_url && (
                              <a 
                                href={pay.receipt_url} 
                                target="_blank" 
                                rel="noopener noreferrer" 
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-kasa-vinotinto hover:underline mt-1"
                              >
                                Ver Comprobante <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </td>
                          <td className="py-4 px-6 text-right whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-black rounded-full border shadow-2xs ${
                              pay.status === 'Completado' ? 'bg-emerald-50 text-emerald-800 border-emerald-300' :
                              pay.status === 'Rechazado' ? 'bg-rose-50 text-rose-800 border-rose-300' :
                              pay.status === 'Anulado' ? 'bg-slate-100 text-slate-600 border-slate-300 line-through' :
                              'bg-amber-50 text-amber-800 border-amber-300'
                            }`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${
                                pay.status === 'Completado' ? 'bg-emerald-500' :
                                pay.status === 'Rechazado' ? 'bg-rose-500' :
                                pay.status === 'Anulado' ? 'bg-slate-400' :
                                'bg-amber-500'
                              }`} />
                              {pay.status}
                            </span>

                            {/* Auditoría Administrativa (Solo visible para Administradores) */}
                            {pay.created_by_email && (
                              <div className="text-[10px] text-slate-500 font-medium mt-1">
                                👤 <span className="text-slate-700 font-bold">{pay.created_by_email}</span>
                                {pay.recorded_at && (
                                  <span className="text-slate-400 block text-[9px]">
                                    {formatLocalDate(pay.recorded_at, { hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short' })}
                                  </span>
                                )}
                              </div>
                            )}
                            {pay.approved_by_email && (
                              <div className="text-[10px] text-emerald-700 font-medium mt-1">
                                ✓ <span className="font-bold">{pay.approved_by_email}</span>
                                {pay.approved_at && (
                                  <span className="text-emerald-600/70 block text-[9px]">
                                    {formatLocalDate(pay.approved_at, { hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short' })}
                                  </span>
                                )}
                              </div>
                            )}
                            {pay.voided_by_email && (
                              <div className="text-[10px] text-rose-600 font-medium mt-1">
                                ✕ <span className="font-bold">{pay.voided_by_email}</span>
                                {pay.voided_at && (
                                  <span className="text-rose-500/70 block text-[9px]">
                                    {formatLocalDate(pay.voided_at, { hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short' })}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-4 px-6 text-right whitespace-nowrap">
                            <VoidPaymentButton
                              paymentId={pay.id}
                              concept={(pay.products as any)?.name || pay.concept || 'Pago'}
                              amount={Number(pay.amount)}
                              rateType={pay.rate_type || 'USD'}
                              athleteName={athlete.name}
                              status={pay.status}
                            />
                          </td>
                        </tr>
                      )
                    })}
                    {(!payments || payments.length === 0) && (
                      <tr>
                        <td colSpan={4} className="py-10 text-center">
                          <Receipt className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                          <p className="text-sm font-bold text-gray-700">No hay pagos registrados</p>
                          <p className="text-xs text-slate-400 mt-0.5">Aún no se han reportado transferencias o abonos.</p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

          </div>
        </div>
        ) : (
          <div className="space-y-6">
            <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-sm space-y-3">
              <div className="flex items-center gap-2.5 text-slate-900">
                <ShieldCheck className="w-5 h-5 text-kasa-vinotinto" />
                <h3 className="font-black text-lg">Expediente Deportivo y Técnico</h3>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed max-w-2xl">
                Como miembro del cuerpo técnico, tienes acceso a la ficha deportiva, posición, estadísticas de campo y convocatorias a torneos de la atleta. El historial de pagos, recibos bancarios y cobros son administrados exclusivamente por la directiva del club.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <TournamentEnrollmentManager 
                athleteId={athlete.id} 
                tournamentProducts={tournamentProducts}
                initialEnrolledIds={Array.from(optInIds)}
              />

              <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-sm space-y-4">
                <div className="flex items-center gap-2 text-slate-900">
                  <Activity className="w-5 h-5 text-emerald-600" />
                  <h4 className="font-black text-base">Rendimiento en el Diamante</h4>
                </div>
                <div className="grid grid-cols-2 gap-3 text-center">
                  <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100">
                    <p className="text-[10px] font-black uppercase text-slate-400">Posición Principal</p>
                    <p className="text-lg font-mono font-black text-gray-900 mt-1">{athlete.position || 'Sin asignar'}</p>
                  </div>
                  <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100">
                    <p className="text-[10px] font-black uppercase text-slate-400">Promedio Bateo</p>
                    <p className="text-lg font-mono font-black text-sky-900 mt-1">{athlete.stats_avg ?? '.000'}</p>
                  </div>
                </div>
                <div className="p-3 bg-amber-50/60 rounded-xl border border-amber-200/70 text-[11px] text-amber-900 flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Para asignar o cambiar la posición en la alineación del juego, utiliza la <Link href="/admin/lineup" className="font-bold underline">Pizarra de Alineación</Link>.</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
