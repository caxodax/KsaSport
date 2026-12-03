'use client';

import { useEffect } from 'react';

const INACTIVITY_RELOAD_MS = 24 * 60 * 60 * 1000; // 24 horas
const VERSION_CHECK_COOLDOWN_MS = 20 * 60 * 1000; // 20 minutos
const RELOAD_GUARD_MS = 30 * 1000; // Anti-bucle 30s
const LAST_HIDDEN_KEY = 'ksasport_last_hidden_at';
const LAST_CHECK_KEY = 'ksasport_last_version_check_at';
const RELOAD_GUARD_KEY = 'ksasport_last_reload_at';
const CLIENT_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || 'dev';

function isTransactionalFormScreen(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname;
  return (
    path.startsWith('/portal/dashboard/pagos') ||
    path.startsWith('/portal/dashboard/cantina')
  );
}

function safeReload() {
  if (isTransactionalFormScreen()) return;
  try {
    const lastReload = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) || 0);
    if (Date.now() - lastReload < RELOAD_GUARD_MS) return;
    sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
  } catch {
    // Continuar si sessionStorage no está disponible
  }
  window.location.reload();
}

export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === 'undefined') return;

    let swRegistration: ServiceWorkerRegistration | null = null;

    if (
      'serviceWorker' in navigator &&
      (window.location.protocol === 'https:' || window.location.hostname === 'localhost')
    ) {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => {
          swRegistration = reg;
          reg.onupdatefound = () => {
            const installingWorker = reg.installing;
            if (installingWorker) {
              installingWorker.onstatechange = () => {
                if (installingWorker.state === 'installed' && navigator.serviceWorker.controller) {
                  console.log('Nueva versión de KsaSport PWA disponible.');
                }
              };
            }
          };
        })
        .catch((err) => {
          console.warn('Error registrando Service Worker:', err);
        });
    }

    const checkFreshness = async () => {
      const now = Date.now();
      let lastHidden = 0;
      let lastCheck = 0;

      try {
        lastHidden = Number(localStorage.getItem(LAST_HIDDEN_KEY) || 0);
        lastCheck = Number(localStorage.getItem(LAST_CHECK_KEY) || 0);
      } catch {
        // Ignorar si localStorage está bloqueado
      }

      if (lastHidden > 0 && now - lastHidden >= INACTIVITY_RELOAD_MS) {
        try {
          localStorage.setItem(LAST_HIDDEN_KEY, String(now));
        } catch {}
        safeReload();
        return;
      }

      if (now - lastCheck < VERSION_CHECK_COOLDOWN_MS) return;

      try {
        localStorage.setItem(LAST_CHECK_KEY, String(now));
      } catch {}

      swRegistration?.update().catch(() => {});

      try {
        const res = await fetch('/api/version', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { version?: string };
        if (data?.version && data.version !== CLIENT_VERSION) {
          safeReload();
        }
      } catch {
        // Offline o error temporal de red: no interrumpir al usuario
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        try {
          localStorage.setItem(LAST_HIDDEN_KEY, String(Date.now()));
        } catch {}
      } else if (document.visibilityState === 'visible') {
        void checkFreshness();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    // Reiniciar marca de inactividad en arranque en frío para evitar doble recarga al abrir desde cero
    try {
      localStorage.setItem(LAST_HIDDEN_KEY, String(Date.now()));
    } catch {}

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  return null;
}
