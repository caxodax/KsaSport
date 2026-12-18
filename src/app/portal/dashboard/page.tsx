import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getServiceSupabase } from '@/lib/supabase'
import { CheckCircle2, AlertCircle, ShoppingCart, Activity, ShieldCheck, Shield, User, Calendar, LogOut, Lock, PhoneCall, Trophy, CreditCard } from 'lucide-react'
import Link from 'next/link'
import { logout } from '../actions'
import QRModal from '@/components/portal/QRModal'
import AvatarUpload from '@/components/portal/AvatarUpload'
import OptInCard from '@/components/portal/OptInCard'
import TransactionHistory from '@/components/portal/TransactionHistory'
import PushNotificationCard from '@/components/portal/PushNotificationCard'
import B2BLeadCard from '@/components/portal/B2BLeadCard'
import { formatCedula } from '@/lib/cedula'
import { formatLocalDate } from '@/lib/dateUtils'
import {
  computeAthleteCreditSummary,
  formatCantinaMoney,
  normalizeCurrency,
  type CantinaCurrency
} from '@/lib/cantinaCurrency'

export const revalidate = 0;

export default async function PortalDashboard() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  const adminSupabase = getServiceSupabase()
  const [athleteRes, settingsRes] = await Promise.all([
    adminSupabase
      .from('athletes')
      .select('id, name, cedula, status, avatar_url, paid_until, position, batting_order, stats_avg, stats_hits, stats_rbi, stats_runs, has_alliance, teams(id, name, logo_url, category)')
      .eq('user_id', user.id)
      .single(),
    adminSupabase
      .from('club_settings')
      .select('whatsapp_number, logo_url')
      .eq('id', 1)
      .maybeSingle()
  ]);

  const athlete = athleteRes.data;
  const settings = settingsRes.data;

  if (!athlete) {
    redirect('/portal/link-profile')
  }

  type TeamData = {
    id?: string;
    name?: string;
    logo_url?: string | null;
    category?: string | null;
  } | null;

  const team: TeamData = Array.isArray(athlete.teams)
    ? ((athlete.teams[0] || null) as TeamData)
    : ((athlete.teams || null) as TeamData);

  // Si el atleta está inactivo, mostrar pantalla de bloqueo
  if (athlete.status === 'Inactivo') {
    return (
      <div className="flex-1 w-full max-w-2xl min-w-0 mx-auto p-4 sm:p-6 lg:p-8 flex flex-col items-center justify-center min-h-[80vh]">
        <div className="w-full bg-white rounded-3xl shadow-xl border border-gray-100 overflow-hidden text-center relative">
          
          {/* Header con gradiente de advertencia */}
          <div className="bg-gradient-to-r from-red-900 via-kasa-vinotinto to-red-950 p-8 text-white relative">
            <div className="absolute top-4 right-4">
              <form action={logout}>
                <button 
                  type="submit" 
                  className="flex items-center gap-1.5 text-xs font-bold text-white/80 hover:text-white bg-white/10 hover:bg-white/20 backdrop-blur-sm px-3 py-1.5 rounded-full transition-all border border-white/10"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Cerrar Sesión
                </button>
              </form>
            </div>

            <div className="w-20 h-20 bg-white/10 backdrop-blur-md rounded-full flex items-center justify-center mx-auto mb-4 ring-4 ring-white/20">
              <Lock className="w-10 h-10 text-white" />
            </div>

            <span className="inline-block px-3 py-1 bg-red-500/30 border border-red-400/40 text-red-200 text-xs font-black uppercase tracking-widest rounded-full mb-2">
              Perfil Inactivo
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-white">Acceso Restringido</h1>
            <p className="text-white/80 text-sm mt-1 max-w-md mx-auto">
              Tu cuenta de atleta no se encuentra activa en el sistema de Kasa Sports.
            </p>
          </div>

          {/* Cuerpo informativo */}
          <div className="p-6 sm:p-8 space-y-6">
            
            {/* Tarjeta de datos del atleta */}
            <div className="bg-gray-50 rounded-2xl p-4 border border-gray-100 flex flex-col sm:flex-row items-center justify-between gap-4 text-left">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-gray-200 overflow-hidden flex items-center justify-center shrink-0">
                  {athlete.avatar_url ? (
                    <img 
                      src={athlete.avatar_url} 
                      alt={athlete.name} 
                      loading="lazy" 
                      decoding="async" 
                      className="w-full h-full object-cover" 
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-rose-950 via-kasa-vinotinto to-amber-600 flex items-center justify-center text-white font-black text-sm">
                      {athlete.name?.slice(0, 2).toUpperCase() || 'KS'}
                    </div>
                  )}
                </div>
                <div>
                  <h3 className="font-bold text-gray-900 leading-tight">{athlete.name}</h3>
                  <p className="text-xs text-gray-500 font-medium">C.I: {formatCedula(athlete.cedula)}</p>
                </div>
              </div>
              <div className="flex sm:flex-col items-center sm:items-end gap-2 sm:gap-1 w-full sm:w-auto justify-between sm:justify-start border-t sm:border-t-0 pt-2 sm:pt-0 border-gray-200">
                <span className="text-xs font-medium text-gray-700 bg-white px-2.5 py-1 rounded-lg border border-gray-200 flex items-center gap-1.5 shadow-2xs">
                  {team?.logo_url && (
                    <img 
                      src={team.logo_url} 
                      alt="" 
                      loading="lazy" 
                      decoding="async" 
                      className="w-3.5 h-3.5 rounded-full object-cover shrink-0" 
                    />
                  )}
                  {team?.name || 'Sin equipo'}
                </span>
                <span className="text-[11px] font-bold text-red-600 bg-red-50 px-2.5 py-0.5 rounded-full border border-red-100">
                  Estatus: Inactivo
                </span>
              </div>
            </div>

            {/* Mensaje de instrucciones */}
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 text-left">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h4 className="font-bold text-amber-900 text-sm">¿Deseas reactivar tu membresía?</h4>
                  <p className="text-xs text-amber-800 leading-relaxed">
                    Para reactivar tu cupo deportivo, registrar pagos o consultar tu situación en la academia, debes ponerte en contacto directamente con la administración de Kasa Sports.
                  </p>
                </div>
              </div>
            </div>

            {/* Acciones */}
            <div className="pt-2 flex flex-col sm:flex-row gap-3">
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`Hola, Administración de Kasa Sports. Mi cuenta está inactiva y deseo consultar sobre mi cupo/reactivación. Atleta: ${athlete.name}, C.I: ${athlete.cedula}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 flex items-center justify-center gap-2 bg-green-600 hover:bg-green-700 text-white font-bold py-3.5 px-6 rounded-xl transition-all shadow-md hover:shadow-lg text-sm"
              >
                <PhoneCall className="w-4 h-4" />
                Contactar al Administrador
              </a>
              
              <form action={logout} className="sm:w-auto">
                <button
                  type="submit"
                  className="w-full sm:w-auto px-5 py-3.5 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold rounded-xl transition-colors text-sm"
                >
                  Cerrar Sesión
                </button>
              </form>
            </div>

          </div>

          {/* Footer discreto */}
          <div className="bg-gray-50 px-6 py-3 border-t border-gray-100 text-xs text-gray-400">
            Kasa Sports • Sistema de Control y Gestión Deportiva
          </div>

        </div>
      </div>
    )
  }

  // Obtener últimos pagos
  const { data: payments } = await adminSupabase
    .from('payments')
    .select('*, products(name, price, allows_installments, rate_type)')
    .eq('athlete_id', athlete.id)
    .order('created_at', { ascending: false })

  // Obtener exoneraciones
  const { data: athleteExemptions } = await adminSupabase
    .from('athlete_exemptions')
    .select('product_id')
    .eq('athlete_id', athlete.id)

  const exemptIds = new Set(athleteExemptions?.map(e => e.product_id) || [])

  // Calcular deudas activas (productos con abonos parciales)
  const activeDebts: any[] = []
  if (payments) {
    const productPayments = new Map<string, { totalPaid: number, product: any }>()
    payments.forEach(pay => {
      if (pay.status === 'Completado' || pay.status === 'Pendiente') {
        const prod = pay.products as any
        if (prod && prod.allows_installments) {
          const current = productPayments.get(pay.product_id) || { totalPaid: 0, product: { ...prod, id: pay.product_id } }
          current.totalPaid += Number(pay.amount)
          productPayments.set(pay.product_id, current)
        }
      }
    })

    productPayments.forEach(val => {
      if (exemptIds.has(val.product.id)) return
      const remaining = Number(val.product.price) - val.totalPaid
      if (remaining > 0) {
        const symbol = val.product.rate_type === 'EUR' ? '€' : '$'
        activeDebts.push({
          id: val.product.id,
          name: val.product.name,
          total: Number(val.product.price),
          paid: val.totalPaid,
          remaining: remaining,
          currencySymbol: symbol,
          rateType: val.product.rate_type || 'USD'
        })
      }
    })
  }

  // Opt-ins (Invitaciones a torneos)
  const { data: optInProducts } = await adminSupabase
    .from('products')
    .select('id, name, price, description, rate_type')
    .eq('is_active', true)
    .eq('requires_opt_in', true)

  const { data: athleteOptIns } = await adminSupabase
    .from('athlete_product_opt_ins')
    .select('product_id')
    .eq('athlete_id', athlete.id)

  const optedInIds = new Set(athleteOptIns?.map(o => o.product_id) || [])
  const pendingInvitations = optInProducts?.filter(p => !optedInIds.has(p.id)) || []

  // Consultar cuenta de crédito de cantina
  const { data: foodCredit } = await adminSupabase
    .from('food_credit_accounts')
    .select('*')
    .eq('athlete_id', athlete.id)
    .maybeSingle()

  let cantinaDebtLabel = ''
  if (Number(foodCredit?.balance || 0) > 0) {
    const [
      { data: foodOrders },
      { data: foodPayments },
      { data: foodProducts }
    ] = await Promise.all([
      adminSupabase
        .from('food_orders')
        .select('*, food_order_items(*)')
        .eq('athlete_id', athlete.id),
      adminSupabase
        .from('food_payments')
        .select('*')
        .eq('athlete_id', athlete.id)
        .eq('status', 'Completado'),
      adminSupabase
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

  return (
    <div className="relative flex-1 w-full max-w-7xl min-w-0 mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
      
      {/* MARCA DE AGUA OFICIAL DEL EQUIPO EN EL FONDO CLARO (Móvil y Desktop) */}
      {team?.logo_url && (
        <div className="fixed inset-0 pointer-events-none z-0 flex items-center justify-center select-none overflow-hidden">
          <div className="w-[300px] sm:w-[420px] md:w-[500px] h-[300px] sm:h-[420px] md:h-[500px] opacity-[0.045] mix-blend-multiply flex items-center justify-center">
            <img 
              src={team.logo_url} 
              alt="" 
              loading="lazy"
              decoding="async"
              className="w-full h-full object-contain filter contrast-125" 
            />
          </div>
        </div>
      )}

      {/* HEADER / HERO SECTION (Modern Glassmorphism & Limpio) */}
      <div className="relative z-10 rounded-3xl overflow-hidden shadow-xl border border-white/20">
        <div className="absolute inset-0 bg-gradient-to-br from-[#2C040B] via-kasa-vinotinto to-[#140105] z-0"></div>
        <div className="absolute inset-0 opacity-15 bg-[radial-gradient(#ffffff_1px,transparent_1px)] [background-size:20px_20px] z-0 mix-blend-overlay"></div>

        {/* CINTILLO SUPERIOR: FRANQUICIA OFICIAL & LOGOUT */}
        <div className="relative z-10 px-6 pt-4.5 pb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/25 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-kasa-dorado animate-pulse shrink-0" />
            <span className="text-[11px] sm:text-xs font-black uppercase tracking-wider text-kasa-dorado font-display">
              {team?.name ? `Franquicia Oficial • ${team.name}` : 'Atleta Oficial • KsaSport'}
            </span>
            {team?.category && (
              <span className="text-[10px] uppercase font-bold text-white/80 bg-white/10 px-2.5 py-0.5 rounded-full border border-white/15">
                {team.category}
              </span>
            )}
          </div>

          <form action={logout}>
            <button type="submit" className="flex items-center gap-1.5 text-xs font-bold text-white/80 hover:text-white bg-white/10 hover:bg-white/20 backdrop-blur-sm px-3.5 py-1.5 rounded-full transition-all border border-white/15 active:scale-95 cursor-pointer">
              <LogOut className="w-3.5 h-3.5" />
              <span>Cerrar Sesión</span>
            </button>
          </form>
        </div>

        <div className="relative z-10 px-6 pb-8 md:px-10 md:pb-10 pt-4 flex flex-col md:flex-row items-center md:items-end gap-6 md:gap-10">
          
          <div className="shrink-0 relative">
            <div className="w-28 h-28 md:w-36 md:h-36 rounded-full shadow-2xl overflow-hidden ring-4 ring-white/15">
              <AvatarUpload athleteId={athlete.id} currentAvatar={athlete.avatar_url} athleteName={athlete.name} />
            </div>

            {/* Micro-escudo oficial del equipo acoplado (Dual-crest / Pro Athlete Badge) */}
            {team?.logo_url && (
              <div 
                className="absolute -bottom-1 -right-1 w-10 h-10 md:w-12 md:h-12 rounded-full bg-white p-0.5 shadow-2xl ring-2 ring-kasa-dorado border-2 border-white overflow-hidden flex items-center justify-center z-20 transition-transform duration-300 hover:scale-110" 
                title={`Equipo: ${team?.name}`}
              >
                <img 
                  src={team.logo_url} 
                  alt={team?.name || 'Escudo del equipo'} 
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover rounded-full" 
                />
              </div>
            )}

            {/* Micro-indicador de solvencia con pulso */}
            <div 
              className={`absolute top-1 right-1 w-4 h-4 rounded-full border-2 border-white z-20 ${
                athlete.status === 'Solvente' ? 'bg-emerald-500' : 'bg-red-500'
              }`}
              title={`Estatus: ${athlete.status}`}
            >
              <span className={`absolute inset-0 rounded-full animate-ping opacity-75 ${
                athlete.status === 'Solvente' ? 'bg-emerald-400' : 'bg-red-400'
              }`}></span>
            </div>

            {athlete.has_alliance && (
              <div className="absolute -top-2 left-1/2 -translate-x-1/2 bg-kasa-dorado text-kasa-vinotinto text-[10px] uppercase font-black px-3 py-1 rounded-full shadow-lg border border-yellow-300 flex items-center gap-1 z-20">
                <ShieldCheck className="w-3 h-3" />
                Alianza
              </div>
            )}
          </div>

          <div className="flex-1 text-center md:text-left min-w-0">
            <h1 className="text-3xl sm:text-5xl md:text-6xl font-display uppercase text-white leading-tight tracking-wide drop-shadow-md mb-2 break-words">
              {athlete.name}
            </h1>
            <div className="flex flex-wrap items-center justify-center md:justify-start gap-2.5 mt-1">
              <span className="text-white/90 font-medium bg-black/30 backdrop-blur-sm px-3.5 py-1.5 rounded-xl text-xs sm:text-sm border border-white/10">
                C.I: {formatCedula(athlete.cedula)}
              </span>

              {/* Badge de Equipo Enriquecido: Escudo miniatura + Nombre + Categoría */}
              <div className="inline-flex items-center gap-2 bg-gradient-to-r from-white/15 to-white/10 backdrop-blur-md px-3.5 py-1.5 rounded-xl border border-white/20 shadow-xs">
                {team?.logo_url ? (
                  <img 
                    src={team.logo_url} 
                    alt={team?.name} 
                    loading="lazy"
                    decoding="async"
                    className="w-4 h-4 rounded-full object-cover shadow-2xs ring-1 ring-white/30 shrink-0" 
                  />
                ) : (
                  <Trophy className="w-3.5 h-3.5 text-kasa-dorado shrink-0" />
                )}
                <span className="text-white font-black text-xs sm:text-sm tracking-wide">
                  {team?.name || 'Sin equipo asignado'}
                </span>
                {team?.category && (
                  <span className="text-kasa-dorado font-black text-[10px] uppercase tracking-wider pl-1.5 border-l border-white/20">
                    {team.category}
                  </span>
                )}
              </div>

              {/* Posición táctica si existe */}
              {athlete.position && (
                <span className="text-amber-200 font-bold bg-amber-950/40 backdrop-blur-sm px-3 py-1.5 rounded-xl text-xs sm:text-sm border border-amber-400/30">
                  Pos: {athlete.position}
                </span>
              )}
            </div>
          </div>

          <div className="shrink-0 flex flex-wrap sm:flex-nowrap gap-2.5 items-center w-full md:w-auto">
            <QRModal 
              athleteId={athlete.id} 
              status={athlete.status} 
              teamName={team?.name}
              teamLogoUrl={team?.logo_url}
              athleteName={athlete.name}
              athlete={athlete}
              team={team}
              initialTab="cromo"
              triggerLabel="Mi Cromo Pro 3D"
              triggerClassName="w-full sm:w-auto flex items-center justify-center gap-2 bg-gradient-to-r from-amber-500/25 to-kasa-dorado/25 hover:from-amber-500/35 hover:to-kasa-dorado/35 text-amber-200 border border-kasa-dorado/40 font-black py-3 px-5 rounded-2xl transition-all shadow-md active:scale-95 cursor-pointer backdrop-blur-md"
            />
            <QRModal 
              athleteId={athlete.id} 
              status={athlete.status} 
              teamName={team?.name}
              teamLogoUrl={team?.logo_url}
              athleteName={athlete.name}
              athlete={athlete}
              team={team}
              initialTab="qr"
              triggerLabel="Carnet QR"
              triggerClassName="w-full sm:w-auto flex items-center justify-center gap-2 bg-white/10 hover:bg-white/20 backdrop-blur-md text-white border border-white/20 font-bold py-3 px-5 rounded-2xl transition-all shadow-md active:scale-95 cursor-pointer"
            />
            <Link 
              href="/portal/dashboard/pagos" 
              prefetch={false}
              className="w-full sm:w-auto flex items-center justify-center gap-2 bg-gradient-to-r from-kasa-dorado via-yellow-400 to-amber-500 hover:from-yellow-300 hover:to-amber-400 text-kasa-vinotinto font-black py-3 px-6 rounded-2xl transition-all shadow-lg hover:shadow-yellow-500/20 transform hover:-translate-y-0.5 active:scale-95"
            >
              <ShoppingCart className="w-5 h-5" />
              PAGAR
            </Link>
          </div>
        </div>
      </div>

      {/* TARJETA DE CONEXIÓN PUSH / ALERTAS NATIVAS */}
      <PushNotificationCard athleteId={athlete.id} />

      {/* GRID PRINCIPAL */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* COLUMNA IZQUIERDA (Estado y Estadísticas) */}
        <div className="lg:col-span-1 space-y-6">
          
          {/* Tarjeta Estatus Deportivo/Financiero */}
          <div className="card-premium p-6 flex flex-col items-center text-center relative overflow-hidden group hover:shadow-premium-hover transition-all">
            <div className={`absolute top-0 w-full h-1.5 ${athlete.status === 'Solvente' ? 'bg-emerald-500' : 'bg-rose-500'}`}></div>
            
            {athlete.status === 'Solvente' ? (
              <>
                <div className="w-16 h-16 rounded-2xl bg-emerald-50 flex items-center justify-center mb-4 group-hover:scale-105 transition-transform duration-300 border border-emerald-100/80 shadow-2xs">
                  <CheckCircle2 className="w-8 h-8 text-emerald-600" />
                </div>
                <h3 className="text-3xl font-display uppercase tracking-wider text-gray-900 mb-0.5">Solvente</h3>
                <p className="text-sm text-emerald-600 font-bold">Luz verde para jugar.</p>
                {athlete.paid_until && (
                  <div className="mt-4 bg-gray-50 border border-gray-100 px-4 py-2 rounded-xl text-xs font-bold text-gray-600 flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-gray-400" />
                    Válido hasta: {formatLocalDate(athlete.paid_until, { day: 'numeric', month: 'long', year: 'numeric' })}
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="w-16 h-16 rounded-2xl bg-rose-50 flex items-center justify-center mb-4 group-hover:scale-105 transition-transform duration-300 border border-rose-100/80 shadow-2xs">
                  <AlertCircle className="w-8 h-8 text-rose-600" />
                </div>
                <h3 className="text-3xl font-display uppercase tracking-wider text-rose-600 mb-0.5">Morosidad</h3>
                <p className="text-sm text-rose-600 font-bold">Participación restringida.</p>
                {athlete.paid_until && (
                  <div className="mt-4 bg-gray-50 border border-gray-100 px-4 py-2 rounded-xl text-xs font-bold text-gray-600 flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-gray-400" />
                    Vencido desde: {formatLocalDate(athlete.paid_until, { day: 'numeric', month: 'long', year: 'numeric' })}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Tarjeta de Estadísticas Dinámica (Athletic Stat Box) */}
          <div className="card-premium p-6 shadow-premium">
            <h3 className="font-black text-gray-900 flex items-center gap-2 mb-4">
              <Activity className="w-5 h-5 text-kasa-dorado-dark" />
              Estadísticas de Temporada
            </h3>
            
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-gradient-to-br from-gray-50 to-white p-4 rounded-2xl border border-gray-100 shadow-[inset_0_2px_4px_rgba(0,0,0,0.02)] hover:shadow-md transition-shadow">
                <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest mb-1">Promedio</p>
                <p className="text-4xl sm:text-5xl font-display tracking-wider text-amber-700">{athlete.stats_avg ? Number(athlete.stats_avg).toFixed(3).replace('0.', '.') : '.000'}</p>
              </div>
              <div className="bg-gradient-to-br from-gray-50 to-white p-4 rounded-2xl border border-gray-100 shadow-[inset_0_2px_4px_rgba(0,0,0,0.02)] hover:shadow-md transition-shadow">
                <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest mb-1">Hits</p>
                <p className="text-4xl sm:text-5xl font-display tracking-wider text-gray-900">{athlete.stats_hits || 0}</p>
              </div>
              <div className="bg-gradient-to-br from-gray-50 to-white p-4 rounded-2xl border border-gray-100 shadow-[inset_0_2px_4px_rgba(0,0,0,0.02)] hover:shadow-md transition-shadow">
                <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest mb-1">Impulsadas</p>
                <p className="text-4xl sm:text-5xl font-display tracking-wider text-gray-900">{athlete.stats_rbi || 0}</p>
              </div>
              <div className="bg-gradient-to-br from-gray-50 to-white p-4 rounded-2xl border border-gray-100 shadow-[inset_0_2px_4px_rgba(0,0,0,0.02)] hover:shadow-md transition-shadow">
                <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest mb-1">Anotadas</p>
                <p className="text-4xl sm:text-5xl font-display tracking-wider text-gray-900">{athlete.stats_runs || 0}</p>
              </div>
            </div>
          </div>
        </div>

        {/* COLUMNA DERECHA (Transacciones, Opt-ins y Deudas) */}
        <div className="lg:col-span-2 space-y-6">
          
          {pendingInvitations.length > 0 && (
            <div className="flex flex-col gap-4">
              {pendingInvitations.map(invitation => (
                <OptInCard key={invitation.id} athleteId={athlete.id} product={invitation} />
              ))}
            </div>
          )}

          {/* Tarjeta Lineup Oficial del Equipo */}
          <div className="bg-gradient-to-r from-red-950 via-kasa-vinotinto to-red-900 rounded-3xl p-5 sm:p-6 text-white shadow-premium border border-red-800/80 hover:border-kasa-dorado/40 transition-all flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 relative overflow-hidden">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-white/10 text-kasa-dorado flex items-center justify-center shrink-0 border border-white/10">
                <Shield className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-black text-base text-white">Lineup Oficial: {team?.name || 'Tu Equipo'}</h3>
                  {athlete.position && (
                    <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-black px-2.5 py-0.5 rounded-full">
                      Posición: {athlete.position}
                    </span>
                  )}
                  {athlete.batting_order && (
                    <span className="bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[10px] font-black px-2.5 py-0.5 rounded-full">
                      {athlete.batting_order}° al Bate
                    </span>
                  )}
                </div>
                <p className="text-xs text-red-100/80 mt-0.5">
                  Consulta las posiciones defensivas en el campo y el orden al bate oficial.
                </p>
              </div>
            </div>

            <Link
              href="/portal/dashboard/lineup"
              prefetch={false}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-kasa-dorado hover:bg-yellow-400 text-kasa-vinotinto font-black text-xs transition-colors shadow-md text-center flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            >
              Ver Alineación Oficial ➜
            </Link>
          </div>

          {/* Tarjeta Créditos KsaSports */}
          <div className="bg-gradient-to-r from-slate-900 via-zinc-900 to-slate-950 rounded-3xl p-5 sm:p-6 text-white shadow-premium border border-zinc-800/80 hover:border-kasa-dorado/30 transition-all flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 relative overflow-hidden">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-white/10 text-kasa-dorado flex items-center justify-center shrink-0 border border-white/10">
                <CreditCard className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-black text-base text-white">Créditos KsaSports</h3>
                  {cantinaDebtLabel ? (
                    <span className="bg-rose-500/20 text-rose-300 border border-rose-500/30 text-[10px] font-black px-2.5 py-0.5 rounded-full">
                      {cantinaDebtLabel}
                    </span>
                  ) : (
                    <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-black px-2.5 py-0.5 rounded-full">
                      Al día
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Línea de crédito para consumos en la sede deportiva.
                </p>
              </div>
            </div>

            <Link
              href="/portal/dashboard/cantina"
              prefetch={false}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-kasa-dorado hover:bg-yellow-400 text-kasa-vinotinto font-black text-xs transition-colors shadow-md text-center flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            >
              Ver Créditos & Pagar ➜
            </Link>
          </div>

          {activeDebts.length > 0 && (
            <div className="card-premium shadow-premium overflow-hidden relative">
              <div className="absolute top-0 left-0 w-1.5 h-full bg-rose-500"></div>
              <div className="p-6 border-b border-gray-100 bg-gray-50/50 pl-8">
                <h3 className="text-lg font-black text-gray-900 flex items-center gap-2">
                  <AlertCircle className="w-5 h-5 text-rose-500" />
                  Deudas Activas (Abonos)
                </h3>
              </div>
              <div className="divide-y divide-gray-100 p-4 sm:p-6 pl-8 space-y-4">
                {activeDebts.map((debt, idx) => (
                  <div key={idx} className="bg-white p-5 rounded-2xl border border-gray-100 shadow-2xs hover:border-rose-200 transition-colors">
                    <div className="flex justify-between items-start mb-4">
                      <div>
                        <h4 className="font-bold text-gray-900">{debt.name}</h4>
                        <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mt-1">Costo Total: {debt.currencySymbol}{debt.total.toFixed(2)}</p>
                      </div>
                      <span className="bg-red-50 text-red-700 text-xs font-black px-3 py-1 rounded-full border border-red-100">
                        Resta: {debt.currencySymbol}{debt.remaining.toFixed(2)}
                      </span>
                    </div>
                    
                    <div className="w-full bg-gray-100 rounded-full h-3 mb-2 overflow-hidden shadow-inner">
                      <div className="bg-gradient-to-r from-green-400 to-green-500 h-full rounded-full transition-all duration-1000 ease-out relative" style={{ width: `${Math.min(100, (debt.paid / debt.total) * 100)}%` }}>
                        <div className="absolute inset-0 bg-white/20" style={{ backgroundImage: 'linear-gradient(45deg,rgba(255,255,255,.15) 25%,transparent 25%,transparent 50%,rgba(255,255,255,.15) 50%,rgba(255,255,255,.15) 75%,transparent 75%,transparent)', backgroundSize: '1rem 1rem' }}></div>
                      </div>
                    </div>
                    
                    <div className="flex justify-between text-xs">
                      <span className="text-green-600 font-bold">Abonado: {debt.currencySymbol}{debt.paid.toFixed(2)}</span>
                      <span className="text-gray-400 font-medium">Progreso: {Math.round((debt.paid / debt.total) * 100)}%</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Componente Cliente de Historial Paginado */}
          <div className="h-auto md:h-auto">
             <TransactionHistory payments={payments || []} />
          </div>

        </div>
      </div>

      {/* TARJETA DE CAPTACIÓN B2B / LLEVA KSASPORT A TU LIGA */}
      <div className="pt-2">
        <B2BLeadCard
          whatsappNumber={settings?.whatsapp_number}
          sourceContext={`Portal del Atleta (${athlete.name})`}
        />
      </div>
    </div>
  )
}
