import Sidebar from './Sidebar';
import { createClient } from '@/lib/supabase/server';
import { getServiceSupabase } from '@/lib/supabase';
import { getCachedClubSettings } from '@/lib/catalogCache';
import { redirect } from 'next/navigation';

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  // Verificar si es un admin registrado y obtener sus permisos
  const adminSupabase = getServiceSupabase()
  const { data: adminUser } = await adminSupabase
    .from('admin_users')
    .select(`
      email,
      role_id,
      admin_roles ( name, permissions )
    `)
    .eq('id', user.id)
    .single()

  if (!adminUser) {
    // Si entró con una cuenta normal de atleta a la fuerza, lo botamos
    await supabase.auth.signOut()
    redirect('/login')
  }

  // Extraer permisos para inyectarlos en el Sidebar
  const permissions = (adminUser.admin_roles as any)?.permissions || []
  const roleName = (adminUser.admin_roles as any)?.name || 'Admin'
  
  // Obtener logotipo de la configuración (desde caché para evitar golpear la DB)
  const settings = await getCachedClubSettings()

  // Consultar si el usuario autenticado es miembro del staff
  let staffProfile: { id: string; name: string; avatar_url?: string | null; role?: string } | null = null;
  const { data: staffWithAvatar, error: staffErr } = await adminSupabase
    .from('staff')
    .select('id, name, role, avatar_url')
    .eq('user_id', user.id)
    .maybeSingle();

  if (staffErr && staffErr.message.includes('avatar_url')) {
    const { data: staffWithoutAvatar } = await adminSupabase
      .from('staff')
      .select('id, name, role')
      .eq('user_id', user.id)
      .maybeSingle();
    staffProfile = staffWithoutAvatar;
  } else {
    staffProfile = staffWithAvatar;
  }

  return (
    <div className="min-h-screen bg-background flex flex-col md:flex-row w-full max-w-full overflow-x-hidden">
      <Sidebar 
        permissions={permissions} 
        roleName={roleName} 
        email={adminUser.email} 
        logoUrl={settings?.logo_url}
        staffProfile={staffProfile}
      />

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 max-w-full flex flex-col min-h-0 md:h-screen md:overflow-y-auto overflow-x-hidden bg-gray-50">
        <div className="w-full max-w-full min-w-0 flex-1 flex flex-col">
          {children}
        </div>
      </main>
    </div>
  );
}
