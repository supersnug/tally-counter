/*
 * This file is part of Tally.
 *
 * Copyright (C) 2026 Tally contributors
 *
 * Tally is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as
 * published by the Free Software Foundation, version 3 of the
 * License.
 *
 * Tally is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with Tally. If not, see <https://www.gnu.org/licenses/>.
 */
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Wrench } from 'lucide-react';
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

function MaintenanceScreen({ titlePrefix, preview = false }: { titlePrefix: string; preview?: boolean }) {
  const Content = preview ? 'div' : 'main';
  return (
    <div className="landing-page">
      <Content className="landing-main">
        <div className="landing-hero maintenance-screen">
          <div className="brand landing-brand"><MaintenanceMark /> TALLY</div>
          <div className="landing-hero-content">
            <div className="eyebrow"><Wrench aria-hidden="true" /> Maintenance in progress</div>
            <h1>{titlePrefix}{' '}<br /><em>Tally.</em></h1>
            <p>Tally is temporarily unavailable. Please check back soon.</p>
          </div>
        </div>
      </Content>
    </div>
  );
}

function MaintenanceBanner({ titlePrefix, canPreview, cloudSyncAllowed }: {
  titlePrefix: string;
  canPreview: boolean;
  cloudSyncAllowed: boolean;
}) {
  const preview = useRef<HTMLDialogElement>(null);
  const notice = (
    <span className="landing-main maintenance-banner-content">
      <MaintenanceMark />
      <span>
        <strong>{titlePrefix} Tally.</strong>{' '}
        {cloudSyncAllowed
          ? 'Some features might not work properly.'
          : 'Some features will not work properly, and cloud syncs are disabled.'}
      </span>
    </span>
  );

  return (
    <>
      <div className="maintenance-banner" role="status">
        {canPreview ? (
          <button
            type="button"
            className="maintenance-banner-button"
            aria-haspopup="dialog"
            onClick={() => preview.current.showModal()}
          >
            {notice}
          </button>
        ) : notice}
      </div>
      {canPreview && (
        <dialog
          ref={preview}
          className="maintenance-preview"
          aria-label={`${titlePrefix} Tally.`}
          onClick={() => preview.current.close()}
        >
          <MaintenanceScreen titlePrefix={titlePrefix} preview />
        </dialog>
      )}
    </>
  );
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
  const fullscreenMode = mode?.endsWith('_fullscreen') ?? false;
  const fullscreen = fullscreenMode && !authorized;
  const cloudSyncAllowed = authorized || (!fullscreen && !mode?.endsWith('_sync_off'));
  const titlePrefix = mode?.startsWith('bugfix_') ? "We're fixing bugs in" : "We're updating";

  return (
    <>
      {supabase && !status ? <div className="route-loading" role="status">Loading Tally…</div>
        : fullscreen ? <MaintenanceScreen titlePrefix={titlePrefix} />
        : <>
          {mode && (
            <MaintenanceBanner
              key={mode}
              titlePrefix={titlePrefix}
              canPreview={authorized && fullscreenMode}
              cloudSyncAllowed={cloudSyncAllowed}
            />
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
