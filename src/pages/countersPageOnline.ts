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
 * Tally is distributed under the GNU Affero General Public License.
 * You should have received a copy of the GNU Affero General Public License
 * along with Tally. If not, see <https://www.gnu.org/licenses/>.
 */
import { useEffect, useRef } from 'react';
import type { AnyRecord } from '../features/counters/model';
import { sanitize, normalizeSuperSettings } from '../features/counters/model';
import { workspaceDigest } from '../features/settings/backupImport';
import { validateFolders } from '../features/counters/organization';
import { createRemoteUserValidator } from '../features/auth/remoteUserValidation';
import {
  acknowledgeJournal, appendJournal, buildEligibleUpload, buildEligibleWorkspace,
  deliverJournalEntry, readReplayJournal, resolveConflict, stampJournalEntry,
    shouldPresentWorkspaceConflict, statusLabel, validateCloudWorkspaceCandidate, workspaceFromCloudRecord,
    preserveLocalBrowserSections,
} from '../features/settings/sync';
import {
  buildLocalCopyBundle, commitLocalCopyAtomically, clearCopyAcceptanceJournal,
   normalizeCopyAcceptanceResponse, readCopyAcceptanceJournal, writeCopyAcceptanceJournal,
} from '../features/sharing/copyAcceptance';
import { hydrateBundleState } from '../features/counters/bundle';
import { useCopySharing } from '../features/sharing/CopySharing';
export const COUNTERS_PAGE_SYNC_RESPONSIBILITIES = ['auth-session', 'journal-replay', 'cloud-load', 'conflict-resolution', 'queued-upload'] as const;

export function useCountersPageSyncAccountController({
  enabled = true, cloudSyncAllowed = true, supabase, localStorage, session, syncConflict,
  setSession, setSessionEpoch, sessionEpoch, setSyncReady, setSyncStatus, setSyncConflict, setAuthNotice,
   setOrganizationNotice, workspace,
   setCounters, setTrash, setFolders, setPreferences, setSuperSettings,
  setScripts, singletonChoices, setSingletonChoices, sessionGeneration,
  syncRevision, syncWorkerRunning, authoritativeCopyRefresh,
}: any) {
  const { counters, trash, folders, preferences, superSettings, scripts } = workspace;
  const synchronizedAccount = useRef<string | null>(null);
  const validateRemoteUser = createRemoteUserValidator({
    client: supabase,
    session,
    onSignedOut: () => {
      setSession(null);
      setSyncReady(false);
      setSyncConflict(null);
      setSyncStatus(statusLabel('Local-only'));
      setAuthNotice('Your account was deleted or this device is no longer authorized. You have been signed out, but your counters remain saved locally.');
    },
  });

  const queueAndDeliverUpload = async (upload: AnyRecord, baseRevision = syncRevision.current) => {
    if (!cloudSyncAllowed || !supabase || !session) return { state: 'stale' as const };
    const generation = sessionGeneration.current;
    const operationId = crypto.randomUUID();
    const entry = stampJournalEntry({ operationId }, session.user.id, generation, baseRevision, workspaceDigest(upload), upload);
    try {
      appendJournal(localStorage, entry);
    } catch (error) {
      return { state: 'error' as const, error };
    }
    const result = await deliverJournalEntry(entry, {
      accountId: session.user.id,
      generation,
      revision: baseRevision,
      rpc: (args: AnyRecord) => supabase.rpc('update_user_data_revision', args),
    });
    if (result.state === 'acknowledged' && Number.isFinite(result.revision)) {
      syncRevision.current = Number(result.revision);
      acknowledgeJournal(localStorage, operationId, generation, baseRevision);
    }
    return result;
  };

  const resolveSyncConflict = async (choice: string) => {
    if (!cloudSyncAllowed || !syncConflict) return;
    const device = syncConflict.deviceWorkspace || buildEligibleWorkspace({ counters, trash, folders, preferences, superSettings, scripts });
    const cloud = syncConflict.cloudWorkspace || workspaceFromCloudRecord({ counters: syncConflict.cloudCounters, folders: syncConflict.cloudFolders || folders, preferences: syncConflict.cloudPreferences || preferences, tally_super: syncConflict.cloudSuper, scripts: syncConflict.cloudScripts, revision: syncConflict.observedRevision });
    const result = resolveConflict(device, cloud, choice as 'cloud' | 'device' | 'merge', syncConflict.observedRevision || syncRevision.current, syncRevision.current, singletonChoices);
    if (result.state === 'stale') {
      setSyncStatus(statusLabel('Conflict'));
      return;
    }
    const localCounters = counters.filter((item: AnyRecord) => item.localOnly);
    const localTrash = trash.filter((item: AnyRecord) => item.localOnly);
    const localIds = new Set([...localCounters, ...localTrash].map((item: AnyRecord) => String(item.id)));
    const localScripts = Object.fromEntries(Object.entries(scripts).filter(([id]) => localIds.has(id))) as AnyRecord;
    const localCustomizations = Object.fromEntries(Object.entries(superSettings.counterCustomizations || {}).filter(([id]) => localIds.has(id))) as AnyRecord;
    const preserved = preserveLocalBrowserSections(
      result.workspace,
      localCounters,
      localTrash,
      localScripts,
      superSettings.uiCustomizations || {},
      localCustomizations,
    );
    const candidate = {
      ...result.workspace,
      counters: [...preserved.active, ...preserved.retained],
      trash: preserved.retained,
      scripts: preserved.scripts,
      counterCustomizations: preserved.customizations,
      workspace: preserved.workspace,
    };
    const candidateUpload = {
      ...candidate,
      counters: candidate.counters.filter((item: AnyRecord) => !item.deletedAt),
      trash: candidate.counters.filter((item: AnyRecord) => Boolean(item.deletedAt)),
      superSettings: {
        uiCustomizations: candidate.workspace,
        counterCustomizations: candidate.counterCustomizations,
      },
    };
    const delivered = await queueAndDeliverUpload(buildEligibleUpload(candidateUpload), syncConflict.observedRevision || syncRevision.current);
    if (delivered.state !== 'acknowledged') {
      setSyncStatus(statusLabel(delivered.state === 'unknown' ? 'Saving' : 'Error', !navigator.onLine));
      return;
    }
    setCounters(candidate.counters.filter((item: AnyRecord) => !item.deletedAt));
    setTrash(candidate.counters.filter((item: AnyRecord) => Boolean(item.deletedAt)));
    setFolders(validateFolders(candidate.folders));
    setPreferences(candidate.preferences);
    setSuperSettings((current: AnyRecord) => ({ ...current, uiCustomizations: candidate.workspace, counterCustomizations: candidate.counterCustomizations }));
    setScripts(candidate.scripts);
    setSyncConflict(null);
    setSingletonChoices({});
    synchronizedAccount.current = session.user.id;
    setSyncReady(true);
    setSyncStatus(statusLabel('Synchronized'));
  };

  useEffect(() => {
    if (!enabled || !supabase) return;
    supabase.auth.getSession().then(({ data }: any) => setSession(data.session));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event: string, nextSession: any) => {
      sessionGeneration.current += 1;
      setSessionEpoch((current: number) => current + 1);
      setSession(nextSession);
      if (nextSession) setAuthNotice('');
      // A remount can receive getSession before the auth callback increments
      // the generation. Wake the replay listener after the generation is
      // current so pending journal entries are not stranded in that window.
      window.dispatchEvent(new Event('online'));
    });
    return () => subscription.unsubscribe();
  }, [enabled, supabase]);

  useEffect(() => {
    if (!enabled || !supabase || !session) return;
    const check = () => { if (document.visibilityState === 'visible') void validateRemoteUser(); };
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => { window.removeEventListener('focus', check); document.removeEventListener('visibilitychange', check); };
  }, [enabled, session?.user?.id]);

  useEffect(() => {
    if (!enabled || !cloudSyncAllowed || !session) return;
    let cancelled = false;
    const replay = async () => {
      if (cancelled || syncWorkerRunning.current) return;
      syncWorkerRunning.current = true;
      const generation = sessionGeneration.current;
      const replayEntries = readReplayJournal(localStorage, session.user.id, generation);
      for (const entry of replayEntries) {
        if (cancelled || generation !== sessionGeneration.current) break;
        setSyncStatus(statusLabel('Saving', !navigator.onLine));
        const revision = syncRevision.current || Number(entry.baseRevision);
        const result = await deliverJournalEntry(entry, { accountId: session.user.id, generation, revision, rpc: (args: AnyRecord) => supabase.rpc('update_user_data_revision', args) });
        if (result.state !== 'acknowledged') break;
        if (Number.isFinite(result.revision)) syncRevision.current = Number(result.revision);
        acknowledgeJournal(localStorage, entry.operationId, generation, entry.baseRevision);
      }
      syncWorkerRunning.current = false;
    };
    const replayTimer = window.setTimeout(() => void replay(), 0);
    window.addEventListener('online', replay);
    return () => { cancelled = true; syncWorkerRunning.current = false; window.clearTimeout(replayTimer); window.removeEventListener('online', replay); };
  }, [enabled, cloudSyncAllowed, session?.user?.id, sessionEpoch]);

  useEffect(() => {
    synchronizedAccount.current = null;
    if (!enabled || !cloudSyncAllowed || !supabase || !session) {
      if (enabled) { setSyncReady(false); setSyncConflict(null); setSyncStatus(statusLabel('Local-only')); }
      return;
    }
    let cancelled = false;
    const load = async () => {
      setSyncStatus(statusLabel('Loading'));
      const { data, error } = await supabase.from('user_data').select('counters,preferences,tally_super,scripts,folders,revision').eq('user_id', session.user.id).maybeSingle();
      if (cancelled) return;
      if (error) { await validateRemoteUser(); setSyncStatus(statusLabel('Error', !navigator.onLine)); return; }
      if (!data) {
        const result = await queueAndDeliverUpload(buildEligibleUpload({ counters, trash, folders, preferences, superSettings, scripts }), 0);
        if (cancelled || result.state !== 'acknowledged') return;
      } else {
        try {
          const cloud = validateCloudWorkspaceCandidate(data) as any;
          syncRevision.current = Number(cloud.revision) || 0;
          const device = buildEligibleWorkspace({ counters, trash, folders, preferences, superSettings, scripts });
           const cloudRows = cloud.counters.filter((item: AnyRecord) => !item.localOnly).map(sanitize);
           const cloudParts = { active: cloudRows.filter((item: AnyRecord) => !item.deletedAt), retained: cloudRows.filter((item: AnyRecord) => Boolean(item.deletedAt)) };
           const remote = buildEligibleWorkspace({ counters: cloudParts.active, trash: cloudParts.retained, folders: validateFolders(cloud.folders), preferences: cloud.preferences || preferences, superSettings: { ...normalizeSuperSettings(cloud.tally_super || {}), counterCustomizations: cloud.tally_super?.counterCustomizations || {} }, scripts: cloud.scripts || {} });
             if (shouldPresentWorkspaceConflict(device, remote)) { setSyncConflict({ deviceWorkspace: device, cloudWorkspace: remote, deviceCounters: counters, cloudCounters: remote.counters.filter((item: AnyRecord) => !item.deletedAt), cloudTrash: remote.counters.filter((item: AnyRecord) => Boolean(item.deletedAt)), observedRevision: syncRevision.current }); setSyncStatus(statusLabel('Conflict')); return; }
            if (remote.counters.length) {
              const localIds = new Set([...counters, ...trash].filter((item: AnyRecord) => item.localOnly).map((item: AnyRecord) => String(item.id)));
              const localSections = preserveLocalBrowserSections(
                remote,
                counters.filter((item: AnyRecord) => item.localOnly),
                trash.filter((item: AnyRecord) => item.localOnly),
                Object.fromEntries(Object.entries(scripts).filter(([id]) => localIds.has(id))) as AnyRecord,
                superSettings.uiCustomizations || {},
                Object.fromEntries(Object.entries(superSettings.counterCustomizations || {}).filter(([id]) => localIds.has(id))) as AnyRecord,
              );
              setCounters(localSections.active);
              setTrash(localSections.retained);
              setFolders(remote.folders);
              setPreferences(remote.preferences);
              setSuperSettings((current: AnyRecord) => ({ ...current, uiCustomizations: localSections.workspace, counterCustomizations: localSections.customizations }));
              setScripts(localSections.scripts);
            }
          else { const result = await queueAndDeliverUpload(buildEligibleUpload({ counters, trash, folders, preferences, superSettings, scripts })); if (result.state !== 'acknowledged') return; }
        } catch (reason) { setOrganizationNotice(reason instanceof Error ? reason.message : 'Cloud workspace is malformed.'); setSyncStatus(statusLabel('Error', !navigator.onLine)); return; }
      }
      if (!cancelled) {
        synchronizedAccount.current = session.user.id;
        setSyncReady(true);
        setSyncStatus(statusLabel('Synchronized'));
      }
    };
    void load();
    authoritativeCopyRefresh.current = () => load();
    return () => { cancelled = true; authoritativeCopyRefresh.current = null; };
  }, [enabled, cloudSyncAllowed, session?.user?.id]);

  useEffect(() => {
    if (!enabled || !cloudSyncAllowed || !session) return;
    const timer = setTimeout(() => {
      if (synchronizedAccount.current !== session.user.id) return;
      void queueAndDeliverUpload(buildEligibleUpload({ counters, trash, folders, preferences, superSettings, scripts })).then((result: any) => setSyncStatus(statusLabel(result.state === 'acknowledged' ? 'Synchronized' : 'Saving')));
    }, 700);
    return () => clearTimeout(timer);
  }, [enabled, cloudSyncAllowed, counters, folders, trash, preferences, superSettings, scripts, session?.user?.id]);

  return { validateRemoteUser, queueAndDeliverUpload, resolveSyncConflict };
}



export const COUNTERS_PAGE_COPY_RESPONSIBILITIES = ['accept', 'deny', 'local-delivery', 'recovery'] as const;

export function useCountersPageCopyController({ copySharing, localStorage, session, workspace, setCounters, setScripts, setSuperSettings, setSyncStatus, authoritativeCopyRefresh }: any) {
  const { counters, trash, scripts, superSettings } = workspace;
  const acceptCounterCopy = async (share: any, choices: any) => {
    if (typeof share.id !== 'string' || !/^[1-9][0-9]*$/.test(share.id)) throw new Error('The copy request identity is malformed.');
    const stored = readCopyAcceptanceJournal(localStorage, share.id); const selected = stored ? { localOnly: stored.localOnly, includeScript: stored.includeScript, includeCustomization: stored.includeCustomization } : choices; const operationId = stored?.operationId || crypto.randomUUID(); const journal = stored || { version: 1 as const, requestId: share.id, operationId, destinationId: '', ...selected, stage: 'claimed' as const }; writeCopyAcceptanceJournal(localStorage, journal);
    const response = normalizeCopyAcceptanceResponse(await copySharing.claimCounter(share.id, operationId, selected.includeScript, selected.includeCustomization, selected.localOnly)); if (response.id !== share.id || response.operationId !== operationId) throw new Error('The copy acceptance response did not match this request.'); const destinationId = response.destinationId || stored?.destinationId; if (!destinationId) throw new Error('The copy acceptance did not return a destination.');
    if (!selected.localOnly && response.state === 'Accepted') { if (!(await authoritativeCopyRefresh.current?.())) throw new Error('The accepted copy could not be reconciled yet. Retry when online.'); await copySharing.reloadShares(); clearCopyAcceptanceJournal(localStorage); return; }
    if (selected.localOnly && response.state === 'Accepted') { const existing = hydrateBundleState(localStorage, { active: counters, retained: trash, scripts, customizations: superSettings.counterCustomizations || {} }); if (!existing.active.some((item: any) => String(item.id) === destinationId)) throw new Error('The accepted local copy is missing from this device.'); clearCopyAcceptanceJournal(localStorage); return; }
    if (response.state !== 'Pending' || response.mode !== 'local') throw new Error('The copy acceptance response is not a recoverable Local delivery.');
    const latest = hydrateBundleState(localStorage, { active: counters, retained: trash, scripts, customizations: superSettings.counterCustomizations || {} }); const next = commitLocalCopyAtomically(localStorage, latest, buildLocalCopyBundle(response, { ...journal, destinationId }), { ...journal, destinationId }); setCounters(next.active); setScripts(next.scripts); setSuperSettings((current: any) => ({ ...current, counterCustomizations: next.customizations })); await copySharing.finalizeLocalCounter(share.id, operationId, destinationId, response.deliveryToken); clearCopyAcceptanceJournal(localStorage);
  };
  const denyCounterCopy = (share: any) => copySharing.declineCounter(share.id);
  useEffect(() => { if (!session?.user?.id) return; const recover = () => { const journal = readCopyAcceptanceJournal(localStorage); if (journal) void acceptCounterCopy({ id: journal.requestId }, journal).catch(() => setSyncStatus('Error')); }; const timer = window.setTimeout(recover, 250); window.addEventListener('online', recover); window.addEventListener('focus', recover); return () => { window.clearTimeout(timer); window.removeEventListener('online', recover); window.removeEventListener('focus', recover); }; }, [session?.user?.id, copySharing.incoming]);
  return { acceptCounterCopy, denyCounterCopy };
}
