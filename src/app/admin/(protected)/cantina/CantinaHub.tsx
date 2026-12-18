"use client"

import { useState, useMemo } from "react"
import { toast as sonnerToast } from "sonner"
import {
  UtensilsCrossed,
  ShoppingCart,
  Users,
  CreditCard,
  Search,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Clock,
  X,
  FileText,
  Check,
  Download,
  AlertTriangle,
  ShoppingBag,
  Landmark,
  Edit,
  ChevronLeft,
  ChevronRight
} from "lucide-react"
import { formatCedula } from "@/lib/cedula"
import { formatLocalDateShort } from "@/lib/dateUtils"
import {
  CANTINA_CURRENCIES,
  currencySymbol,
  formatCantinaMoney,
  getRateForCurrency,
  normalizeCurrency,
  resolveOrderItemsWithCurrency,
  resolveOrderCurrency,
  resolvePaymentCurrency,
  computeSummaryBs,
  type AthleteCreditSummary,
  type CantinaCurrency,
} from "@/lib/cantinaCurrency"
import DateRangeFilter from "../DateRangeFilter"
import {
  createFoodOrder,
  updateFoodCreditLimit,
  recordManualFoodPayment,
  approveFoodPayment,
  rejectFoodPayment,
  createFoodProduct,
  updateFoodProduct,
  toggleFoodProduct,
  deleteFoodProduct,
  createFoodCategory
} from "./actions"

function formatMoneyWithCode(amount: number, currency?: string | null): string {
  const curr = normalizeCurrency(currency)
  const formatted = formatCantinaMoney(amount, curr)
  return curr === "USDT" ? formatted : `${formatted} ${curr}`
}

function currencyBadgeClass(currency?: string | null): string {
  const curr = normalizeCurrency(currency)
  if (curr === "USD") return "bg-emerald-50 text-emerald-700 border-emerald-200"
  if (curr === "USDT") return "bg-cyan-50 text-cyan-700 border-cyan-200"
  return "bg-indigo-50 text-indigo-700 border-indigo-200"
}

function createEmptyCreditSummary(creditLimit = 50, primaryCurrency: CantinaCurrency = "EUR"): AthleteCreditSummary {
  return {
    balances: { EUR: 0, USD: 0, USDT: 0 },
    activeCurrencies: [],
    primaryCurrency,
    totalNominal: 0,
    creditLimit,
    hasDebt: false,
    hasMixedCurrencies: false,
  }
}

interface CantinaHubProps {
  foodCategories: any[]
  foodProducts: any[]
  athletes: any[]
  creditAccounts: any[]
  creditSummaries: Record<string, AthleteCreditSummary>
  foodOrders: any[]
  foodPayments: any[]
  teams: any[]
  sportCategories: any[]
  rates: any
  dateRangeStr: string
}

export default function CantinaHub({
  foodCategories,
  foodProducts,
  athletes,
  creditAccounts,
  creditSummaries,
  foodOrders,
  foodPayments,
  teams,
  sportCategories,
  rates,
  dateRangeStr
}: CantinaHubProps) {
  const [activeTab, setActiveTab] = useState<"pos" | "catalog" | "credit" | "verification" | "reports">("pos")

  const showToast = (message: string, type: "success" | "error" = "success") => {
    if (type === "error") {
      sonnerToast.error(message)
    } else {
      sonnerToast.success(message)
    }
  }

  const productCurrencyMap = useMemo(() => {
    const map = new Map<string, CantinaCurrency>()
    foodProducts.forEach(p => {
      if (p?.id) map.set(p.id, normalizeCurrency(p.currency))
    })
    return map
  }, [foodProducts])

  const creditAccountLimitMap = useMemo(() => {
    const map = new Map<string, number>()
    creditAccounts.forEach(acc => {
      map.set(acc.athlete_id, Number(acc.credit_limit ?? 50))
    })
    return map
  }, [creditAccounts])

  const getAthleteCredit = (athleteId?: string | null): AthleteCreditSummary => {
    if (athleteId && creditSummaries?.[athleteId]) {
      return creditSummaries[athleteId]
    }
    const fallbackLimit = athleteId ? (creditAccountLimitMap.get(athleteId) ?? 50) : 50
    return createEmptyCreditSummary(fallbackLimit, "EUR")
  }

  const pendingPaymentsCount = useMemo(() => {
    return foodPayments.filter(p => p.status === "Pendiente").length
  }, [foodPayments])

  const athletesWithDebtCount = useMemo(() => {
    return athletes.filter(a => getAthleteCredit(a.id).hasDebt).length
  }, [athletes, creditSummaries, creditAccountLimitMap])

  // TAB 1: POS
  const [selectedAthleteId, setSelectedAthleteId] = useState<string | null>(null)
  const [athleteSearch, setAthleteSearch] = useState("")
  const [sportCatFilter, setSportCatFilter] = useState("")
  const [teamFilter, setTeamFilter] = useState("")
  const [foodCatFilter, setFoodCatFilter] = useState("")
  const [cart, setCart] = useState<{ [productId: string]: { product: any; quantity: number } }>({})
  const [orderNotes, setOrderNotes] = useState("")
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false)
  const [isMobileCartOpen, setIsMobileCartOpen] = useState(false)

  const selectedAthlete = useMemo(() => {
    return athletes.find(a => a.id === selectedAthleteId) || null
  }, [athletes, selectedAthleteId])

  const selectedAthleteCredit = useMemo(() => {
    return getAthleteCredit(selectedAthleteId)
  }, [selectedAthleteId, creditSummaries, creditAccountLimitMap])

  const filteredAthletes = useMemo(() => {
    return athletes.filter(a => {
      const team = a.teams ? (Array.isArray(a.teams) ? a.teams[0] : a.teams) : null
      if (sportCatFilter && team?.category !== sportCatFilter) return false
      if (teamFilter && a.team_id !== teamFilter) return false
      if (athleteSearch.trim()) {
        const query = athleteSearch.toLowerCase().trim()
        const matchName = a.name?.toLowerCase().includes(query)
        const matchCedula = a.cedula?.toLowerCase().includes(query)
        return matchName || matchCedula
      }
      return true
    })
  }, [athletes, sportCatFilter, teamFilter, athleteSearch])

  const filteredFoodProducts = useMemo(() => {
    return foodProducts.filter(p => {
      if (foodCatFilter && p.category_id !== foodCatFilter) return false
      return true
    })
  }, [foodProducts, foodCatFilter])

  const addToCart = (product: any) => {
    setCart(prev => {
      const current = prev[product.id]
      const newQty = current ? current.quantity + 1 : 1
      return { ...prev, [product.id]: { product, quantity: newQty } }
    })
  }

  const removeFromCart = (productId: string) => {
    setCart(prev => {
      const current = prev[productId]
      if (!current) return prev
      if (current.quantity <= 1) {
        const copy = { ...prev }
        delete copy[productId]
        return copy
      }
      return { ...prev, [productId]: { ...current, quantity: current.quantity - 1 } }
    })
  }

  const clearCartItem = (productId: string) => {
    setCart(prev => {
      const copy = { ...prev }
      delete copy[productId]
      return copy
    })
  }

  const clearCart = () => {
    setCart({})
    setOrderNotes("")
  }

  const getEffectiveRate = (curr: string = "EUR") => getRateForCurrency(rates, curr)

  const cartItemsArray = useMemo(() => Object.values(cart), [cart])
  const cartTotalsByCurrency = useMemo(() => {
    const totals: Record<CantinaCurrency, number> = { EUR: 0, USD: 0, USDT: 0 }
    cartItemsArray.forEach(item => {
      const curr = normalizeCurrency(item.product.currency)
      totals[curr] = Number((totals[curr] + Number(item.product.price) * item.quantity).toFixed(2))
    })
    return totals
  }, [cartItemsArray])
  const cartActiveCurrencies = useMemo(
    () => CANTINA_CURRENCIES.filter(c => cartTotalsByCurrency[c] > 0),
    [cartTotalsByCurrency]
  )
  const cartTotalNominal = useMemo(
    () => Number(CANTINA_CURRENCIES.reduce((sum, c) => sum + cartTotalsByCurrency[c], 0).toFixed(2)),
    [cartTotalsByCurrency]
  )
  const cartTotalBs = useMemo(() => {
    return Number(
      cartItemsArray
        .reduce((sum, item) => sum + Number(item.product.price) * item.quantity * getRateForCurrency(rates, item.product.currency), 0)
        .toFixed(2)
    )
  }, [cartItemsArray, rates])
  const cartTotalItemsCount = useMemo(() => {
    return cartItemsArray.reduce((sum, item) => sum + item.quantity, 0)
  }, [cartItemsArray])

  const projectedDebtByCurrency = useMemo(() => {
    const res: Record<CantinaCurrency, number> = { EUR: 0, USD: 0, USDT: 0 }
    CANTINA_CURRENCIES.forEach(c => {
      res[c] = Number((selectedAthleteCredit.balances[c] + cartTotalsByCurrency[c]).toFixed(2))
    })
    return res
  }, [selectedAthleteCredit, cartTotalsByCurrency])
  const projectedActiveCurrencies = useMemo(
    () => CANTINA_CURRENCIES.filter(c => projectedDebtByCurrency[c] > 0),
    [projectedDebtByCurrency]
  )
  const projectedNominalDebt = Number((selectedAthleteCredit.totalNominal + cartTotalNominal).toFixed(2))
  const isCreditExceeded = projectedNominalDebt > selectedAthleteCredit.creditLimit

  const handleConfirmOrder = async () => {
    if (!selectedAthleteId) {
      showToast("Selecciona un atleta antes de confirmar la venta.", "error")
      return
    }
    if (cartItemsArray.length === 0) {
      showToast("Agrega al menos un producto a la comanda.", "error")
      return
    }

    setIsSubmittingOrder(true)
    try {
      const itemsPayload = cartItemsArray.map(item => ({
        productId: item.product.id,
        productName: item.product.name,
        quantity: item.quantity,
        unitPrice: Number(item.product.price),
        subtotal: Number((Number(item.product.price) * item.quantity).toFixed(2)),
        currency: normalizeCurrency(item.product.currency)
      }))

      const formattedCartSummary = cartActiveCurrencies
        .map(c => formatMoneyWithCode(cartTotalsByCurrency[c], c))
        .join(" + ")

      const res = await createFoodOrder(selectedAthleteId, itemsPayload, orderNotes)
      if (res?.error) {
        showToast(res.error, "error")
      } else {
        showToast(`¡Venta de ${formattedCartSummary} asignada exitosamente a ${selectedAthlete?.name}!`, "success")
        clearCart()
        setIsMobileCartOpen(false)
      }
    } catch (err: any) {
      showToast(err?.message || "Error al procesar la comanda.", "error")
    } finally {
      setIsSubmittingOrder(false)
    }
  }

  // TAB 2: CATÁLOGO
  const [isProductModalOpen, setIsProductModalOpen] = useState(false)
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState<any | null>(null)
  const [productModalCurrency, setProductModalCurrency] = useState<string>("EUR")
  const [productModalPrice, setProductModalPrice] = useState<string>("")
  const [newCategoryName, setNewCategoryName] = useState("")

  // TAB 3: CUENTAS POR COBRAR
  const [creditFilterDebtOnly, setCreditFilterDebtOnly] = useState(false)
  const [creditSearchQuery, setCreditSearchQuery] = useState("")
  const [creditCurrentPage, setCreditCurrentPage] = useState(1)
  const creditPageSize = 15

  const filteredCreditAthletes = useMemo(() => {
    return athletes.filter(a => {
      const summary = getAthleteCredit(a.id)
      if (creditFilterDebtOnly && !summary.hasDebt) return false
      if (creditSearchQuery.trim()) {
        const q = creditSearchQuery.toLowerCase().trim()
        return a.name.toLowerCase().includes(q) || a.cedula.toLowerCase().includes(q)
      }
      return true
    })
  }, [athletes, creditSummaries, creditAccountLimitMap, creditFilterDebtOnly, creditSearchQuery])

  const creditTotalPages = Math.ceil(filteredCreditAthletes.length / creditPageSize) || 1
  const creditSafePage = Math.min(creditCurrentPage, creditTotalPages)
  const paginatedCreditAthletes = useMemo(() => {
    const from = (creditSafePage - 1) * creditPageSize
    return filteredCreditAthletes.slice(from, from + creditPageSize)
  }, [filteredCreditAthletes, creditSafePage, creditPageSize])

  const [adjustLimitAthlete, setAdjustLimitAthlete] = useState<any | null>(null)
  const [newLimitValue, setNewLimitValue] = useState<string>("50")
  const [manualPayAthlete, setManualPayAthlete] = useState<any | null>(null)
  const [manualPayCurrency, setManualPayCurrency] = useState<CantinaCurrency>("EUR")
  const [manualPayAmount, setManualPayAmount] = useState<string>("")
  const [manualPayMethod, setManualPayMethod] = useState<string>("Efectivo")
  const [manualPayNotes, setManualPayNotes] = useState<string>("")

  const openManualPayModal = (athlete: any) => {
    const summary = getAthleteCredit(athlete.id)
    const defaultCurr = summary.primaryCurrency
    setManualPayAthlete(athlete)
    setManualPayCurrency(defaultCurr)
    setManualPayAmount((summary.balances[defaultCurr] || 0).toString())
    setManualPayNotes("")
  }

  // TAB 4: VERIFICAR PAGOS
  const [verificationStatusFilter, setVerificationStatusFilter] = useState<"Pendiente" | "Completado" | "Rechazado" | "Todos">("Pendiente")
  const [viewingReceiptPayment, setViewingReceiptPayment] = useState<any | null>(null)
  const [rejectModalPayment, setRejectModalPayment] = useState<any | null>(null)
  const [rejectReason, setRejectReason] = useState("")

  // TAB 5: REPORTES
  const [reportCurrencyFilter, setReportCurrencyFilter] = useState<"ALL" | CantinaCurrency>("ALL")
  const [reportProductFilter, setReportProductFilter] = useState<string>("")

  const availableReportProducts = useMemo(() => {
    const map = new Map<string, { key: string; name: string; currency: CantinaCurrency }>()
    foodProducts.forEach(p => {
      const name = String(p?.name || "").trim()
      if (!name) return
      const curr = normalizeCurrency(p?.currency)
      const key = `${name}::${curr}`
      if (!map.has(key)) map.set(key, { key, name, currency: curr })
    })
    foodOrders.forEach(o => {
      resolveOrderItemsWithCurrency(o, productCurrencyMap).forEach(item => {
        const name = String(item?.product_name || "").trim()
        if (!name) return
        const key = `${name}::${item.currency}`
        if (!map.has(key)) map.set(key, { key, name, currency: item.currency })
      })
    })
    return Array.from(map.values())
      .filter(p => reportCurrencyFilter === "ALL" || p.currency === reportCurrencyFilter)
      .sort((a, b) => a.name.localeCompare(b.name) || a.currency.localeCompare(b.currency))
  }, [foodProducts, foodOrders, productCurrencyMap, reportCurrencyFilter])

  const selectedProductFilterLabel = useMemo(() => {
    if (!reportProductFilter) return ""
    const [name, curr] = reportProductFilter.split("::")
    return curr ? `${name} (${curr})` : name
  }, [reportProductFilter])

  const reportData = useMemo(() => {
    const salesByCurrency: Record<CantinaCurrency, number> = { EUR: 0, USD: 0, USDT: 0 }
    const orderCountByCurrency: Record<CantinaCurrency, number> = { EUR: 0, USD: 0, USDT: 0 }
    const collectedByCurrency: Record<CantinaCurrency, number> = { EUR: 0, USD: 0, USDT: 0 }
    const receivableByCurrency: Record<CantinaCurrency, number> = { EUR: 0, USD: 0, USDT: 0 }

    const filterParts = reportProductFilter ? reportProductFilter.split("::") : null
    const filterProductName = filterParts ? filterParts[0] : ""
    const filterProductCurrency = filterParts && filterParts[1] ? normalizeCurrency(filterParts[1]) : null

    const filteredOrderRows: Array<{
      id: string
      created_at: string
      athleteName: string
      cedula: string
      teamName: string
      itemsSummary: string
      currency: CantinaCurrency
      total: number
      notes?: string | null
    }> = []

    const productRankMap = new Map<string, { key: string; name: string; currency: CantinaCurrency; quantity: number; total: number }>()
    let matchedOrdersCount = 0

    foodOrders.forEach(o => {
      const items = resolveOrderItemsWithCurrency(o, productCurrencyMap)
      const athleteName = o.athletes?.name || "Atleta Desconocido"
      const cedula = o.athletes?.cedula || ""
      const teamName = o.athletes?.teams?.name || "Sin Equipo"

      if (items.length > 0) {
        const matchingItems = items.filter(item => {
          if (reportCurrencyFilter !== "ALL" && item.currency !== reportCurrencyFilter) return false
          if (filterProductName) {
            const itemName = String(item.product_name || "").trim()
            if (itemName !== filterProductName) return false
            if (filterProductCurrency && item.currency !== filterProductCurrency) return false
          }
          return true
        })

        if (matchingItems.length === 0) return
        matchedOrdersCount += 1

        const perOrderCurr = new Map<CantinaCurrency, { items: any[]; total: number }>()
        matchingItems.forEach(item => {
          const amt = item.subtotal !== undefined && item.subtotal !== null
            ? Number(item.subtotal)
            : Number(item.unit_price || 0) * Number(item.quantity ?? 1)
          const qty = Number(item.quantity ?? 1)
          const curGroup = perOrderCurr.get(item.currency) || { items: [], total: 0 }
          curGroup.items.push(item)
          curGroup.total += amt
          perOrderCurr.set(item.currency, curGroup)

          const pName = String(item.product_name || "Producto").trim()
          const rankKey = `${pName}::${item.currency}`
          const curRank = productRankMap.get(rankKey) || {
            key: rankKey,
            name: pName,
            currency: item.currency,
            quantity: 0,
            total: 0
          }
          curRank.quantity += qty
          curRank.total = Number((curRank.total + amt).toFixed(2))
          productRankMap.set(rankKey, curRank)
        })

        perOrderCurr.forEach((group, curr) => {
          const groupTotal = Number(group.total.toFixed(2))
          salesByCurrency[curr] = Number((salesByCurrency[curr] + groupTotal).toFixed(2))
          orderCountByCurrency[curr] += 1
          filteredOrderRows.push({
            id: o.id,
            created_at: o.created_at,
            athleteName,
            cedula,
            teamName,
            itemsSummary: group.items.map((it: any) => `${it.quantity}x ${it.product_name}`).join(", "),
            currency: curr,
            total: groupTotal,
            notes: o.notes
          })
        })
      } else {
        if (filterProductName) return
        const orderCurr = resolveOrderCurrency(o, productCurrencyMap)
        if (reportCurrencyFilter !== "ALL" && orderCurr !== reportCurrencyFilter) return
        const amt = Number(o.total || 0)
        matchedOrdersCount += 1
        salesByCurrency[orderCurr] = Number((salesByCurrency[orderCurr] + amt).toFixed(2))
        orderCountByCurrency[orderCurr] += 1
        filteredOrderRows.push({
          id: o.id,
          created_at: o.created_at,
          athleteName,
          cedula,
          teamName,
          itemsSummary: o.notes || "Venta directa",
          currency: orderCurr,
          total: Number(amt.toFixed(2)),
          notes: o.notes
        })
      }
    })

    const filteredPayments = foodPayments
      .filter(p => p.status === "Completado")
      .map(p => ({
        ...p,
        resolvedCurrency: resolvePaymentCurrency(p, getAthleteCredit(p.athlete_id).primaryCurrency)
      }))
      .filter(p => reportCurrencyFilter === "ALL" || p.resolvedCurrency === reportCurrencyFilter)

    const methodMap = new Map<string, { key: string; method: string; currency: CantinaCurrency; count: number; total: number }>()
    filteredPayments.forEach(p => {
      const m = p.method || "No Especificado"
      const curr: CantinaCurrency = p.resolvedCurrency
      const amt = Number(p.amount || 0)
      collectedByCurrency[curr] = Number((collectedByCurrency[curr] + amt).toFixed(2))

      const key = reportCurrencyFilter === "ALL" ? `${m}::${curr}` : m
      const cur = methodMap.get(key) || { key, method: m, currency: curr, count: 0, total: 0 }
      cur.count += 1
      cur.total = Number((cur.total + amt).toFixed(2))
      methodMap.set(key, cur)
    })

    let athletesWithFilteredDebt = 0
    athletes.forEach(a => {
      const summary = getAthleteCredit(a.id)
      let hasMatchedDebt = false
      CANTINA_CURRENCIES.forEach(c => {
        if (reportCurrencyFilter !== "ALL" && c !== reportCurrencyFilter) return
        if (summary.balances[c] > 0) {
          receivableByCurrency[c] = Number((receivableByCurrency[c] + summary.balances[c]).toFixed(2))
          hasMatchedDebt = true
        }
      })
      if (hasMatchedDebt) athletesWithFilteredDebt += 1
    })

    const salesActiveCurrencies = CANTINA_CURRENCIES.filter(c => salesByCurrency[c] > 0)
    const collectedActiveCurrencies = CANTINA_CURRENCIES.filter(c => collectedByCurrency[c] > 0)
    const receivableActiveCurrencies = CANTINA_CURRENCIES.filter(c => receivableByCurrency[c] > 0)

    const ticketPromedioByCurrency: Record<CantinaCurrency, number> = {
      EUR: orderCountByCurrency.EUR > 0 ? Number((salesByCurrency.EUR / orderCountByCurrency.EUR).toFixed(2)) : 0,
      USD: orderCountByCurrency.USD > 0 ? Number((salesByCurrency.USD / orderCountByCurrency.USD).toFixed(2)) : 0,
      USDT: orderCountByCurrency.USDT > 0 ? Number((salesByCurrency.USDT / orderCountByCurrency.USDT).toFixed(2)) : 0,
    }

    const sumBs = (map: Record<CantinaCurrency, number>) =>
      Number(
        CANTINA_CURRENCIES.reduce((sum, c) => sum + map[c] * getRateForCurrency(rates, c), 0).toFixed(2)
      )

    const singleCurr = reportCurrencyFilter === "ALL" ? null : reportCurrencyFilter

    return {
      salesByCurrency,
      salesActiveCurrencies,
      salesTotalBs: sumBs(salesByCurrency),
      collectedByCurrency,
      collectedActiveCurrencies,
      collectedTotalBs: sumBs(collectedByCurrency),
      receivableByCurrency,
      receivableActiveCurrencies,
      receivableTotalBs: sumBs(receivableByCurrency),
      athletesWithFilteredDebt,
      orderCountByCurrency,
      ticketPromedioByCurrency,
      matchedOrdersCount,
      filteredOrderRows,
      filteredPayments,
      methods: Array.from(methodMap.values()).sort((a, b) => a.currency.localeCompare(b.currency) || b.total - a.total),
      topProducts: Array.from(productRankMap.values()).sort((a, b) => b.total - a.total),
      totalVentasSingleOrNominal: singleCurr
        ? salesByCurrency[singleCurr]
        : Number(CANTINA_CURRENCIES.reduce((s, c) => s + salesByCurrency[c], 0).toFixed(2)),
      totalCobradoSingleOrNominal: singleCurr
        ? collectedByCurrency[singleCurr]
        : Number(CANTINA_CURRENCIES.reduce((s, c) => s + collectedByCurrency[c], 0).toFixed(2)),
      totalDeudaSingleOrNominal: singleCurr
        ? receivableByCurrency[singleCurr]
        : Number(CANTINA_CURRENCIES.reduce((s, c) => s + receivableByCurrency[c], 0).toFixed(2)),
    }
  }, [foodOrders, foodPayments, athletes, creditSummaries, creditAccountLimitMap, productCurrencyMap, reportCurrencyFilter, reportProductFilter, rates])

  const handleExportExcel = async () => {
    const filtersParts: string[] = [
      `Moneda: ${reportCurrencyFilter === "ALL" ? "Todas" : reportCurrencyFilter}`,
      `Producto: ${selectedProductFilterLabel || "Todos"}`
    ]
    const exportData = {
      dateRangeStr,
      filtersSummary: filtersParts.join(" | "),
      totalVentas: reportData.totalVentasSingleOrNominal,
      totalCobrado: reportData.totalCobradoSingleOrNominal,
      totalDeuda: reportData.totalDeudaSingleOrNominal,
      orders: reportData.filteredOrderRows.map(o => ({
        id: o.id,
        date: new Date(o.created_at).toLocaleString("es-VE"),
        athleteName: o.athleteName,
        cedula: o.cedula,
        teamName: o.teamName,
        itemsSummary: o.itemsSummary,
        currency: o.currency,
        total: o.total,
        notes: o.notes
      })),
      payments: reportData.filteredPayments.map(p => ({
        id: p.id,
        date: new Date(p.created_at).toLocaleString("es-VE"),
        athleteName: p.athletes?.name || "Atleta Desconocido",
        cedula: p.athletes?.cedula || "",
        method: p.method,
        currency: p.resolvedCurrency,
        amount: Number(p.amount || 0),
        transferredAmount: p.transferred_amount ? Number(p.transferred_amount) : null,
        exchangeRate: p.exchange_rate ? Number(p.exchange_rate) : null,
        reference: p.reference_number,
        status: p.status
      }))
    }
    const { exportCantinaLedgerToExcel } = await import("@/lib/exportExcel")
    await exportCantinaLedgerToExcel(exportData)
  }

  return (
    <div className="space-y-6">

      {/* Header Principal de Cantina */}
      <div className="bg-gradient-to-r from-kasa-vinotinto via-red-900 to-kasa-vinotinto text-white p-5 sm:p-7 rounded-3xl shadow-xl border border-red-950/40 relative overflow-hidden">
        <div className="absolute right-0 top-0 translate-x-10 -translate-y-10 w-64 h-64 bg-yellow-500/10 rounded-full blur-3xl pointer-events-none"></div>
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 relative z-10">
          <div>
            <div className="flex items-center gap-2.5 mb-1.5">
              <div className="p-2 bg-white/10 rounded-xl">
                <CreditCard className="w-6 h-6 text-kasa-dorado" />
              </div>
              <h1 className="text-3xl sm:text-4xl font-display uppercase tracking-wide">Créditos KsaSports</h1>
            </div>
            <p className="text-white/80 text-xs sm:text-sm font-medium">
              Punto de Venta, asignación de crédito a atletas, cobranzas y reportes 100% independientes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3 bg-black/30 backdrop-blur-md px-3.5 py-2.5 rounded-2xl border border-white/10">
            <div className="text-right px-2 border-r border-white/15">
              <p className="text-[9px] text-gray-300 uppercase font-black tracking-widest">EUR BCV</p>
              <p className="text-base sm:text-lg font-display tracking-wider text-amber-300">
                Bs. {Number(getRateForCurrency(rates, "EUR")).toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </div>
            <div className="text-right px-2 border-r border-white/15">
              <p className="text-[9px] text-gray-300 uppercase font-black tracking-widest">USD BCV</p>
              <p className="text-base sm:text-lg font-display tracking-wider text-emerald-300">
                Bs. {Number(getRateForCurrency(rates, "USD")).toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </div>
            <div className="text-right px-2">
              <p className="text-[9px] text-gray-300 uppercase font-black tracking-widest">USDT</p>
              <p className="text-base sm:text-lg font-display tracking-wider text-cyan-300">
                Bs. {Number(getRateForCurrency(rates, "USDT")).toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </div>
          </div>
        </div>

        {/* Pestañas de Navegación Responsiva */}
        <div className="mt-6 flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar snap-x border-t border-white/10 pt-4">
          <button
            onClick={() => setActiveTab("pos")}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-2xl font-bold text-xs sm:text-sm whitespace-nowrap transition-all duration-200 ease-out snap-start ${
              activeTab === "pos"
                ? "bg-kasa-dorado text-kasa-vinotinto shadow-lg scale-105"
                : "bg-white/10 text-white/90 hover:bg-white/20"
            }`}
          >
            <ShoppingCart className="w-4 h-4" />
            Punto de Venta
          </button>

          <button
            onClick={() => setActiveTab("catalog")}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-2xl font-bold text-xs sm:text-sm whitespace-nowrap transition-all duration-200 ease-out snap-start ${
              activeTab === "catalog"
                ? "bg-kasa-dorado text-kasa-vinotinto shadow-lg scale-105"
                : "bg-white/10 text-white/90 hover:bg-white/20"
            }`}
          >
            <ShoppingBag className="w-4 h-4" />
            Catálogo ({foodProducts.length})
          </button>

          <button
            onClick={() => setActiveTab("credit")}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-2xl font-bold text-xs sm:text-sm whitespace-nowrap transition-all duration-200 ease-out snap-start ${
              activeTab === "credit"
                ? "bg-kasa-dorado text-kasa-vinotinto shadow-lg scale-105"
                : "bg-white/10 text-white/90 hover:bg-white/20"
            }`}
          >
            <CreditCard className="w-4 h-4" />
            Cuentas por Cobrar
            {athletesWithDebtCount > 0 && (
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                activeTab === "credit" ? "bg-kasa-vinotinto text-white" : "bg-red-500 text-white"
              }`}>
                {athletesWithDebtCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab("verification")}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-2xl font-bold text-xs sm:text-sm whitespace-nowrap transition-all duration-200 ease-out snap-start ${
              activeTab === "verification"
                ? "bg-kasa-dorado text-kasa-vinotinto shadow-lg scale-105"
                : "bg-white/10 text-white/90 hover:bg-white/20"
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            Verificar Pagos
            {pendingPaymentsCount > 0 && (
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black animate-pulse ${
                activeTab === "verification" ? "bg-kasa-vinotinto text-white" : "bg-amber-400 text-black"
              }`}>
                {pendingPaymentsCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab("reports")}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-2xl font-bold text-xs sm:text-sm whitespace-nowrap transition-all duration-200 ease-out snap-start ${
              activeTab === "reports"
                ? "bg-kasa-dorado text-kasa-vinotinto shadow-lg scale-105"
                : "bg-white/10 text-white/90 hover:bg-white/20"
            }`}
          >
            <FileText className="w-4 h-4" />
            Reporte Financiero
          </button>
        </div>
      </div>

      {/* TAB 1: POS */}
      {activeTab === "pos" && (
        <div key="pos" className="animate-tab-enter grid grid-cols-1 lg:grid-cols-12 gap-6 items-start pb-20 lg:pb-0">
          <div className="lg:col-span-8 space-y-6">
            {/* SELECCIÓN DE ATLETA */}
            <div className="bg-white rounded-3xl p-4 sm:p-6 shadow-sm border border-gray-100">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Users className="w-5 h-5 text-kasa-vinotinto" />
                  <h2 className="font-black text-gray-900 text-base sm:text-lg">1. Seleccionar Atleta a Cobrar</h2>
                </div>
                {selectedAthlete && (
                  <button
                    onClick={() => setSelectedAthleteId(null)}
                    className="text-xs text-kasa-vinotinto font-bold hover:underline"
                  >
                    Cambiar
                  </button>
                )}
              </div>

              {selectedAthlete ? (
                <div className="bg-gradient-to-br from-amber-50 to-orange-50/40 p-4 rounded-2xl border border-amber-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <div className="w-12 h-12 rounded-full bg-kasa-vinotinto text-kasa-dorado flex items-center justify-center font-black text-base shadow-sm shrink-0">
                      {selectedAthlete.avatar_url ? (
                        <img src={selectedAthlete.avatar_url} alt="" className="w-full h-full object-cover rounded-full" />
                      ) : (
                        selectedAthlete.name.substring(0, 2).toUpperCase()
                      )}
                    </div>
                    <div>
                      <h3 className="font-black text-gray-900 text-base leading-snug">{selectedAthlete.name}</h3>
                      <p className="text-xs text-gray-500 font-medium">
                        C.I: {formatCedula(selectedAthlete.cedula)} • {selectedAthlete.teams?.name || "Sin equipo"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 bg-white/80 backdrop-blur-xs p-2.5 rounded-xl border border-amber-200">
                    <div>
                      <span className="text-[10px] text-gray-400 font-bold uppercase block">Deuda Actual</span>
                      {selectedAthleteCredit.hasDebt ? (
                        <div className="space-y-0.5">
                          {selectedAthleteCredit.activeCurrencies.map(curr => (
                            <span key={curr} className="text-sm font-black text-red-600 block leading-tight">
                              {formatMoneyWithCode(selectedAthleteCredit.balances[curr], curr)}
                            </span>
                          ))}
                          {computeSummaryBs(selectedAthleteCredit, rates) > 0 && (
                            <span className="text-[10px] text-gray-400 block">
                              ≈ Bs. {computeSummaryBs(selectedAthleteCredit, rates).toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-sm font-black text-emerald-600">Al día</span>
                      )}
                    </div>
                    <div className="w-px h-7 bg-gray-200"></div>
                    <div>
                      <span className="text-[10px] text-gray-400 font-bold uppercase block">Límite Crédito</span>
                      <span className="text-sm font-black text-gray-800">
                        {formatMoneyWithCode(selectedAthleteCredit.creditLimit, selectedAthleteCredit.primaryCurrency)}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <select
                      value={sportCatFilter}
                      onChange={(e) => setSportCatFilter(e.target.value)}
                      className="w-full text-xs font-semibold px-3.5 py-2.5 rounded-xl bg-gray-50 border border-gray-200 focus:ring-2 focus:ring-kasa-dorado text-gray-700"
                    >
                      <option value="">Todas las Categorías</option>
                      {sportCategories.map((c: any) => (
                        <option key={c.id || c.name} value={c.name}>{c.name}</option>
                      ))}
                    </select>

                    <select
                      value={teamFilter}
                      onChange={(e) => setTeamFilter(e.target.value)}
                      className="w-full text-xs font-semibold px-3.5 py-2.5 rounded-xl bg-gray-50 border border-gray-200 focus:ring-2 focus:ring-kasa-dorado text-gray-700"
                    >
                      <option value="">Todos los Equipos</option>
                      {teams.map((t: any) => (
                        <option key={t.id} value={t.id}>{t.name} ({t.category || "General"})</option>
                      ))}
                    </select>
                  </div>

                  <div className="relative">
                    <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Escribe el nombre o cédula del atleta..."
                      value={athleteSearch}
                      onChange={(e) => setAthleteSearch(e.target.value)}
                      className="w-full text-xs sm:text-sm pl-10 pr-4 py-2.5 rounded-xl bg-gray-50 border border-gray-200 focus:ring-2 focus:ring-kasa-dorado text-gray-900"
                    />
                    {athleteSearch && (
                      <button onClick={() => setAthleteSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div className="max-h-56 overflow-y-auto divide-y divide-gray-100 border border-gray-100 rounded-2xl bg-gray-50/50">
                    {filteredAthletes.length === 0 ? (
                      <div className="p-6 text-center text-xs text-gray-400">
                        <Users className="w-8 h-8 text-gray-300 mx-auto mb-1.5" />
                        <p className="font-semibold text-gray-600">No se encontraron atletas</p>
                        <p className="text-[11px] text-gray-400 mt-0.5">Intenta con otro nombre, cédula o equipo.</p>
                      </div>
                    ) : (
                      filteredAthletes.slice(0, 30).map(athlete => {
                        const summary = getAthleteCredit(athlete.id)
                        const team = athlete.teams ? (Array.isArray(athlete.teams) ? athlete.teams[0] : athlete.teams) : null
                        return (
                          <button
                            key={athlete.id}
                            onClick={() => {
                              setSelectedAthleteId(athlete.id)
                              setAthleteSearch("")
                            }}
                            className="w-full p-2.5 px-3.5 flex items-center justify-between hover:bg-amber-50/80 transition-colors text-left group"
                          >
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-full bg-gray-200 text-gray-700 flex items-center justify-center text-xs font-bold shrink-0">
                                {athlete.name.substring(0, 2).toUpperCase()}
                              </div>
                              <div>
                                <p className="text-xs font-black text-gray-900 group-hover:text-kasa-vinotinto">
                                  {athlete.name}
                                </p>
                                <p className="text-[10px] text-gray-400">
                                  C.I: {formatCedula(athlete.cedula)} {team ? `• ${team.name}` : ""}
                                </p>
                              </div>
                            </div>
                            <div className="text-right">
                              {summary.hasDebt ? (
                                <div className="space-y-0.5">
                                  {summary.activeCurrencies.map(curr => (
                                    <span key={curr} className="text-xs font-bold text-red-500 block leading-tight">
                                      Debe {formatMoneyWithCode(summary.balances[curr], curr)}
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <span className="text-xs font-bold text-emerald-600">Solvente</span>
                              )}
                              <span className="block text-[9px] text-gray-400">
                                Límite: {formatMoneyWithCode(summary.creditLimit, summary.primaryCurrency)}
                              </span>
                            </div>
                          </button>
                        )
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* SELECCIÓN DE PRODUCTOS */}
            <div className="bg-white rounded-3xl p-4 sm:p-6 shadow-sm border border-gray-100">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-2">
                  <ShoppingBag className="w-5 h-5 text-kasa-vinotinto" />
                  <h2 className="font-black text-gray-900 text-base sm:text-lg">2. Seleccionar Productos</h2>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                  <button
                    onClick={() => setFoodCatFilter("")}
                    className={`px-3 py-1 rounded-xl text-xs font-bold whitespace-nowrap transition-all duration-200 ease-out ${
                      foodCatFilter === "" ? "bg-kasa-vinotinto text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                    }`}
                  >
                    Todos
                  </button>
                  {foodCategories.map(cat => (
                    <button
                      key={cat.id}
                      onClick={() => setFoodCatFilter(cat.id)}
                      className={`px-3 py-1 rounded-xl text-xs font-bold whitespace-nowrap transition-all duration-200 ease-out ${
                        foodCatFilter === cat.id ? "bg-kasa-vinotinto text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                      }`}
                    >
                      {cat.name}
                    </button>
                  ))}
                </div>
              </div>

              {filteredFoodProducts.length === 0 ? (
                <div className="text-center py-10 text-gray-400 text-xs">
                  <ShoppingCart className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                  <p className="font-semibold text-gray-600 text-sm">Sin productos en esta categoría</p>
                  <p className="text-xs text-gray-400 mt-1">Puedes agregarlos en la pestaña <b>Catálogo</b>.</p>
                </div>
              ) : (
                <div key={foodCatFilter} className="animate-tab-enter grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {filteredFoodProducts.map(product => {
                    const cartItem = cart[product.id]
                    const qty = cartItem ? cartItem.quantity : 0
                    const isAvailable = product.is_available !== false

                    return (
                      <div
                        key={product.id}
                        className={`rounded-2xl p-3.5 border transition-all flex flex-col justify-between ${
                          !isAvailable
                            ? "bg-gray-50 border-gray-200 opacity-60"
                            : qty > 0
                            ? "bg-amber-50/60 border-kasa-dorado shadow-sm ring-1 ring-kasa-dorado"
                            : "bg-white border-gray-100 hover:border-gray-200 hover:shadow-xs"
                        }`}
                      >
                        <div>
                          <h4 className="font-bold text-gray-900 text-xs sm:text-sm leading-tight line-clamp-2">
                            {product.name}
                          </h4>
                          {product.description && (
                            <p className="text-[10px] text-gray-400 line-clamp-1 mt-0.5">{product.description}</p>
                          )}
                          <div className="mt-2">
                            <div className="flex items-baseline gap-1">
                              <p className="text-base sm:text-lg font-black text-kasa-vinotinto">
                                {formatCantinaMoney(Number(product.price), product.currency)}
                              </p>
                              <span className="text-[10px] text-gray-400 font-bold uppercase">{normalizeCurrency(product.currency)}</span>
                            </div>
                            <p className="text-[10px] text-gray-500 font-medium">
                              ≈ Bs. {(Number(product.price) * getEffectiveRate(product.currency)).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </p>
                          </div>
                        </div>

                        <div className="mt-3">
                          {!isAvailable ? (
                            <span className="block text-center text-[10px] font-bold text-gray-400 py-2">
                              Agotado
                            </span>
                          ) : qty === 0 ? (
                            <button
                              onClick={() => addToCart(product)}
                              className="w-full min-h-[44px] flex items-center justify-center gap-1.5 bg-gray-100 hover:bg-kasa-dorado hover:text-kasa-vinotinto text-gray-800 font-bold text-xs rounded-xl transition-all active:scale-95 cursor-pointer"
                            >
                              <Plus className="w-4 h-4" />
                              Agregar
                            </button>
                          ) : (
                            <div className="flex items-center justify-between bg-white rounded-xl border border-gray-200 shadow-xs p-0.5">
                              <button
                                onClick={() => removeFromCart(product.id)}
                                className="w-10 h-10 min-h-[40px] flex items-center justify-center text-gray-700 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer active:scale-90"
                              >
                                <Minus className="w-4 h-4" />
                              </button>
                              <span className="font-black text-sm text-gray-900 px-2">{qty}</span>
                              <button
                                onClick={() => addToCart(product)}
                                className="w-10 h-10 min-h-[40px] flex items-center justify-center text-kasa-vinotinto hover:bg-amber-100 rounded-lg transition-colors cursor-pointer active:scale-90"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>

          {/* LADO DERECHO: Ticket / Comanda (Desktop) */}
          <div className="hidden lg:block lg:col-span-4 sticky top-6">
            <div className="bg-white rounded-3xl p-6 shadow-sm border border-gray-100 space-y-5">
              <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                <div className="flex items-center gap-2">
                  <ShoppingCart className="w-5 h-5 text-kasa-dorado-dark" />
                  <h3 className="font-black text-gray-900 text-lg">Comanda Actual</h3>
                </div>
                {cartItemsArray.length > 0 && (
                  <button onClick={clearCart} className="text-xs text-gray-400 hover:text-red-500 transition-colors">
                    Vaciar
                  </button>
                )}
              </div>

              <div>
                <span className="text-[10px] text-gray-400 font-bold uppercase block mb-1">Cargar a la cuenta de:</span>
                {selectedAthlete ? (
                  <div className="bg-gray-50 p-3 rounded-2xl border border-gray-100">
                    <p className="font-bold text-gray-900 text-sm">{selectedAthlete.name}</p>
                    <p className="text-xs text-gray-500">C.I: {formatCedula(selectedAthlete.cedula)}</p>
                  </div>
                ) : (
                  <div className="bg-amber-50/60 p-3 rounded-2xl border border-amber-200/80 text-xs text-amber-800 font-semibold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    Selecciona un atleta en el paso 1.
                  </div>
                )}
              </div>

              <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                {cartItemsArray.length === 0 ? (
                  <div className="text-center py-8 text-xs text-gray-400">
                    <ShoppingCart className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                    <p className="font-semibold text-gray-600">Comanda vacía</p>
                    <p className="text-[11px] text-gray-400 mt-0.5">Selecciona productos del menú para añadirlos.</p>
                  </div>
                ) : (
                  cartItemsArray.map(item => (
                    <div key={item.product.id} className="flex items-center justify-between text-xs py-1.5 border-b border-gray-50">
                      <div className="flex-1 pr-2">
                        <p className="font-bold text-gray-800 line-clamp-1">{item.product.name}</p>
                        <p className="text-[10px] text-gray-400">
                          {item.quantity} x {formatCantinaMoney(Number(item.product.price), item.product.currency)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-black text-gray-900">
                          {formatCantinaMoney(Number(item.product.price) * item.quantity, item.product.currency)}
                        </span>
                        <button
                          onClick={() => clearCartItem(item.product.id)}
                          className="text-gray-300 hover:text-red-500"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {selectedAthlete && (
                <div className={`p-3 rounded-2xl text-xs border ${
                  isCreditExceeded
                    ? "bg-red-50 border-red-200 text-red-800"
                    : "bg-emerald-50 border-emerald-200 text-emerald-800"
                }`}>
                  <div className="flex justify-between items-start font-bold gap-2">
                    <span>Deuda resultante:</span>
                    <div className="text-right">
                      {projectedActiveCurrencies.length === 0 ? (
                        <span>{formatMoneyWithCode(0, selectedAthleteCredit.primaryCurrency)}</span>
                      ) : (
                        projectedActiveCurrencies.map(curr => (
                          <span key={curr} className="block leading-tight">
                            {formatMoneyWithCode(projectedDebtByCurrency[curr], curr)}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                  <div className="flex justify-between text-[11px] opacity-80 mt-0.5">
                    <span>Límite asignado:</span>
                    <span>{formatMoneyWithCode(selectedAthleteCredit.creditLimit, selectedAthleteCredit.primaryCurrency)}</span>
                  </div>
                  {isCreditExceeded && (
                    <p className="text-[10px] font-bold text-red-600 mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3" />
                      Esta venta supera el límite de crédito asignado.
                    </p>
                  )}
                </div>
              )}

              <div>
                <label className="text-[10px] text-gray-400 font-bold uppercase block mb-1">Notas del despacho (Opcional)</label>
                <input
                  type="text"
                  placeholder="Ej: Consumo juego sábado vs Águilas"
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                  className="w-full text-xs px-3 py-2 rounded-xl bg-gray-50 border border-gray-200"
                />
              </div>

              <div className="border-t border-gray-100 pt-4 space-y-3">
                <div className="flex justify-between items-baseline gap-2">
                  <div>
                    <span className="font-bold text-gray-500 text-sm block">Total a Asignar:</span>
                    <span className="text-xs text-gray-400 font-medium">
                      ≈ Bs. {cartTotalBs.toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="text-right">
                    {cartActiveCurrencies.length === 0 ? (
                      <span className="text-3xl font-display tracking-wide text-kasa-vinotinto">0.00</span>
                    ) : (
                      cartActiveCurrencies.map(curr => (
                        <span key={curr} className="block text-2xl sm:text-3xl font-display tracking-wide text-kasa-vinotinto leading-tight">
                          {formatMoneyWithCode(cartTotalsByCurrency[curr], curr)}
                        </span>
                      ))
                    )}
                  </div>
                </div>

                <button
                  disabled={isSubmittingOrder || !selectedAthleteId || cartItemsArray.length === 0}
                  onClick={handleConfirmOrder}
                  className="w-full py-3.5 px-4 bg-gradient-to-r from-kasa-vinotinto to-red-950 hover:from-red-900 hover:to-black text-white font-black text-sm rounded-2xl transition-all shadow-lg disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isSubmittingOrder ? (
                    <Clock className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-kasa-dorado" />
                  )}
                  Confirmar Venta y Asignar Deuda
                </button>
              </div>
            </div>
          </div>

          {/* BARRA FIJA INFERIOR PARA MÓVILES */}
          <div className="lg:hidden fixed bottom-0 inset-x-0 bg-slate-900 text-white p-3 px-4 shadow-2xl border-t border-slate-800 z-40 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-kasa-dorado text-kasa-vinotinto flex items-center justify-center font-black relative">
                <ShoppingCart className="w-5 h-5" />
                {cartTotalItemsCount > 0 && (
                  <span className="absolute -top-1 -right-1 bg-red-600 text-white text-[10px] w-5 h-5 rounded-full flex items-center justify-center font-bold">
                    {cartTotalItemsCount}
                  </span>
                )}
              </div>
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold block">Total Comanda</span>
                {cartActiveCurrencies.length === 0 ? (
                  <span className="text-xl font-display tracking-wide text-white">0.00</span>
                ) : (
                  <span className="text-base sm:text-xl font-display tracking-wide text-white">
                    {cartActiveCurrencies.map(c => formatMoneyWithCode(cartTotalsByCurrency[c], c)).join(" + ")}
                  </span>
                )}
              </div>
            </div>

            <button
              onClick={() => setIsMobileCartOpen(true)}
              className="bg-gradient-to-r from-kasa-dorado to-yellow-500 text-kasa-vinotinto font-black text-xs px-5 py-2.5 rounded-xl shadow-md active:scale-95 transition-transform"
            >
              Revisar y Cobrar ➜
            </button>
          </div>

          {/* BOTTOM SHEET MODAL PARA MÓVILES */}
          {isMobileCartOpen && (
            <div className="lg:hidden fixed inset-0 z-50 bg-black/70 flex flex-col justify-end">
              <div className="bg-white rounded-t-3xl p-5 max-h-[85vh] overflow-y-auto space-y-4 shadow-2xl">
                <div className="flex justify-between items-center border-b pb-3">
                  <h3 className="font-black text-gray-900 text-lg flex items-center gap-2">
                    <ShoppingCart className="w-5 h-5 text-kasa-dorado-dark" />
                    Resumen de Venta
                  </h3>
                  <button onClick={() => setIsMobileCartOpen(false)} className="p-1 text-gray-400 hover:text-gray-600">
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="bg-amber-50 p-3 rounded-2xl border border-amber-200">
                  <span className="text-[10px] text-gray-400 font-bold uppercase block">Cobrar a:</span>
                  {selectedAthlete ? (
                    <p className="font-black text-gray-900 text-sm">{selectedAthlete.name} (C.I: {formatCedula(selectedAthlete.cedula)})</p>
                  ) : (
                    <p className="text-xs text-red-600 font-bold">¡No has seleccionado ningún atleta!</p>
                  )}
                </div>

                <div className="divide-y divide-gray-100 max-h-48 overflow-y-auto">
                  {cartItemsArray.map(item => (
                    <div key={item.product.id} className="py-2 flex justify-between items-center text-xs">
                      <div>
                        <p className="font-bold text-gray-800">{item.product.name}</p>
                        <p className="text-[10px] text-gray-400">
                          {item.quantity} x {formatCantinaMoney(Number(item.product.price), item.product.currency)}
                        </p>
                      </div>
                      <span className="font-black text-gray-900">
                        {formatCantinaMoney(Number(item.product.price) * item.quantity, item.product.currency)}
                      </span>
                    </div>
                  ))}
                </div>

                <input
                  type="text"
                  placeholder="Notas de despacho (opcional)..."
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                  className="w-full text-xs px-3.5 py-2.5 rounded-xl bg-gray-50 border border-gray-200"
                />

                <div className="flex justify-between items-center pt-2 gap-2">
                  <div>
                    <span className="text-sm font-bold text-gray-500 block">Total a Asignar:</span>
                    <span className="text-xs text-gray-400 font-medium">
                      ≈ Bs. {cartTotalBs.toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="text-right">
                    {cartActiveCurrencies.length === 0 ? (
                      <span className="text-3xl font-display tracking-wide text-kasa-vinotinto">0.00</span>
                    ) : (
                      cartActiveCurrencies.map(curr => (
                        <span key={curr} className="block text-2xl font-display tracking-wide text-kasa-vinotinto leading-tight">
                          {formatMoneyWithCode(cartTotalsByCurrency[curr], curr)}
                        </span>
                      ))
                    )}
                  </div>
                </div>

                <button
                  disabled={isSubmittingOrder || !selectedAthleteId || cartItemsArray.length === 0}
                  onClick={handleConfirmOrder}
                  className="w-full min-h-[48px] bg-kasa-vinotinto text-white font-black text-sm rounded-2xl transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isSubmittingOrder ? <Clock className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  Confirmar y Asignar Deuda
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CATÁLOGO */}
      {activeTab === "catalog" && (
        <div key="catalog" className="animate-tab-enter bg-white rounded-3xl p-4 sm:p-6 shadow-sm border border-gray-100 space-y-5">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div>
              <h2 className="text-xl font-black text-gray-900">Catálogo de Productos y Consumo</h2>
              <p className="text-xs text-gray-500">Administra los productos disponibles para créditos con precios en EUR, USD o USDT.</p>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                onClick={() => setIsCategoryModalOpen(true)}
                className="flex-1 sm:flex-none text-xs font-bold px-3.5 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 transition-colors flex items-center justify-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Nueva Categoría
              </button>
              <button
                onClick={() => {
                  setEditingProduct(null)
                  setProductModalCurrency("EUR")
                  setProductModalPrice("")
                  setIsProductModalOpen(true)
                }}
                className="flex-1 sm:flex-none text-xs font-bold px-4 py-2 rounded-xl bg-kasa-vinotinto hover:bg-red-900 text-white transition-colors flex items-center justify-center gap-1.5 shadow-sm"
              >
                <Plus className="w-3.5 h-3.5 text-kasa-dorado" />
                Nuevo Producto
              </button>
            </div>
          </div>

          {/* VISTA MÓVIL (Tarjetas de Producto Táctiles) */}
          <div className="md:hidden space-y-3">
            {foodProducts.length === 0 ? (
              <div className="bg-white rounded-2xl p-8 text-center border border-gray-100 shadow-xs">
                <ShoppingBag className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                <p className="font-semibold text-gray-600 text-sm">Catálogo vacío</p>
                <p className="text-xs text-gray-400 mt-1">No hay productos registrados en el catálogo de créditos.</p>
              </div>
            ) : (
              foodProducts.map(p => {
                const isAvail = p.is_available !== false
                const pCurr = p.currency || 'EUR'
                const pRate = getEffectiveRate(pCurr)
                const bsAmount = Number(p.price) * pRate

                return (
                  <div key={p.id} className="bg-white rounded-2xl p-4 border border-gray-100 shadow-xs space-y-3">
                    <div className="flex justify-between items-start gap-2">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-black text-gray-900 text-sm">{p.name}</h4>
                          <span className="px-2 py-0.5 rounded-md bg-gray-100 text-gray-700 text-[10px] font-bold">
                            {p.food_categories?.name || "General"}
                          </span>
                        </div>
                        {p.description && (
                          <p className="text-xs text-gray-400 mt-0.5">{p.description}</p>
                        )}
                      </div>
                      <button
                        onClick={async () => {
                          await toggleFoodProduct(p.id, isAvail)
                          showToast(`Disponibilidad de "${p.name}" actualizada.`)
                        }}
                        className={`min-h-[40px] px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer transition-colors shrink-0 flex items-center gap-1 active:scale-95 ${
                          isAvail ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200" : "bg-red-100 text-red-800 hover:bg-red-200"
                        }`}
                      >
                        {isAvail ? "✓ Activo" : "✕ Pausa"}
                      </button>
                    </div>

                    <div className="bg-gray-50/80 p-3 rounded-xl flex items-center justify-between border border-gray-100">
                      <div>
                        <span className="text-[10px] text-gray-400 uppercase font-bold block">Precio</span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-black text-kasa-vinotinto text-base">
                            {formatCantinaMoney(Number(p.price), pCurr)}
                          </span>
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-white border border-gray-200 text-gray-700">
                            {pCurr}
                          </span>
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] text-gray-400 uppercase font-bold block">Equivalente Bs.</span>
                        <span className="font-black text-emerald-700 text-xs font-mono">
                          Bs. {bsAmount.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                        <span className="block text-[9px] text-gray-400">@ Bs. {pRate.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1 border-t border-gray-50">
                      <button
                        onClick={() => {
                          setEditingProduct(p)
                          setProductModalCurrency(p.currency || "EUR")
                          setProductModalPrice(p.price ? String(p.price) : "")
                          setIsProductModalOpen(true)
                        }}
                        className="flex-1 min-h-[44px] px-4 py-2.5 bg-gray-50 hover:bg-gray-100 text-gray-800 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition-all active:scale-95 border border-gray-200/60"
                      >
                        <Edit className="w-3.5 h-3.5 text-gray-500" />
                        <span>Editar</span>
                      </button>
                      <button
                        onClick={async () => {
                          if (confirm(`¿Seguro que deseas eliminar "${p.name}"?`)) {
                            await deleteFoodProduct(p.id)
                            showToast("Producto eliminado.")
                          }
                        }}
                        className="min-h-[44px] min-w-[44px] px-3.5 py-2.5 bg-red-50 hover:bg-red-100 text-red-600 font-bold text-xs rounded-xl flex items-center justify-center transition-all active:scale-95 border border-red-200/60"
                        aria-label="Eliminar producto"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )
              })
            )}
          </div>

          {/* VISTA DESKTOP (Tabla con alta densidad) */}
          <div className="hidden md:block overflow-x-auto rounded-2xl border border-gray-100">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 text-gray-500 font-bold uppercase tracking-wider text-[10px] border-b border-gray-100">
                <tr>
                  <th className="p-3.5 px-4">Producto</th>
                  <th className="p-3.5">Categoría</th>
                  <th className="p-3.5">Precio & Moneda</th>
                  <th className="p-3.5">Tasa & Monto Bs.</th>
                  <th className="p-3.5">Disponibilidad</th>
                  <th className="p-3.5 text-right px-4">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {foodProducts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center">
                      <ShoppingBag className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                      <p className="font-semibold text-gray-600 text-sm">Catálogo vacío</p>
                      <p className="text-xs text-gray-400 mt-1">No hay productos registrados en el catálogo de créditos.</p>
                    </td>
                  </tr>
                ) : (
                  foodProducts.map(p => {
                    const isAvail = p.is_available !== false
                    const pCurr = p.currency || 'EUR'
                    const pRate = getEffectiveRate(pCurr)
                    return (
                      <tr key={p.id} className="hover:bg-gray-50/60 transition-colors">
                        <td className="p-3.5 px-4">
                          <p className="font-bold text-gray-900">{p.name}</p>
                          {p.description && <p className="text-[10px] text-gray-400">{p.description}</p>}
                        </td>
                        <td className="p-3.5">
                          <span className="px-2 py-0.5 rounded-md bg-gray-100 text-gray-700 text-[10px] font-bold">
                            {p.food_categories?.name || "General"}
                          </span>
                        </td>
                        <td className="p-3.5">
                          <div className="flex items-center gap-1.5">
                            <span className="font-black text-kasa-vinotinto text-sm">
                              {formatCantinaMoney(Number(p.price), pCurr)}
                            </span>
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider bg-slate-100 text-slate-700 border border-slate-200">
                              {pCurr}
                            </span>
                          </div>
                        </td>
                        <td className="p-3.5">
                          <div className="font-black text-emerald-700 text-xs font-mono">
                            Bs. {(Number(p.price) * pRate).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </div>
                          <div className="text-[10px] text-gray-400 font-medium">
                            @ Bs. {pRate.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
                          </div>
                        </td>
                        <td className="p-3.5">
                          <button
                            onClick={async () => {
                              await toggleFoodProduct(p.id, isAvail)
                              showToast(`Disponibilidad de "${p.name}" actualizada.`)
                            }}
                            className={`px-2.5 py-1 rounded-full text-[10px] font-bold cursor-pointer transition-colors ${
                              isAvail ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"
                            }`}
                          >
                            {isAvail ? "✓ Disponible" : "✕ Pausado"}
                          </button>
                        </td>
                        <td className="p-3.5 text-right px-4">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              onClick={() => {
                                setEditingProduct(p)
                                setProductModalCurrency(p.currency || "EUR")
                                setProductModalPrice(p.price ? String(p.price) : "")
                                setIsProductModalOpen(true)
                              }}
                              className="text-xs font-bold text-kasa-vinotinto hover:underline p-1"
                            >
                              Editar
                            </button>
                            <button
                              onClick={async () => {
                                if (confirm(`¿Seguro que deseas eliminar "${p.name}"?`)) {
                                  await deleteFoodProduct(p.id)
                                  showToast("Producto eliminado.")
                                }
                              }}
                              className="text-gray-400 hover:text-red-500 p-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* MODAL NUEVO / EDITAR PRODUCTO (BOTTOM SHEET EN MÓVIL) */}
          {isProductModalOpen && (
            <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
              <div className="bg-white rounded-t-[28px] sm:rounded-3xl p-5 sm:p-6 max-w-md w-full shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto animate-in slide-in-from-bottom-6 sm:slide-in-from-bottom-0">
                {/* Tirador móvil */}
                <div className="pt-1 pb-1 flex justify-center sm:hidden shrink-0">
                  <div className="w-12 h-1.5 bg-gray-300 rounded-full" />
                </div>

                <div className="flex justify-between items-center border-b pb-3">
                  <h3 className="font-black text-gray-900 text-lg">
                    {editingProduct ? "Editar Producto" : "Nuevo Producto de Crédito"}
                  </h3>
                  <button 
                    onClick={() => setIsProductModalOpen(false)} 
                    className="min-h-[44px] min-w-[44px] -mr-2 text-gray-400 hover:text-gray-600 flex items-center justify-center rounded-xl transition-colors cursor-pointer"
                    aria-label="Cerrar modal"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form
                  action={async (formData) => {
                    if (editingProduct) {
                      formData.append("id", editingProduct.id)
                      const res = await updateFoodProduct(formData)
                      if (res?.error) {
                        showToast(res.error, "error")
                      } else {
                        showToast("Producto actualizado con éxito.")
                        setIsProductModalOpen(false)
                      }
                    } else {
                      const res = await createFoodProduct(formData)
                      if (res?.error) {
                        showToast(res.error, "error")
                      } else {
                        showToast("Producto creado con éxito.")
                        setIsProductModalOpen(false)
                      }
                    }
                  }}
                  className="space-y-3.5"
                >
                  <div>
                    <label className="text-xs font-bold text-gray-700 block mb-1">Nombre del Producto *</label>
                    <input
                      name="name"
                      required
                      defaultValue={editingProduct?.name || ""}
                      placeholder="Ej: Empanada Mechada"
                      className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-gray-200"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-gray-700 block mb-1">Descripción (Opcional)</label>
                    <input
                      name="description"
                      defaultValue={editingProduct?.description || ""}
                      placeholder="Ej: Carne mechada sazonada, queso blanco..."
                      className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-gray-200"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-gray-700 block mb-1">Categoría</label>
                    <select
                      name="category_id"
                      defaultValue={editingProduct?.category_id || ""}
                      className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-gray-200"
                    >
                      <option value="">Sin Categoría</option>
                      {foodCategories.map(c => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-gray-700 block mb-1">Moneda / Tipo de Tasa *</label>
                      <select
                        name="currency"
                        value={productModalCurrency}
                        onChange={(e) => setProductModalCurrency(e.target.value)}
                        className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-gray-200 font-bold text-gray-900 bg-white"
                      >
                        <option value="EUR">EUR — Euro BCV (Oficial)</option>
                        <option value="USD">USD — Dólar BCV (Oficial)</option>
                        <option value="USDT">USDT — Tether Cripto (1:1)</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-xs font-bold text-gray-700 block mb-1">
                        Precio ({productModalCurrency === 'USDT' ? 'USDT' : `${currencySymbol(productModalCurrency)} ${productModalCurrency}`}) *
                      </label>
                      <input
                        name="price"
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={productModalPrice}
                        onChange={(e) => setProductModalPrice(e.target.value)}
                        placeholder="Ej: 1.50"
                        className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-gray-200 font-bold font-mono"
                      />
                    </div>
                  </div>

                  {/* Panel interactivo de Tasa Oficial y Monto en Vivo */}
                  <div className="bg-amber-50/80 border border-amber-200/80 rounded-2xl p-3.5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-amber-900 flex items-center gap-1.5">
                        <Landmark className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        Tasa {productModalCurrency === 'USDT' ? 'USDT' : `${productModalCurrency} BCV`} ({rates?.date || 'Hoy'}):
                      </span>
                      <span className="font-black text-amber-950 font-mono">
                        Bs. {getEffectiveRate(productModalCurrency).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-xs border-t border-amber-200/60 pt-2">
                      <span className="font-bold text-gray-700">Monto Calculado en Bolívares:</span>
                      <span className="text-sm font-black text-emerald-700 font-mono">
                        Bs. {(Number(productModalPrice || 0) * getEffectiveRate(productModalCurrency)).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>

                  <div className="flex gap-2 pt-3">
                    <button
                      type="button"
                      onClick={() => setIsProductModalOpen(false)}
                      className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-gray-100 text-gray-700 font-bold text-xs active:scale-95 transition-all cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-kasa-vinotinto text-white font-bold text-xs shadow-md active:scale-95 transition-all cursor-pointer"
                    >
                      {editingProduct ? "Guardar Cambios" : "Crear Producto"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* MODAL NUEVA CATEGORÍA (BOTTOM SHEET EN MÓVIL) */}
          {isCategoryModalOpen && (
            <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
              <div className="bg-white rounded-t-[28px] sm:rounded-3xl p-5 sm:p-6 max-w-sm w-full shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto animate-in slide-in-from-bottom-6 sm:slide-in-from-bottom-0">
                {/* Tirador móvil */}
                <div className="pt-1 pb-1 flex justify-center sm:hidden shrink-0">
                  <div className="w-12 h-1.5 bg-gray-300 rounded-full" />
                </div>

                <div className="flex justify-between items-center border-b pb-3">
                  <h3 className="font-black text-gray-900 text-lg">Nueva Categoría</h3>
                  <button 
                    onClick={() => setIsCategoryModalOpen(false)} 
                    className="min-h-[44px] min-w-[44px] -mr-2 text-gray-400 hover:text-gray-600 flex items-center justify-center rounded-xl transition-colors cursor-pointer"
                    aria-label="Cerrar modal"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="space-y-3">
                  <input
                    type="text"
                    placeholder="Nombre (ej: Almuerzos, Postres)"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-gray-200"
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={() => setIsCategoryModalOpen(false)}
                      className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-gray-100 text-gray-700 font-bold text-xs active:scale-95 transition-all cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      onClick={async () => {
                        const res = await createFoodCategory(newCategoryName)
                        if (res?.error) showToast(res.error, "error")
                        else {
                          showToast("Categoría creada.")
                          setNewCategoryName("")
                          setIsCategoryModalOpen(false)
                        }
                      }}
                      className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-kasa-vinotinto text-white font-bold text-xs shadow-md active:scale-95 transition-all cursor-pointer"
                    >
                      Crear
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: CUENTAS POR COBRAR */}
      {activeTab === "credit" && (
        <div key="credit" className="animate-tab-enter bg-white rounded-3xl p-4 sm:p-6 shadow-sm border border-gray-100 space-y-5">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div>
              <h2 className="text-xl font-black text-gray-900">Cuentas por Cobrar de Créditos</h2>
              <p className="text-xs text-gray-500">Monitorea la deuda activa, ajusta límites de crédito y registra cobros directos.</p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar por nombre o cédula..."
                  value={creditSearchQuery}
                  onChange={(e) => {
                    setCreditSearchQuery(e.target.value)
                    setCreditCurrentPage(1)
                  }}
                  className="w-full text-xs pl-9 pr-3 py-2 rounded-xl bg-gray-50 border border-gray-200"
                />
              </div>

              <button
                onClick={() => {
                  setCreditFilterDebtOnly(!creditFilterDebtOnly)
                  setCreditCurrentPage(1)
                }}
                className={`text-xs font-bold px-3.5 py-2 rounded-xl border transition-colors ${
                  creditFilterDebtOnly
                    ? "bg-red-50 text-red-700 border-red-200"
                    : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100"
                }`}
              >
                {creditFilterDebtOnly ? "✓ Solo con Deuda" : "Ver Todos"}
              </button>
            </div>
          </div>

          {/* VISTA MÓVIL (Tarjetas de Deuda & Crédito Táctiles) */}
          <div className="md:hidden space-y-3">
            {filteredCreditAthletes.length === 0 ? (
              <div className="bg-white rounded-2xl p-8 text-center border border-gray-100 shadow-xs">
                <Users className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                <p className="font-semibold text-gray-600 text-sm">Sin resultados</p>
                <p className="text-xs text-gray-400 mt-1">No hay atletas que coincidan con la búsqueda o filtro.</p>
              </div>
            ) : (
              paginatedCreditAthletes.map(athlete => {
                  const summary = getAthleteCredit(athlete.id)
                  const available = Math.max(0, Number((summary.creditLimit - summary.totalNominal).toFixed(2)))
                  const team = athlete.teams ? (Array.isArray(athlete.teams) ? athlete.teams[0] : athlete.teams) : null
                  const bsDebt = computeSummaryBs(summary, rates)

                  return (
                    <div key={athlete.id} className="bg-white rounded-2xl p-4 border border-gray-100 shadow-xs space-y-3">
                      <div className="flex justify-between items-start">
                        <div>
                          <h4 className="font-black text-gray-900 text-sm">{athlete.name}</h4>
                          <p className="text-xs text-gray-500">
                            C.I: {formatCedula(athlete.cedula)} • {team ? team.name : "Sin Equipo"}
                          </p>
                        </div>
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                          summary.hasDebt ? "bg-red-100 text-red-800" : "bg-emerald-100 text-emerald-800"
                        }`}>
                          {summary.hasDebt ? "Con Deuda" : "Solvente"}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 bg-gray-50/80 p-3 rounded-xl text-center border border-gray-100">
                        <div>
                          <span className="text-[9px] text-gray-400 uppercase font-bold block">Deuda</span>
                          {summary.hasDebt ? (
                            <div className="space-y-0.5">
                              {summary.activeCurrencies.map(curr => (
                                <span key={curr} className="text-xs font-black text-red-600 block leading-tight">
                                  {formatMoneyWithCode(summary.balances[curr], curr)}
                                </span>
                              ))}
                              {bsDebt > 0 && (
                                <span className="block text-[9px] text-gray-500 font-medium">
                                  ≈ Bs. {bsDebt.toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-sm font-black text-emerald-600">Al día</span>
                          )}
                        </div>
                        <div className="border-x border-gray-200">
                          <span className="text-[9px] text-gray-400 uppercase font-bold block">Límite</span>
                          <span className="text-xs font-black text-gray-800">
                            {formatMoneyWithCode(summary.creditLimit, summary.primaryCurrency)}
                          </span>
                        </div>
                        <div>
                          <span className="text-[9px] text-gray-400 uppercase font-bold block">Disponible</span>
                          <span className="text-xs font-black text-emerald-700">
                            {formatMoneyWithCode(available, summary.primaryCurrency)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-1 border-t border-gray-50">
                        {summary.hasDebt && (
                          <button
                            onClick={() => openManualPayModal(athlete)}
                            className="flex-1 min-h-[44px] px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-sm cursor-pointer"
                          >
                            <CreditCard className="w-4 h-4" />
                            <span>Cobrar en Mano</span>
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setAdjustLimitAthlete(athlete)
                            setNewLimitValue(summary.creditLimit.toString())
                          }}
                          className={`min-h-[44px] px-4 py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer ${summary.hasDebt ? "" : "flex-1"}`}
                        >
                          <span>Ajustar Límite</span>
                        </button>
                      </div>
                    </div>
                  )
                })
            )}
          </div>

          {/* VISTA DESKTOP (Tabla con alta densidad) */}
          <div className="hidden md:block overflow-x-auto rounded-2xl border border-gray-100">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 text-gray-500 font-bold uppercase tracking-wider text-[10px] border-b border-gray-100">
                <tr>
                  <th className="p-3.5 px-4">Atleta</th>
                  <th className="p-3.5">Equipo / Cat</th>
                  <th className="p-3.5">Deuda Pendiente</th>
                  <th className="p-3.5">Límite Crédito</th>
                  <th className="p-3.5">Crédito Libre</th>
                  <th className="p-3.5 text-right px-4">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredCreditAthletes.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-gray-400 font-medium">
                      No hay atletas que coincidan con la búsqueda o filtro.
                    </td>
                  </tr>
                ) : (
                  paginatedCreditAthletes.map(athlete => {
                    const summary = getAthleteCredit(athlete.id)
                    const available = Math.max(0, Number((summary.creditLimit - summary.totalNominal).toFixed(2)))
                    const team = athlete.teams ? (Array.isArray(athlete.teams) ? athlete.teams[0] : athlete.teams) : null
                    const bsDebt = computeSummaryBs(summary, rates)

                    return (
                      <tr key={athlete.id} className="hover:bg-gray-50/60 transition-colors">
                        <td className="p-3.5 px-4">
                          <p className="font-bold text-gray-900">{athlete.name}</p>
                          <p className="text-[10px] text-gray-400">C.I: {formatCedula(athlete.cedula)}</p>
                        </td>
                        <td className="p-3.5">
                          <span className="text-gray-700 font-medium">
                            {team ? `${team.name} (${team.category || "General"})` : "Sin Equipo"}
                          </span>
                        </td>
                        <td className="p-3.5">
                          {summary.hasDebt ? (
                            <div className="space-y-0.5">
                              {summary.activeCurrencies.map(curr => (
                                <span key={curr} className="font-black text-sm text-red-600 block leading-tight">
                                  {formatMoneyWithCode(summary.balances[curr], curr)}
                                </span>
                              ))}
                              {bsDebt > 0 && (
                                <span className="block text-[10px] text-gray-500 font-medium mt-0.5">
                                  ≈ Bs. {bsDebt.toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="font-black text-sm text-emerald-600">Al día</span>
                          )}
                        </td>
                        <td className="p-3.5 font-bold text-gray-800">
                          {formatMoneyWithCode(summary.creditLimit, summary.primaryCurrency)}
                        </td>
                        <td className="p-3.5 font-medium text-gray-600">
                          {formatMoneyWithCode(available, summary.primaryCurrency)}
                        </td>
                        <td className="p-3.5 text-right px-4">
                          <div className="flex items-center justify-end gap-2">
                            {summary.hasDebt && (
                              <button
                                onClick={() => openManualPayModal(athlete)}
                                className="text-xs font-bold px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 transition-colors cursor-pointer"
                              >
                                Cobrar en Mano
                              </button>
                            )}
                            <button
                              onClick={() => {
                                setAdjustLimitAthlete(athlete)
                                setNewLimitValue(summary.creditLimit.toString())
                              }}
                              className="text-xs font-bold px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 transition-colors cursor-pointer"
                            >
                              Límite
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* PAGINACIÓN REACTIVA DE CRÉDITOS */}
          {creditTotalPages > 1 && (
            <div className="bg-white rounded-2xl border border-gray-100 p-4 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-xs text-gray-500 font-medium order-2 sm:order-1 text-center sm:text-left">
                Mostrando <strong className="font-bold text-gray-900">{(creditSafePage - 1) * creditPageSize + 1}</strong> a{' '}
                <strong className="font-bold text-gray-900">
                  {Math.min(creditSafePage * creditPageSize, filteredCreditAthletes.length)}
                </strong>{' '}
                de <strong className="font-bold text-gray-900">{filteredCreditAthletes.length}</strong> atletas
              </div>

              <div className="flex items-center gap-1.5 order-1 sm:order-2">
                <button
                  type="button"
                  onClick={() => setCreditCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={creditSafePage <= 1}
                  className="p-2 sm:px-3 sm:py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span className="hidden sm:inline">Anterior</span>
                </button>

                <div className="flex items-center gap-1 px-1">
                  {Array.from({ length: creditTotalPages }, (_, i) => i + 1).map((pg) => {
                    if (
                      creditTotalPages > 7 &&
                      pg !== 1 &&
                      pg !== creditTotalPages &&
                      Math.abs(pg - creditSafePage) > 1
                    ) {
                      if (pg === 2 || pg === creditTotalPages - 1) {
                        return (
                          <span key={pg} className="px-1 text-xs text-gray-400">
                            ...
                          </span>
                        );
                      }
                      return null;
                    }
                    return (
                      <button
                        key={pg}
                        type="button"
                        onClick={() => setCreditCurrentPage(pg)}
                        className={`w-8 h-8 rounded-xl text-xs font-black transition-all cursor-pointer ${
                          creditSafePage === pg
                            ? 'bg-kasa-vinotinto text-white shadow-xs'
                            : 'text-gray-600 hover:bg-gray-100'
                        }`}
                      >
                        {pg}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setCreditCurrentPage((p) => Math.min(creditTotalPages, p + 1))}
                  disabled={creditSafePage >= creditTotalPages}
                  className="p-2 sm:px-3 sm:py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all flex items-center gap-1 cursor-pointer"
                >
                  <span className="hidden sm:inline">Siguiente</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* MODAL AJUSTAR LÍMITE (BOTTOM SHEET EN MÓVIL) */}
          {adjustLimitAthlete && (() => {
            const limitCurr = getAthleteCredit(adjustLimitAthlete.id).primaryCurrency
            const limitRate = getRateForCurrency(rates, limitCurr)
            const limitLabel = limitCurr === "USDT" ? "USDT" : `${currencySymbol(limitCurr)} ${limitCurr}`
            return (
            <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
              <div className="bg-white rounded-t-[28px] sm:rounded-3xl p-5 sm:p-6 max-w-sm w-full shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto animate-in slide-in-from-bottom-6 sm:slide-in-from-bottom-0">
                {/* Tirador móvil */}
                <div className="pt-1 pb-1 flex justify-center sm:hidden shrink-0">
                  <div className="w-12 h-1.5 bg-gray-300 rounded-full" />
                </div>

                <div className="flex justify-between items-center border-b pb-3">
                  <h3 className="font-black text-gray-900 text-base">Ajustar Límite de Crédito</h3>
                  <button 
                    onClick={() => setAdjustLimitAthlete(null)} 
                    className="min-h-[44px] min-w-[44px] -mr-2 text-gray-400 hover:text-gray-600 flex items-center justify-center rounded-xl transition-colors cursor-pointer"
                    aria-label="Cerrar modal"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div>
                  <p className="text-xs text-gray-500 mb-2">Atleta: <b>{adjustLimitAthlete.name}</b></p>
                  <label className="text-xs font-bold text-gray-700 block mb-1">Nuevo Límite ({limitLabel})</label>
                  <input
                    type="number"
                    step="5"
                    min="0"
                    value={newLimitValue}
                    onChange={(e) => setNewLimitValue(e.target.value)}
                    className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-gray-200 font-bold text-gray-900"
                  />
                  {limitRate > 0 && Number(newLimitValue) > 0 && (
                    <p className="text-[11px] text-gray-500 mt-1">
                      ≈ Bs. {(Number(newLimitValue) * limitRate).toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (Tasa {limitCurr}: Bs. {limitRate.toLocaleString("es-VE", { minimumFractionDigits: 2 })})
                    </p>
                  )}
                </div>
                <div className="flex gap-2 pt-2">
                  <button
                    onClick={() => setAdjustLimitAthlete(null)}
                    className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-gray-100 text-gray-700 font-bold text-xs active:scale-95 transition-all cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={async () => {
                      const res = await updateFoodCreditLimit(adjustLimitAthlete.id, Number(newLimitValue), limitCurr)
                      if (res?.error) showToast(res.error, "error")
                      else {
                        showToast("Límite actualizado.")
                        setAdjustLimitAthlete(null)
                      }
                    }}
                    className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-kasa-vinotinto text-white font-bold text-xs shadow-md active:scale-95 transition-all cursor-pointer"
                  >
                    Guardar
                  </button>
                </div>
              </div>
            </div>
            )
          })()}

          {/* MODAL REGISTRAR COBRO EN MANO (BOTTOM SHEET EN MÓVIL) */}
          {manualPayAthlete && (() => {
            const paySummary = getAthleteCredit(manualPayAthlete.id)
            const payRate = getRateForCurrency(rates, manualPayCurrency)
            const payLabel = manualPayCurrency === "USDT" ? "USDT" : `${currencySymbol(manualPayCurrency)} ${manualPayCurrency}`
            const payBs = Number(manualPayAmount || 0) * payRate
            return (
            <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
              <div className="bg-white rounded-t-[28px] sm:rounded-3xl p-5 sm:p-6 max-w-sm w-full shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto animate-in slide-in-from-bottom-6 sm:slide-in-from-bottom-0">
                {/* Tirador móvil */}
                <div className="pt-1 pb-1 flex justify-center sm:hidden shrink-0">
                  <div className="w-12 h-1.5 bg-gray-300 rounded-full" />
                </div>

                <div className="flex justify-between items-center border-b pb-3">
                  <h3 className="font-black text-gray-900 text-base">Registrar Cobro en Mano</h3>
                  <button 
                    onClick={() => setManualPayAthlete(null)} 
                    className="min-h-[44px] min-w-[44px] -mr-2 text-gray-400 hover:text-gray-600 flex items-center justify-center rounded-xl transition-colors cursor-pointer"
                    aria-label="Cerrar modal"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="space-y-3">
                  <p className="text-xs text-gray-500">Atleta: <b>{manualPayAthlete.name}</b></p>
                  {paySummary.activeCurrencies.length > 1 && (
                    <div>
                      <label className="text-xs font-bold text-gray-700 block mb-1">Moneda de la Deuda a Cobrar</label>
                      <select
                        value={manualPayCurrency}
                        onChange={(e) => {
                          const nextCurr = normalizeCurrency(e.target.value)
                          setManualPayCurrency(nextCurr)
                          setManualPayAmount((paySummary.balances[nextCurr] || 0).toString())
                        }}
                        className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-gray-200 font-bold text-gray-900 bg-white"
                      >
                        {paySummary.activeCurrencies.map(curr => (
                          <option key={curr} value={curr}>
                            {curr} — Deuda: {formatMoneyWithCode(paySummary.balances[curr], curr)}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div>
                    <label className="text-xs font-bold text-gray-700 block mb-1">Monto Cobrado ({payLabel})</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={manualPayAmount}
                      onChange={(e) => setManualPayAmount(e.target.value)}
                      className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-gray-200 font-bold text-emerald-700"
                    />
                    {payRate > 0 && Number(manualPayAmount) > 0 && (
                      <p className="text-[11px] text-gray-500 mt-1 font-medium">
                        ≈ Bs. {payBs.toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (Tasa {manualPayCurrency}: Bs. {payRate.toLocaleString("es-VE", { minimumFractionDigits: 2 })})
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="text-xs font-bold text-gray-700 block mb-1">Método de Pago</label>
                    <select
                      value={manualPayMethod}
                      onChange={(e) => setManualPayMethod(e.target.value)}
                      className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-gray-200"
                    >
                      <option value="Efectivo">Efectivo</option>
                      <option value="Pago Móvil">Pago Móvil (Cobrado en sitio)</option>
                      <option value="Zelle">Zelle</option>
                      <option value="USDT">USDT / Cripto</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-gray-700 block mb-1">Observación (Opcional)</label>
                    <input
                      type="text"
                      placeholder="Ej: Pagó completo en efectivo"
                      value={manualPayNotes}
                      onChange={(e) => setManualPayNotes(e.target.value)}
                      className="w-full text-xs px-3.5 py-2 rounded-xl border border-gray-200"
                    />
                  </div>

                  <div className="flex gap-2 pt-2">
                    <button
                      onClick={() => setManualPayAthlete(null)}
                      className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-gray-100 text-gray-700 font-bold text-xs active:scale-95 transition-all cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      onClick={async () => {
                        const res = await recordManualFoodPayment(
                          manualPayAthlete.id,
                          Number(manualPayAmount),
                          manualPayMethod,
                          manualPayNotes,
                          manualPayCurrency,
                          payRate > 0 ? payRate : null,
                          payBs > 0 ? Number(payBs.toFixed(2)) : null
                        )
                        if (res?.error) showToast(res.error, "error")
                        else {
                          showToast("Abono registrado con éxito.")
                          setManualPayAthlete(null)
                        }
                      }}
                      className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-xs shadow-md active:scale-95 transition-all cursor-pointer"
                    >
                      Confirmar Pago
                    </button>
                  </div>
                </div>
              </div>
            </div>
            )
          })()}
        </div>
      )}

      {/* TAB 4: VERIFICAR PAGOS */}
      {activeTab === "verification" && (
        <div key="verification" className="animate-tab-enter bg-white rounded-3xl p-4 sm:p-6 shadow-sm border border-gray-100 space-y-5">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div>
              <h2 className="text-xl font-black text-gray-900">Verificar Pagos Reportados</h2>
              <p className="text-xs text-gray-500">Audita los pagos de créditos reportados por los atletas y valida sus comprobantes.</p>
            </div>

            <div className="flex items-center gap-1.5 bg-gray-100 p-1 rounded-xl">
              {(["Pendiente", "Completado", "Rechazado", "Todos"] as const).map(status => (
                <button
                  key={status}
                  onClick={() => setVerificationStatusFilter(status)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-200 ease-out ${
                    verificationStatusFilter === status
                      ? "bg-white text-kasa-vinotinto shadow-xs"
                      : "text-gray-500 hover:text-gray-900"
                  }`}
                >
                  {status === "Pendiente" && pendingPaymentsCount > 0 ? `Pendientes (${pendingPaymentsCount})` : status}
                </button>
              ))}
            </div>
          </div>

          {/* Mobile Cards View */}
          <div className="md:hidden space-y-3">
            {foodPayments
              .filter(p => {
                if (verificationStatusFilter === "Todos") return true
                return p.status === verificationStatusFilter
              })
              .map(payment => {
                const isPending = payment.status === "Pendiente"
                const payCurr = resolvePaymentCurrency(payment, getAthleteCredit(payment.athlete_id).primaryCurrency)
                return (
                  <div key={payment.id} className="bg-white rounded-2xl border border-gray-100 p-4 shadow-sm space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="font-bold text-gray-900 text-sm leading-tight">{payment.athletes?.name || "Atleta"}</h4>
                        <p className="text-[11px] text-gray-400 mt-0.5">C.I: {formatCedula(payment.athletes?.cedula || "")}</p>
                      </div>
                      <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold shrink-0 ${
                        payment.status === "Completado"
                          ? "bg-emerald-100 text-emerald-800"
                          : payment.status === "Pendiente"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-red-100 text-red-800"
                      }`}>
                        {payment.status}
                      </span>
                    </div>

                    <div className="bg-gray-50/80 rounded-xl p-3 grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <span className="text-[10px] uppercase font-bold text-gray-400 block">Monto</span>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-black text-base text-gray-900">
                            {formatCantinaMoney(Number(payment.amount), payCurr)}
                          </span>
                          <span className={`px-1.5 py-0.5 rounded border text-[9px] font-black uppercase ${currencyBadgeClass(payCurr)}`}>
                            {payCurr}
                          </span>
                        </div>
                        {payment.transferred_amount && (
                          <span className="block text-[10px] text-gray-500 font-medium">
                            Bs. {Number(payment.transferred_amount).toLocaleString("es-VE", { minimumFractionDigits: 2 })}
                          </span>
                        )}
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-gray-400 block">Método / Ref</span>
                        <span className="font-bold text-gray-800 block text-xs truncate">{payment.method}</span>
                        <span className="text-[10px] text-amber-600 font-mono block truncate">
                          Ref: {payment.reference_number || "S/R"}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-gray-500 pt-1">
                      <span>{new Date(payment.created_at).toLocaleDateString("es-VE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                      {payment.receipt_url && (
                        <button
                          onClick={() => setViewingReceiptPayment(payment)}
                          className="min-h-[36px] px-3 py-1 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold text-xs flex items-center gap-1.5 transition-colors active:scale-[0.98]"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          Ver Voucher
                        </button>
                      )}
                    </div>

                    {isPending && (
                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-gray-100">
                        <button
                          onClick={async () => {
                            const res = await approveFoodPayment(payment.id)
                            if (res?.error) showToast(res.error, "error")
                            else showToast("Pago aprobado y descontado de la deuda.")
                          }}
                          className="min-h-[44px] bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all"
                        >
                          <Check className="w-4 h-4" />
                          Aprobar
                        </button>
                        <button
                          onClick={() => {
                            setRejectModalPayment(payment)
                            setRejectReason("")
                          }}
                          className="min-h-[44px] bg-red-600 hover:bg-red-700 active:scale-[0.98] text-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all"
                        >
                          <X className="w-4 h-4" />
                          Rechazar
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
          </div>

          {/* Desktop Table View */}
          <div className="hidden md:block overflow-x-auto rounded-2xl border border-gray-100">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 text-gray-500 font-bold uppercase tracking-wider text-[10px] border-b border-gray-100">
                <tr>
                  <th className="p-3.5 px-4">Atleta</th>
                  <th className="p-3.5">Monto</th>
                  <th className="p-3.5">Método / Ref</th>
                  <th className="p-3.5">Fecha</th>
                  <th className="p-3.5">Comprobante</th>
                  <th className="p-3.5">Estatus</th>
                  <th className="p-3.5 text-right px-4">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {foodPayments
                  .filter(p => {
                    if (verificationStatusFilter === "Todos") return true
                    return p.status === verificationStatusFilter
                  })
                  .map(payment => {
                    const isPending = payment.status === "Pendiente"
                    const payCurr = resolvePaymentCurrency(payment, getAthleteCredit(payment.athlete_id).primaryCurrency)
                    return (
                      <tr key={payment.id} className="hover:bg-gray-50/60 transition-colors">
                        <td className="p-3.5 px-4">
                          <p className="font-bold text-gray-900">{payment.athletes?.name || "Atleta"}</p>
                          <p className="text-[10px] text-gray-400">C.I: {formatCedula(payment.athletes?.cedula || "")}</p>
                        </td>
                        <td className="p-3.5">
                          <div className="flex items-center gap-1.5">
                            <span className="font-black text-sm text-gray-900">
                              {formatCantinaMoney(Number(payment.amount), payCurr)}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded border text-[9px] font-black uppercase ${currencyBadgeClass(payCurr)}`}>
                              {payCurr}
                            </span>
                          </div>
                          {payment.transferred_amount && (
                            <span className="block text-[10px] text-gray-400">
                              Bs. {Number(payment.transferred_amount).toLocaleString("es-VE", { minimumFractionDigits: 2 })}
                            </span>
                          )}
                        </td>
                        <td className="p-3.5">
                          <span className="font-bold text-gray-800 block">{payment.method}</span>
                          <span className="text-[10px] text-amber-600 font-mono">Ref: {payment.reference_number || "S/R"}</span>
                        </td>
                        <td className="p-3.5 text-[10px] text-gray-500">
                          {new Date(payment.created_at).toLocaleDateString("es-VE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                        </td>
                        <td className="p-3.5">
                          {payment.receipt_url ? (
                            <button
                              onClick={() => setViewingReceiptPayment(payment)}
                              className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold text-[10px] flex items-center gap-1 transition-colors"
                            >
                              <FileText className="w-3 h-3" />
                              Ver Voucher
                            </button>
                          ) : (
                            <span className="text-gray-400 text-[10px]">Sin soporte</span>
                          )}
                        </td>
                        <td className="p-3.5">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            payment.status === "Completado"
                              ? "bg-emerald-100 text-emerald-800"
                              : payment.status === "Pendiente"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-red-100 text-red-800"
                          }`}>
                            {payment.status}
                          </span>
                        </td>
                        <td className="p-3.5 text-right px-4">
                          {isPending ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={async () => {
                                  const res = await approveFoodPayment(payment.id)
                                  if (res?.error) showToast(res.error, "error")
                                  else showToast("Pago aprobado y descontado de la deuda.")
                                }}
                                className="p-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors"
                                title="Aprobar Pago"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => {
                                  setRejectModalPayment(payment)
                                  setRejectReason("")
                                }}
                                className="p-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors"
                                title="Rechazar Pago"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-[10px] text-gray-400">Verificado</span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
              </tbody>
            </table>
          </div>

          {viewingReceiptPayment && (
            <div
              className="fixed inset-0 z-50 bg-black/80 flex items-end sm:items-center justify-center p-0 sm:p-4"
              onClick={() => setViewingReceiptPayment(null)}
            >
              <div
                className="bg-white rounded-t-[28px] sm:rounded-3xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl animate-in slide-in-from-bottom duration-200"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="sm:hidden flex justify-center pt-3 pb-1">
                  <div className="w-12 h-1.5 bg-gray-300 rounded-full" />
                </div>
                <div className="flex justify-between items-center p-4 border-b">
                  <h3 className="font-bold text-gray-900 text-sm sm:text-base">Comprobante de Pago de Crédito</h3>
                  <button onClick={() => setViewingReceiptPayment(null)} className="min-w-[44px] min-h-[44px] flex items-center justify-center text-gray-400 hover:text-gray-600">
                    <X className="w-6 h-6" />
                  </button>
                </div>

                <div className="bg-slate-900 text-white p-3 px-4 flex flex-wrap items-center justify-between gap-2 text-xs border-b border-slate-800">
                  <div className="flex items-center gap-2 font-mono flex-wrap">
                    <span className="text-slate-400">Ref:</span>
                    <span className="font-bold text-amber-400 text-sm">{viewingReceiptPayment.reference_number || "S/R"}</span>
                    <span className="text-slate-600">|</span>
                    <span className="text-slate-400">Monto:</span>
                    <span className="font-bold text-white text-sm">
                      {formatMoneyWithCode(
                        Number(viewingReceiptPayment.amount),
                        resolvePaymentCurrency(viewingReceiptPayment, getAthleteCredit(viewingReceiptPayment.athlete_id).primaryCurrency)
                      )}
                    </span>
                    {viewingReceiptPayment.transferred_amount && (
                      <span className="text-emerald-400 text-xs">
                        (Bs. {Number(viewingReceiptPayment.transferred_amount).toLocaleString("es-VE")})
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {formatLocalDateShort(viewingReceiptPayment.created_at)}
                  </span>
                </div>

                <div className="flex-1 overflow-auto p-4 bg-gray-50 flex items-center justify-center">
                  <img
                    src={viewingReceiptPayment.receipt_url}
                    alt="Comprobante"
                    className="max-w-full max-h-[65vh] object-contain rounded-xl"
                  />
                </div>
              </div>
            </div>
          )}

          {rejectModalPayment && (
            <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4">
              <div className="bg-white rounded-t-[28px] sm:rounded-3xl p-5 sm:p-6 max-w-sm w-full shadow-2xl space-y-4 animate-in slide-in-from-bottom duration-200">
                <div className="sm:hidden flex justify-center pb-2">
                  <div className="w-12 h-1.5 bg-gray-300 rounded-full" />
                </div>
                <div className="flex justify-between items-center border-b pb-3">
                  <h3 className="font-black text-gray-900 text-base">Rechazar Pago</h3>
                  <button onClick={() => setRejectModalPayment(null)} className="min-w-[44px] min-h-[44px] flex items-center justify-center text-gray-400 hover:text-gray-600">
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div>
                  <label className="text-xs font-bold text-gray-700 block mb-1">Motivo del Rechazo</label>
                  <textarea
                    rows={3}
                    placeholder="Ej: La referencia no coincide en el banco o el monto está incompleto."
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    className="w-full text-xs p-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-kasa-vinotinto/20"
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => setRejectModalPayment(null)}
                    className="flex-1 min-h-[44px] rounded-xl bg-gray-100 hover:bg-gray-200 active:scale-[0.98] text-gray-700 font-bold text-xs transition-all"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={async () => {
                      if (!rejectReason.trim()) {
                        showToast("Indica un motivo de rechazo.", "error")
                        return
                      }
                      const res = await rejectFoodPayment(rejectModalPayment.id, rejectReason)
                      if (res?.error) showToast(res.error, "error")
                      else {
                        showToast("Pago rechazado.")
                        setRejectModalPayment(null)
                        setRejectReason("")
                      }
                    }}
                    className="flex-1 min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 active:scale-[0.98] text-white font-bold text-xs transition-all"
                  >
                    Confirmar Rechazo
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: REPORTES FINANCIEROS */}
      {activeTab === "reports" && (
        <div key="reports" className="animate-tab-enter space-y-6">
          <div className="bg-white rounded-3xl p-4 sm:p-6 shadow-sm border border-gray-100 space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div>
                <h2 className="text-xl font-black text-gray-900">Finanzas de Créditos</h2>
                <p className="text-xs text-gray-500">Período evaluado: <b>{dateRangeStr}</b></p>
              </div>

              <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
                <DateRangeFilter />
                <button
                  onClick={handleExportExcel}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs transition-colors shadow-sm cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Exportar Excel
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-gray-100">
              <div className="flex items-center gap-2">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-wider">Moneda</label>
                <select
                  value={reportCurrencyFilter}
                  onChange={(e) => {
                    const nextCurr = e.target.value as "ALL" | CantinaCurrency
                    setReportCurrencyFilter(nextCurr)
                    if (nextCurr !== "ALL" && reportProductFilter) {
                      const [, prodCurr] = reportProductFilter.split("::")
                      if (prodCurr && normalizeCurrency(prodCurr) !== nextCurr) {
                        setReportProductFilter("")
                      }
                    }
                  }}
                  className="text-xs font-bold px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 text-gray-800"
                >
                  <option value="ALL">Todas</option>
                  <option value="EUR">EUR ({currencySymbol("EUR")})</option>
                  <option value="USD">USD ({currencySymbol("USD")})</option>
                  <option value="USDT">USDT</option>
                </select>
              </div>

              <div className="flex items-center gap-2 flex-1 min-w-[200px] sm:flex-none">
                <label className="text-[10px] font-black text-gray-400 uppercase tracking-wider">Producto</label>
                <select
                  value={reportProductFilter}
                  onChange={(e) => setReportProductFilter(e.target.value)}
                  className="text-xs font-bold px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 text-gray-800 w-full sm:w-64"
                >
                  <option value="">Todos los Productos</option>
                  {availableReportProducts.map(prod => (
                    <option key={prod.key} value={prod.key}>
                      {prod.name} ({prod.currency})
                    </option>
                  ))}
                </select>
              </div>

              {(reportCurrencyFilter !== "ALL" || reportProductFilter !== "") && (
                <button
                  onClick={() => {
                    setReportCurrencyFilter("ALL")
                    setReportProductFilter("")
                  }}
                  className="text-xs font-bold px-3 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Limpiar
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white p-4 sm:p-5 rounded-3xl border border-gray-100 shadow-xs hover:shadow-md transition-all">
              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest block mb-1">
                Total Ventas
              </span>
              {reportCurrencyFilter !== "ALL" ? (
                <p className="text-2xl sm:text-3xl font-display tracking-wide text-gray-900">
                  {formatMoneyWithCode(reportData.salesByCurrency[reportCurrencyFilter], reportCurrencyFilter)}
                </p>
              ) : reportData.salesActiveCurrencies.length === 0 ? (
                <p className="text-2xl sm:text-3xl font-display tracking-wide text-gray-400">0.00</p>
              ) : (
                <div className="space-y-0.5">
                  {reportData.salesActiveCurrencies.map(curr => (
                    <p key={curr} className="text-xl sm:text-2xl font-display tracking-wide text-gray-900 leading-tight">
                      {formatMoneyWithCode(reportData.salesByCurrency[curr], curr)}
                    </p>
                  ))}
                </div>
              )}
              <span className="text-[10px] text-gray-500 font-semibold block mt-1">
                ≈ Bs. {reportData.salesTotalBs.toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
              <span className="text-[10px] text-gray-400 font-medium">{reportData.matchedOrdersCount} despachos filtrados</span>
            </div>

            <div className="bg-white p-4 sm:p-5 rounded-3xl border border-gray-100 shadow-xs hover:shadow-md transition-all">
              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest block mb-1">
                Total Recaudado
              </span>
              {reportCurrencyFilter !== "ALL" ? (
                <p className="text-2xl sm:text-3xl font-display tracking-wide text-emerald-600">
                  {formatMoneyWithCode(reportData.collectedByCurrency[reportCurrencyFilter], reportCurrencyFilter)}
                </p>
              ) : reportData.collectedActiveCurrencies.length === 0 ? (
                <p className="text-2xl sm:text-3xl font-display tracking-wide text-gray-400">0.00</p>
              ) : (
                <div className="space-y-0.5">
                  {reportData.collectedActiveCurrencies.map(curr => (
                    <p key={curr} className="text-xl sm:text-2xl font-display tracking-wide text-emerald-600 leading-tight">
                      {formatMoneyWithCode(reportData.collectedByCurrency[curr], curr)}
                    </p>
                  ))}
                </div>
              )}
              <span className="text-[10px] text-gray-500 font-semibold block mt-1">
                ≈ Bs. {reportData.collectedTotalBs.toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
              <span className="text-[10px] text-emerald-600 font-bold block">
                {reportProductFilter ? "Pagos a nivel de cuenta/moneda" : "Cobrado y verificado"}
              </span>
            </div>

            <div className="bg-white p-4 sm:p-5 rounded-3xl border border-gray-100 shadow-xs hover:shadow-md transition-all">
              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest block mb-1">
                Cuentas por Cobrar
              </span>
              {reportCurrencyFilter !== "ALL" ? (
                <p className="text-2xl sm:text-3xl font-display tracking-wide text-red-600">
                  {formatMoneyWithCode(reportData.receivableByCurrency[reportCurrencyFilter], reportCurrencyFilter)}
                </p>
              ) : reportData.receivableActiveCurrencies.length === 0 ? (
                <p className="text-2xl sm:text-3xl font-display tracking-wide text-emerald-600">Al día</p>
              ) : (
                <div className="space-y-0.5">
                  {reportData.receivableActiveCurrencies.map(curr => (
                    <p key={curr} className="text-xl sm:text-2xl font-display tracking-wide text-red-600 leading-tight">
                      {formatMoneyWithCode(reportData.receivableByCurrency[curr], curr)}
                    </p>
                  ))}
                </div>
              )}
              <span className="text-[10px] text-gray-500 font-semibold block mt-1">
                ≈ Bs. {reportData.receivableTotalBs.toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
              <span className="text-[10px] text-red-600 font-bold">{reportData.athletesWithFilteredDebt} atletas con deuda</span>
            </div>

            <div className="bg-white p-4 sm:p-5 rounded-3xl border border-gray-100 shadow-xs hover:shadow-md transition-all">
              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest block mb-1">
                Ticket Promedio
              </span>
              {reportCurrencyFilter !== "ALL" ? (
                <p className="text-2xl sm:text-3xl font-display tracking-wide text-amber-700">
                  {formatMoneyWithCode(reportData.ticketPromedioByCurrency[reportCurrencyFilter], reportCurrencyFilter)}
                </p>
              ) : reportData.salesActiveCurrencies.length === 0 ? (
                <p className="text-2xl sm:text-3xl font-display tracking-wide text-gray-400">0.00</p>
              ) : (
                <div className="space-y-0.5">
                  {reportData.salesActiveCurrencies.map(curr => (
                    <p key={curr} className="text-xl sm:text-2xl font-display tracking-wide text-amber-700 leading-tight">
                      {formatMoneyWithCode(reportData.ticketPromedioByCurrency[curr], curr)}
                    </p>
                  ))}
                </div>
              )}
              <span className="text-[10px] text-gray-400 font-medium block mt-1">Por comanda/moneda</span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-3xl p-5 shadow-sm border border-gray-100 space-y-4">
              <h3 className="font-black text-gray-900 text-sm uppercase tracking-wider">
                Recaudación por Método de Pago
              </h3>
              <div className="space-y-3">
                {reportData.methods.length === 0 ? (
                  <div className="text-center py-6">
                    <CreditCard className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                    <p className="text-xs text-gray-400">No hay pagos registrados para estos filtros.</p>
                  </div>
                ) : (
                  reportData.methods.map(m => {
                    const currTotal = reportData.collectedByCurrency[m.currency] || 0
                    const pct = currTotal > 0 ? (m.total / currTotal) * 100 : 0
                    return (
                      <div key={m.key} className="space-y-1">
                        <div className="flex justify-between items-center text-xs font-bold gap-2">
                          <span className="text-gray-700 flex items-center gap-1.5 min-w-0">
                            <span className="truncate">{m.method} ({m.count})</span>
                            {reportCurrencyFilter === "ALL" && (
                              <span className={`px-1.5 py-0.5 rounded border text-[9px] font-black uppercase shrink-0 ${currencyBadgeClass(m.currency)}`}>
                                {m.currency}
                              </span>
                            )}
                          </span>
                          <span className="text-gray-900 shrink-0">
                            {formatCantinaMoney(m.total, m.currency)} ({pct.toFixed(1)}%)
                          </span>
                        </div>
                        <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                          <div className="h-full bg-kasa-dorado rounded-full" style={{ width: `${pct}%` }}></div>
                        </div>
                      </div>
                    )
                  })
                )}
              </div>
            </div>

            <div className="bg-white rounded-3xl p-5 shadow-sm border border-gray-100 space-y-4">
              <h3 className="font-black text-gray-900 text-sm uppercase tracking-wider">
                Top Productos Más Consumidos
              </h3>
              <div className="divide-y divide-gray-100 max-h-60 overflow-y-auto">
                {reportData.topProducts.length === 0 ? (
                  <div className="text-center py-6">
                    <ShoppingBag className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                    <p className="text-xs text-gray-400">No hay ventas registradas para estos filtros.</p>
                  </div>
                ) : (
                  reportData.topProducts.map((prod, idx) => (
                    <div key={prod.key} className="py-2 flex justify-between items-center text-xs gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-5 h-5 rounded-full bg-gray-100 text-gray-600 flex items-center justify-center font-black text-[10px] shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="font-bold text-gray-900 truncate">{prod.name}</p>
                          <p className="text-[10px] text-gray-400">{prod.quantity} unidades despachadas</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className={`px-1.5 py-0.5 rounded border text-[9px] font-black uppercase ${currencyBadgeClass(prod.currency)}`}>
                          {prod.currency}
                        </span>
                        <span className="font-black text-kasa-vinotinto">{formatCantinaMoney(prod.total, prod.currency)}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Tabla Compacta de Ventas Filtradas */}
          <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-sm border border-gray-100 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-gray-900 text-sm uppercase tracking-wider">
                Detalle de Ventas Filtradas ({reportData.filteredOrderRows.length})
              </h3>
            </div>

            {reportData.filteredOrderRows.length === 0 ? (
              <p className="text-xs text-gray-400 text-center py-6">No hay ventas que coincidan con los filtros seleccionados.</p>
            ) : (
              <>
                <div className="md:hidden space-y-2 max-h-96 overflow-y-auto">
                  {reportData.filteredOrderRows.map((row, i) => (
                    <div key={`${row.id}-${row.currency}-${i}`} className="p-3 rounded-2xl bg-gray-50/80 border border-gray-100 space-y-1.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-gray-900 truncate">{row.athleteName}</p>
                          <p className="text-[10px] text-gray-400">{formatLocalDateShort(row.created_at)}</p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-black text-kasa-vinotinto block">{formatCantinaMoney(row.total, row.currency)}</span>
                          <span className={`px-1.5 py-0.5 rounded border text-[9px] font-black uppercase ${currencyBadgeClass(row.currency)}`}>
                            {row.currency}
                          </span>
                        </div>
                      </div>
                      <p className="text-[11px] text-gray-600 line-clamp-2">{row.itemsSummary}</p>
                    </div>
                  ))}
                </div>

                <div className="hidden md:block overflow-x-auto max-h-96 overflow-y-auto rounded-2xl border border-gray-100">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-gray-50 text-gray-500 font-bold uppercase tracking-wider text-[10px] border-b border-gray-100 sticky top-0">
                      <tr>
                        <th className="p-3 px-4">Fecha</th>
                        <th className="p-3">Atleta</th>
                        <th className="p-3">Productos</th>
                        <th className="p-3">Moneda</th>
                        <th className="p-3 text-right px-4">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {reportData.filteredOrderRows.map((row, i) => (
                        <tr key={`${row.id}-${row.currency}-${i}`} className="hover:bg-gray-50/60">
                          <td className="p-3 px-4 text-[11px] text-gray-500 whitespace-nowrap">
                            {formatLocalDateShort(row.created_at)}
                          </td>
                          <td className="p-3">
                            <p className="font-bold text-gray-900">{row.athleteName}</p>
                            <p className="text-[10px] text-gray-400">{row.teamName}</p>
                          </td>
                          <td className="p-3 text-gray-600 max-w-xs truncate" title={row.itemsSummary}>
                            {row.itemsSummary}
                          </td>
                          <td className="p-3">
                            <span className={`px-1.5 py-0.5 rounded border text-[9px] font-black uppercase ${currencyBadgeClass(row.currency)}`}>
                              {row.currency}
                            </span>
                          </td>
                          <td className="p-3 text-right px-4 font-black text-kasa-vinotinto whitespace-nowrap">
                            {formatCantinaMoney(row.total, row.currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
