'use server'

import { getServiceSupabase } from '@/lib/supabase'
import { revalidatePath } from 'next/cache'
import { checkAdminPermission } from '@/lib/auth-admin'
import {
  CANTINA_CURRENCIES,
  normalizeCurrency,
  type CantinaCurrency,
} from '@/lib/cantinaCurrency'

const isMissingCurrencyColumn = (error: any) =>
  Boolean(error && (error.code === 'PGRST204' || error.message?.includes('currency')))

// 1. Registrar Venta / Asignar Deuda de Cantina al Atleta
export async function createFoodOrder(
  athleteId: string,
  items: {
    productId: string
    productName: string
    quantity: number
    unitPrice: number
    subtotal: number
    currency?: string
  }[],
  notes?: string
) {
  await checkAdminPermission('manage_catalog')
  const supabase = getServiceSupabase()

  if (!athleteId) {
    return { error: 'Debes seleccionar un atleta.' }
  }

  if (!items || items.length === 0) {
    return { error: 'Debes seleccionar al menos un producto.' }
  }

  // Agrupar items por moneda normalizada (una orden por moneda para no mezclar libros)
  const groupedItems = new Map<CantinaCurrency, typeof items>()
  for (const item of items) {
    const curr = normalizeCurrency(item.currency)
    const list = groupedItems.get(curr) || []
    list.push({ ...item, currency: curr })
    groupedItems.set(curr, list)
  }

  const orderedCurrencies = CANTINA_CURRENCIES.filter(c => groupedItems.has(c))
  const totalsByCurrency: Partial<Record<CantinaCurrency, number>> = {}
  let total = 0
  for (const curr of orderedCurrencies) {
    const groupTotal = Number(
      (groupedItems.get(curr) || []).reduce((sum, item) => sum + Number(item.subtotal), 0).toFixed(2)
    )
    totalsByCurrency[curr] = groupTotal
    total += groupTotal
  }
  total = Number(total.toFixed(2))

  // Obtener o crear cuenta de crédito del atleta
  let { data: account } = await supabase
    .from('food_credit_accounts')
    .select('id, balance, credit_limit')
    .eq('athlete_id', athleteId)
    .single()

  if (!account) {
    const { data: newAccount, error: createAccErr } = await supabase
      .from('food_credit_accounts')
      .insert([{ athlete_id: athleteId, credit_limit: 50.00, balance: 0.00 }])
      .select('id, balance, credit_limit')
      .single()

    if (createAccErr || !newAccount) {
      return { error: 'Error al inicializar la cuenta de crédito del atleta: ' + (createAccErr?.message || '') }
    }
    account = newAccount
  }

  // 1. Crear una orden y sus ítems por cada moneda presente
  let firstOrderId: string | null = null
  for (const curr of orderedCurrencies) {
    const groupItems = groupedItems.get(curr) || []
    const groupTotal = totalsByCurrency[curr] || 0

    let { data: order, error: orderErr } = await supabase
      .from('food_orders')
      .insert([{
        athlete_id: athleteId,
        total: groupTotal,
        currency: curr,
        notes: notes || null,
        created_by: 'admin'
      }])
      .select('id')
      .single()

    if (isMissingCurrencyColumn(orderErr)) {
      const retryOrder = await supabase
        .from('food_orders')
        .insert([{
          athlete_id: athleteId,
          total: groupTotal,
          notes: notes || null,
          created_by: 'admin'
        }])
        .select('id')
        .single()
      order = retryOrder.data
      orderErr = retryOrder.error
    }

    if (orderErr || !order) {
      return { error: 'Error al registrar la orden: ' + (orderErr?.message || '') }
    }

    if (!firstOrderId) {
      firstOrderId = order.id
    }

    const itemsToInsert = groupItems.map(item => ({
      order_id: order.id,
      product_id: item.productId,
      product_name: item.productName,
      quantity: item.quantity,
      unit_price: item.unitPrice,
      subtotal: item.subtotal,
      currency: curr
    }))

    let { error: itemsErr } = await supabase
      .from('food_order_items')
      .insert(itemsToInsert)

    if (isMissingCurrencyColumn(itemsErr)) {
      const fallbackItems = groupItems.map(item => ({
        order_id: order.id,
        product_id: item.productId,
        product_name: item.productName,
        quantity: item.quantity,
        unit_price: item.unitPrice,
        subtotal: item.subtotal
      }))
      const retry = await supabase
        .from('food_order_items')
        .insert(fallbackItems)
      itemsErr = retry.error
    }

    if (itemsErr) {
      console.error('Error al insertar items de comanda:', itemsErr)
    }
  }

  // 3. Actualizar Saldo Deudor en food_credit_accounts de forma atómica
  let newBalance: number
  const { data: rpcBalance, error: rpcErr } = await supabase.rpc('increment_food_balance', {
    p_athlete_id: athleteId,
    p_amount: total
  })

  if (!rpcErr && rpcBalance !== null && rpcBalance !== undefined) {
    newBalance = Number(rpcBalance)
  } else {
    // Fallback si la función RPC aún no está creada en la BD
    newBalance = Number((Number(account.balance || 0) + total).toFixed(2))
    await supabase
      .from('food_credit_accounts')
      .update({
        balance: newBalance,
        updated_at: new Date().toISOString()
      })
      .eq('id', account.id)
  }

  // Si la cuenta estaba en 0 y la orden tiene una sola moneda, alinear moneda de referencia
  if (Number(account.balance || 0) === 0 && orderedCurrencies.length === 1) {
    const { error: currUpdateErr } = await supabase
      .from('food_credit_accounts')
      .update({
        currency: orderedCurrencies[0],
        updated_at: new Date().toISOString()
      })
      .eq('id', account.id)

    if (currUpdateErr && !isMissingCurrencyColumn(currUpdateErr)) {
      console.error('Error actualizando moneda de cuenta de crédito:', currUpdateErr)
    }
  }

  revalidatePath('/admin/cantina')
  revalidatePath('/portal/dashboard')
  revalidatePath('/portal/dashboard/cantina')

  return { success: true, orderId: firstOrderId, total, totalsByCurrency, newBalance }
}

// 2. Ajustar Límite de Crédito
export async function updateFoodCreditLimit(athleteId: string, newLimit: number, currency?: string) {
  await checkAdminPermission('manage_catalog')
  const supabase = getServiceSupabase()

  if (newLimit < 0) {
    return { error: 'El límite no puede ser negativo.' }
  }

  const basePayload = {
    athlete_id: athleteId,
    credit_limit: newLimit,
    updated_at: new Date().toISOString()
  }

  const payloadWithCurrency = currency
    ? { ...basePayload, currency: normalizeCurrency(currency) }
    : basePayload

  let { error } = await supabase
    .from('food_credit_accounts')
    .upsert(payloadWithCurrency, { onConflict: 'athlete_id' })

  if (currency && isMissingCurrencyColumn(error)) {
    const retry = await supabase
      .from('food_credit_accounts')
      .upsert(basePayload, { onConflict: 'athlete_id' })
    error = retry.error
  }

  if (error) return { error: error.message }

  revalidatePath('/admin/cantina')
  return { success: true }
}

// 3. Registrar Abono Manual Directo (Efectivo en mano en Cantina)
export async function recordManualFoodPayment(
  athleteId: string,
  amount: number,
  method: string,
  notes?: string,
  currency: string = 'EUR',
  exchangeRate?: number | null,
  transferredAmount?: number | null
) {
  await checkAdminPermission('view_finances')
  const supabase = getServiceSupabase()

  if (amount <= 0) {
    return { error: 'El monto debe ser mayor a cero.' }
  }

  const payCurrency = normalizeCurrency(currency)

  // Obtener cuenta de crédito
  let { data: account } = await supabase
    .from('food_credit_accounts')
    .select('id, balance')
    .eq('athlete_id', athleteId)
    .single()

  if (!account) {
    const { data: newAcc } = await supabase
      .from('food_credit_accounts')
      .insert([{ athlete_id: athleteId, credit_limit: 50.00, balance: 0.00 }])
      .select('id, balance')
      .single()
    account = newAcc
  }

  const basePayment = {
    athlete_id: athleteId,
    account_id: account?.id || null,
    amount: Number(amount.toFixed(2)),
    method: method || 'Efectivo',
    status: 'Completado',
    registered_by: 'admin',
    admin_notes: notes || 'Abono directo registrado por administración en créditos',
    verified_at: new Date().toISOString(),
    exchange_rate: exchangeRate ?? null,
    transferred_amount: transferredAmount ?? null
  }

  // Registrar pago como 'Completado' inmediatamente
  let { error: payErr } = await supabase
    .from('food_payments')
    .insert([{ ...basePayment, currency: payCurrency }])

  if (isMissingCurrencyColumn(payErr)) {
    const retry = await supabase
      .from('food_payments')
      .insert([basePayment])
    payErr = retry.error
  }

  if (payErr) {
    return { error: 'Error al registrar abono: ' + payErr.message }
  }

  // Reducir saldo deudor de forma atómica
  const { error: rpcErr } = await supabase.rpc('increment_food_balance', {
    p_athlete_id: athleteId,
    p_amount: -Number(amount.toFixed(2))
  })

  if (rpcErr && account) {
    const currentBal = Number(account.balance || 0)
    const newBal = Math.max(0, Number((currentBal - amount).toFixed(2)))
    await supabase
      .from('food_credit_accounts')
      .update({
        balance: newBal,
        updated_at: new Date().toISOString()
      })
      .eq('id', account.id)
  }

  revalidatePath('/admin/cantina')
  revalidatePath('/portal/dashboard')
  revalidatePath('/portal/dashboard/cantina')

  return { success: true }
}

// 4. Aprobar Pago de Cantina (Reportado por el Atleta)
export async function approveFoodPayment(paymentId: string) {
  await checkAdminPermission('view_finances')
  const supabase = getServiceSupabase()

  const { data: payment, error: fetchErr } = await supabase
    .from('food_payments')
    .select('*, food_credit_accounts(id, balance)')
    .eq('id', paymentId)
    .single()

  if (fetchErr || !payment) {
    return { error: 'Pago no encontrado: ' + (fetchErr?.message || '') }
  }

  if (payment.status === 'Completado') {
    return { error: 'Este pago ya fue aprobado previamente.' }
  }

  // Actualizar estado del pago con bloqueo optimista (solo si sigue en Pendiente)
  const { data: updatedPayment, error: updateErr } = await supabase
    .from('food_payments')
    .update({
      status: 'Completado',
      verified_at: new Date().toISOString()
    })
    .eq('id', paymentId)
    .eq('status', 'Pendiente')
    .select('id')
    .single()

  if (updateErr || !updatedPayment) {
    return { error: 'El pago ya fue procesado o no se encuentra en estado Pendiente.' }
  }

  // Descontar del balance deudor de forma atómica
  const paymentAmount = Number(payment.amount || 0)
  const { error: rpcErr } = await supabase.rpc('increment_food_balance', {
    p_athlete_id: payment.athlete_id,
    p_amount: -paymentAmount
  })

  if (rpcErr) {
    const accountId = payment.account_id || (payment.food_credit_accounts as any)?.id
    const currentBalance = Number((payment.food_credit_accounts as any)?.balance || 0)
    if (accountId) {
      const newBalance = Math.max(0, Number((currentBalance - paymentAmount).toFixed(2)))
      await supabase
        .from('food_credit_accounts')
        .update({
          balance: newBalance,
          updated_at: new Date().toISOString()
        })
        .eq('id', accountId)
    }
  }

  revalidatePath('/admin/cantina')
  revalidatePath('/portal/dashboard')
  revalidatePath('/portal/dashboard/cantina')

  return { success: true }
}

// 5. Rechazar Pago de Cantina
export async function rejectFoodPayment(paymentId: string, reason: string) {
  await checkAdminPermission('view_finances')
  const supabase = getServiceSupabase()

  if (!reason.trim()) {
    return { error: 'Debes indicar el motivo del rechazo.' }
  }

  const { data: updatedPayment, error } = await supabase
    .from('food_payments')
    .update({
      status: 'Rechazado',
      admin_notes: reason.trim(),
      verified_at: new Date().toISOString()
    })
    .eq('id', paymentId)
    .eq('status', 'Pendiente')
    .select('id')
    .single()

  if (error || !updatedPayment) {
    return { error: 'El pago ya fue procesado o no se encuentra en estado Pendiente.' }
  }

  revalidatePath('/admin/cantina')
  revalidatePath('/portal/dashboard/cantina')

  return { success: true }
}

// 6. Catálogo: Crear Producto de Cantina
export async function createFoodProduct(formData: FormData) {
  await checkAdminPermission('manage_catalog')
  const name = formData.get('name') as string
  const description = formData.get('description') as string
  const price = Number(formData.get('price'))
  const category_id = formData.get('category_id') as string
  const currency = (formData.get('currency') as string)?.trim() || 'EUR'

  if (!name || isNaN(price) || price < 0) {
    return { error: 'Nombre y precio válido son obligatorios.' }
  }

  const supabase = getServiceSupabase()
  let { error } = await supabase
    .from('food_products')
    .insert([{
      name: name.trim(),
      description: description?.trim() || null,
      price: Number(price.toFixed(2)),
      currency,
      category_id: category_id || null,
      is_available: true
    }])

  // Si la columna currency aún no ha sido agregada en la BD (PGRST204), reintentar sin currency
  if (error && (error.code === 'PGRST204' || error.message?.includes('currency'))) {
    const retry = await supabase
      .from('food_products')
      .insert([{
        name: name.trim(),
        description: description?.trim() || null,
        price: Number(price.toFixed(2)),
        category_id: category_id || null,
        is_available: true
      }])
    error = retry.error
  }

  if (error) return { error: error.message }

  revalidatePath('/admin/cantina')
  return { success: true }
}

// 7. Catálogo: Actualizar Producto de Cantina
export async function updateFoodProduct(formData: FormData) {
  await checkAdminPermission('manage_catalog')
  const id = formData.get('id') as string
  const name = formData.get('name') as string
  const description = formData.get('description') as string
  const price = Number(formData.get('price'))
  const category_id = formData.get('category_id') as string
  const currency = (formData.get('currency') as string)?.trim() || 'EUR'

  if (!id || !name || isNaN(price) || price < 0) {
    return { error: 'Datos de producto inválidos.' }
  }

  const supabase = getServiceSupabase()
  let { error } = await supabase
    .from('food_products')
    .update({
      name: name.trim(),
      description: description?.trim() || null,
      price: Number(price.toFixed(2)),
      currency,
      category_id: category_id || null
    })
    .eq('id', id)

  // Si la columna currency aún no ha sido agregada en la BD (PGRST204), reintentar sin currency
  if (error && (error.code === 'PGRST204' || error.message?.includes('currency'))) {
    const retry = await supabase
      .from('food_products')
      .update({
        name: name.trim(),
        description: description?.trim() || null,
        price: Number(price.toFixed(2)),
        category_id: category_id || null
      })
      .eq('id', id)
    error = retry.error
  }

  if (error) return { error: error.message }

  revalidatePath('/admin/cantina')
  return { success: true }
}

// 8. Catálogo: Toggle Disponibilidad
export async function toggleFoodProduct(productId: string, currentStatus: boolean) {
  await checkAdminPermission('manage_catalog')
  const supabase = getServiceSupabase()

  const { error } = await supabase
    .from('food_products')
    .update({ is_available: !currentStatus })
    .eq('id', productId)

  if (error) return { error: error.message }

  revalidatePath('/admin/cantina')
  return { success: true }
}

// 9. Catálogo: Eliminar Producto
export async function deleteFoodProduct(productId: string) {
  await checkAdminPermission('manage_catalog')
  const supabase = getServiceSupabase()

  const { error } = await supabase
    .from('food_products')
    .delete()
    .eq('id', productId)

  if (error) return { error: error.message }

  revalidatePath('/admin/cantina')
  return { success: true }
}

// 10. Catálogo: Crear Categoría de Comida
export async function createFoodCategory(name: string) {
  await checkAdminPermission('manage_catalog')
  if (!name?.trim()) return { error: 'El nombre es obligatorio.' }

  const supabase = getServiceSupabase()
  const { error } = await supabase
    .from('food_categories')
    .insert([{ name: name.trim() }])

  if (error) return { error: error.message }

  revalidatePath('/admin/cantina')
  return { success: true }
}
