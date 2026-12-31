import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { supabase } from '../../lib/supabase';

const ConsoleSignIn = lazy(() => import('../auth/ConsoleSignIn')
  .then((module) => ({ default: module.ConsoleSignIn })));

const MAINTENANCE_MODES = [
  'update_fullscreen', 'update_warning', 'update_sync_off',
  'bugfix_fullscreen', 'bugfix_warning', 'bugfix_sync_off',
] as const;
type MaintenanceMode = typeof MAINTENANCE_MODES[number];

function MaintenanceMark() {
  return <span className="brand-mark" aria-hidden="true"><span /><span /><span /><span /></span>;
}

type MaintenanceStatus = {
  mode: MaintenanceMode | null;
  authorized: boolean;
  userId: string | null;
};

declare global {
  interface Window {
    tallySignIn?: () => void;
  }
}

export function MaintenanceGate({ children }: {
  children: (cloudSyncAllowed: boolean) => ReactNode;
}) {
  const [userId, setUserId] = useState<string | null>(null);
  const [status, setStatus] = useState<MaintenanceStatus | null>(null);
  const [signInOpen, setSignInOpen] = useState(false);

  useEffect(() => {
    window.tallySignIn = () => setSignInOpen(true);
    const listener = supabase?.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? null);
    });
    return () => {
      delete window.tallySignIn;
      listener?.data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let request: AbortController | undefined;
    const refresh = async () => {
      if (request) return;
      const current = new AbortController();
      request = current;
      const timeout = window.setTimeout(() => current.abort(), 5000);
      try {
        const { data, error } = await supabase.rpc('tally_maintenance_status')
          .abortSignal(current.signal);
        if (current.signal.aborted || error || !data) return;
        setStatus({
          mode: MAINTENANCE_MODES.find((mode) => mode === data.mode) ?? null,
          authorized: data.user_id === userId && data.authorized === true,
          userId,
        });
      } catch {
        // A failed refresh must not replace a known maintenance event.
      } finally {
        window.clearTimeout(timeout);
        if (request === current) {
          request = undefined;
          // Keep the last known status on network errors. An unavailable RPC
          // on first load also covers offline use and deployment before SQL.
          setStatus((previous) => previous ?? { mode: null, authorized: false, userId });
        }
      }
    };

    void refresh();
    const timer = window.setInterval(refresh, 15000);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    return () => {
      request?.abort();
      request = undefined;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [userId]);

  const mode = status?.mode;
  const authorized = userId !== null && status?.userId === userId && status.authorized;
  const fullscreen = !authorized && mode?.endsWith('_fullscreen');
  const cloudSyncAllowed = authorized || (!fullscreen && !mode?.endsWith('_sync_off'));
  const titlePrefix = mode?.startsWith('bugfix_') ? "We're fixing bugs in" : "We're updating";

  return (
    <>
      {supabase && !status ? <div className="route-loading" role="status">Loading Tally…</div>
        : fullscreen ? (
          <div className="landing-page">
            <main className="landing-main maintenance-screen">
              <div className="brand"><MaintenanceMark /> TALLY</div>
              <h1>{titlePrefix} <em>Tally</em></h1>
            </main>
          </div>
        )
        : <>
          {mode && (
            <div className="maintenance-banner" role="status">
              <div className="landing-main maintenance-banner-content">
                <MaintenanceMark />
                <p>
                  <strong>{titlePrefix} Tally.</strong>{' '}
                  {cloudSyncAllowed
                    ? 'Some features might not work properly.'
                    : 'Some features will not work properly, and cloud syncs are disabled.'}
                </p>
              </div>
            </div>
          )}
          {children(cloudSyncAllowed)}
        </>}
      {signInOpen && (
        <Suspense fallback={null}>
          <ConsoleSignIn onClose={() => setSignInOpen(false)} />
        </Suspense>
      )}
    </>
  );
}
