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
import { BUNDLE_STORAGE_KEY, hydrateBundleState } from "../features/counters/bundle";
import { useCallback } from 'react';
import { recoverStorageTransaction } from '../features/settings/backupImport';
import { commitImportPlan, createImportPlan, prepareImport, workspaceDigest } from '../features/settings/backupImport';
import { appendJournal, stampJournalEntry } from '../features/settings/sync';
import { normalizePreferences } from '../features/settings/preferences';
import type { AnyRecord } from '../features/counters/model';
import { useEffect } from 'react';
import { guardedAtomicWrite } from '../shared/persistence/guardedStorage';

type RecordReader = (key: string) => any[];
type RawReader = (key: string) => string | null;

/** Reads the aggregate before CountersPage renders, quarantining malformed records. */
export function readPersistedActiveCounters(storage: Storage, fallback: any[], readRecords: RecordReader, readRaw: RawReader) {
  const readMap = (key: string) => {
    try {
      const value = JSON.parse(readRaw(key) || "{}");
      return value && typeof value === "object" && !Array.isArray(value) ? value : {};
    } catch {
      return {};
    }
  };
  return hydrateBundleState(storage, {
    active: fallback,
    retained: readRecords("tally-trash"),
    scripts: readMap("tally-scripts"),
    customizations: readMap("tally-counter-customizations"),
  }).active;
}

export const persistedBundleKey = BUNDLE_STORAGE_KEY;

export const UNAVAILABLE_STORAGE = {
  getItem: () => null,
  setItem: () => { throw new Error('Browser storage recovery is pending.'); },
  removeItem: () => { throw new Error('Browser storage recovery is pending.'); },
  clear: () => { throw new Error('Browser storage recovery is pending.'); },
  key: () => null,
  get length() { return 0; },
} as unknown as Storage;

export const ACTIVITY_STORAGE_KEYS = {
  history: 'tally-history',
  redo: 'tally-redo',
  branches: 'tally-undo-branches',
  quarantine: 'tally-history-quarantine',
} as const;

export const STORAGE_RECOVERY_MESSAGE = 'Browser storage is unavailable; counting continues in memory. Retry recovery when storage is available.';


export function useCountersPageRecoveryController({ setStorageReady, setOrganizationNotice, message }: any) {
  return useCallback(() => {
    const result = recoverStorageTransaction(window.localStorage);
    if (result.ok) {
      setStorageReady(true);
      setOrganizationNotice('');
    } else {
      setOrganizationNotice(message);
    }
  }, [setStorageReady, setOrganizationNotice, message]);
}


export const COUNTERS_PAGE_BACKUP_RESPONSIBILITIES = ['validation', 'preview-plan', 'atomic-commit', 'stopped-script-import'] as const;

export function useCountersPageBackupController({ localStorage, counters, trash, folders, preferences, superSettings, scripts, session, sessionGeneration, syncRevision, stopScript, waitForScripts, setSyncStatus, setCounters, setTrash, setFolders, setScripts, setSuperSettings, setPreferences }: any) {
  const importBackup = async (data: AnyRecord, scopeOrOptions: string | AnyRecord, maybeOptions: AnyRecord = {}) => {
    const scope = typeof scopeOrOptions === 'string' ? data.scope : data.scope;
    const options = typeof scopeOrOptions === 'string' ? maybeOptions : scopeOrOptions || {};
    const current = { counters, trash, folders, preferences, superSettings, scripts, revision: workspaceDigest({ counters, trash, folders, preferences, superSettings, scripts }) };
    const imported = (data.candidate ? data : prepareImport(data, scope, current.revision)) as any;
    const plan = createImportPlan(current, imported, options);
    for (const id of plan.affectedInvocationIds) stopScript(id);
    await waitForScripts(plan.affectedInvocationIds);
    const durable = commitImportPlan(localStorage, plan);
    if (!durable.ok) throw new Error('Backup could not be saved; your current workspace was retained.');
    const next = plan.state;
    try {
      const upload = { counters: next.counters, trash: next.trash, folders: next.folders, preferences: next.preferences, superSettings: next.superSettings, scripts: next.scripts };
      appendJournal(localStorage, stampJournalEntry({ operationId: crypto.randomUUID(), scope, digest: workspaceDigest(upload) }, session?.user?.id || null, sessionGeneration.current, syncRevision.current, workspaceDigest(upload), upload));
    } catch { setSyncStatus('Error'); }
    setCounters(next.counters); setFolders(next.folders); setTrash(next.trash); setScripts(next.scripts); setSuperSettings(next.superSettings); setPreferences(normalizePreferences(next.preferences));
    return true;
  };
  return { importBackup };
}


export function useBundlePersistence({ storage, hydrated, counters, trash, scripts, customizations, folders, preferences, workspace, onError }) {
  useEffect(() => {
    if (!hydrated) return;
    const next = {
      'tally-counter-bundle': JSON.stringify({ version: 1, state: { active: counters, retained: trash, scripts, customizations } }),
      'tally-counters': JSON.stringify(counters),
      'tally-trash': JSON.stringify(trash),
      'tally-scripts': JSON.stringify(scripts),
      'tally-counter-customizations': JSON.stringify(customizations),
      'tally-folders': JSON.stringify(folders),
      'tally-preferences': JSON.stringify(preferences),
      'tally-super': JSON.stringify(workspace),
    };
    const previous = Object.keys(next).map((key) => [key, storage.getItem(key)] as [string, string | null]);
    const result = guardedAtomicWrite(storage, Object.entries(next), previous);
    if (!result.ok) onError();
  }, [storage, hydrated, counters, trash, scripts, customizations, folders, preferences, workspace, onError]);
}
