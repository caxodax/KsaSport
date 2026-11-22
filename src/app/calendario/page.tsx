import CalendarView from './CalendarView'
import { getCachedClubSettings } from '@/lib/catalogCache'

export const revalidate = 300 // Revalidación cada 5 minutos (o bajo demanda con revalidateTag)

export const metadata = {
  title: 'Calendario Oficial de Ligas Activas | Kasa Sports',
  description: 'Consulta los partidos, horarios y sedes oficiales de cada jornada. Rol de juegos y fixture descargable en PDF.',
}

export default async function PublicCalendarPage() {
  const settings = await getCachedClubSettings()

  return <CalendarView settings={settings || {}} />
}
