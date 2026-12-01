import { createClient } from '@supabase/supabase-js';

// Verificamos que las variables existan para evitar errores en producción
if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
  throw new Error('Missing env.NEXT_PUBLIC_SUPABASE_URL');
}
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

/**
 * Cliente de Supabase con privilegios administrativos (Service Role).
 * IMPORTANTE: ¡Sólo úsalo en Server Actions o Rutas de API seguras!
 * Nunca lo expongas al cliente.
 */
export const getServiceSupabase = () => {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Missing env.SUPABASE_SERVICE_ROLE_KEY');
  }
  return createClient(supabaseUrl, process.env.SUPABASE_SERVICE_ROLE_KEY);
};

/**
 * Pagina consultas PostgREST en bloques de 1,000 filas para evitar el truncamiento
 * silencioso del límite por defecto de Supabase.
 * # ponytail: escalar a RPC SQL si alguna consulta supera ~10,000 filas.
 */
export async function fetchAllRows<T = any>(
  buildQuery: () => any,
  pageSize = 1000
): Promise<{ data: T[]; error: any }> {
  const rows: T[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await buildQuery().range(from, from + pageSize - 1);
    if (error) return { data: rows, error };
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return { data: rows, error: null };
}
