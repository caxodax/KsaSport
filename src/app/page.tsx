import Navbar from '@/components/landing/Navbar';
import Hero from '@/components/landing/Hero';
import SocialProof from '@/components/landing/SocialProof';
import BentoFeatures from '@/components/landing/BentoFeatures';
import EventShowcase from '@/components/landing/EventShowcase';
import CallToAction from '@/components/landing/CallToAction';
import Footer from '@/components/landing/Footer';
import { getCachedClubSettings } from '@/lib/catalogCache';

export const revalidate = 3600; // Servir desde Edge CDN con revalidación cada hora

export const metadata = {
  title: 'KsaSport',
  description: 'Plataforma integral para la gestión de ligas de béisbol y kickingball, captación de nuevos talentos y estadísticas en tiempo real.',
};

export default async function PublicLandingPage() {
  const settings = await getCachedClubSettings();

  return (
    <div className="min-h-screen bg-background flex flex-col font-sans selection:bg-kasa-dorado selection:text-kasa-vinotinto w-full max-w-full overflow-x-clip">
      <Navbar settings={settings} />
      
      <main className="flex-1 flex flex-col w-full max-w-full min-w-0 overflow-x-clip">
        <Hero settings={settings} />
        <SocialProof />
        <BentoFeatures />
        <EventShowcase settings={settings} />
        <CallToAction />
      </main>

      <Footer settings={settings} />
    </div>
  );
}
