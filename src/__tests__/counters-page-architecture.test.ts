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
 *
 * Tally is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU Affero General Public License for more details.
 */
import { describe, expect, it } from 'vitest';
// @ts-expect-error Vitest supplies Node's test runtime even when app types omit Node globals.
import { existsSync, readFileSync } from 'node:fs';
// @ts-expect-error Vitest supplies Node's test runtime even when app types omit Node globals.
import { resolve } from 'node:path';
declare const process: { cwd: () => string };
import { COUNTERS_PAGE_ORGANIZATION_RESPONSIBILITIES } from '../pages/useCountersPageOrganization';
import { COUNTERS_PAGE_LIFECYCLE_RESPONSIBILITIES, COUNTERS_PAGE_EDITOR_RESPONSIBILITIES } from '../pages/countersPageCounters';
import { COUNTERS_PAGE_COPY_RESPONSIBILITIES, COUNTERS_PAGE_SYNC_RESPONSIBILITIES } from '../pages/countersPageOnline';
import { COUNTERS_PAGE_BACKUP_RESPONSIBILITIES } from '../pages/countersPageData';
import { COUNTERS_PAGE_ASSEMBLY_RESPONSIBILITIES } from '../pages/CountersPage';
import { ACTIVITY_STORAGE_KEYS, persistedBundleKey } from '../pages/countersPageData';

describe('CountersPage responsibility boundaries', () => {
  const pageRoot = resolve(process.cwd(), 'src/pages');

  it('keeps the cohesive module map wired and retires superseded seams', () => {
    for (const file of ['countersPageActivity.ts', 'countersPageData.ts', 'countersPageCounters.ts', 'countersPageOnline.ts']) {
      expect(existsSync(resolve(pageRoot, file))).toBe(true);
    }
    for (const file of ['CountersPageComposition.tsx', 'CountersPageHeader.tsx', 'CountersPageOverlays.tsx', 'CountersPageWorkspaceContent.tsx', 'CountersPageCounterCard.tsx', 'countersPageWorkflows.ts', 'useCountersPageActivityController.ts']) {
      expect(existsSync(resolve(pageRoot, file))).toBe(false);
    }
  });

  it('keeps the view presentation-only and the entry as the assembly seam', () => {
    const view = readFileSync(resolve(pageRoot, 'CountersPageView.tsx'), 'utf8');
    const entry = readFileSync(resolve(pageRoot, 'CountersPage.tsx'), 'utf8');
    expect(view).not.toMatch(/use(State|Effect|Ref)\s*\(/);
    expect(view).not.toMatch(/from ['"]\.\/useCountersPage|from ['"]\.\/useBundlePersistence/);
    expect(entry).toContain('CountersPageView');
    expect(entry).toContain('useCountersPageActivityController');
    expect(entry).toContain('useCountersPageSyncAccountController');
    expect(entry).not.toMatch(/CounterCard|renderCounter/);
    expect(entry).toContain('CountersPageWorkspace');
    expect(entry).toMatch(/useCountersPageBackupController\(\{[^}]*workspace/);
    expect(entry).toMatch(/useCountersPageLifecycleController\(\{[^}]*workspace/);
    expect(entry).toMatch(/useCountersPageSyncAccountController\(\{[^}]*workspace/);
    expect(entry).toMatch(/useCountersPageCopyController\(\{[^}]*workspace/);
    expect(entry).toMatch(/useCountersPageShutdown\(\{\s*workspace/);
    expect(entry).toMatch(/state: \{[^}]*workspace[,}]/);
    expect(entry).not.toMatch(/state: \{[^}]*\b(counters|trash|folders|preferences|superSettings|scripts|workspaceSnapshot),/);
    expect(view).toContain('const { counters, trash, folders, preferences, superSettings, scripts } = state.workspace');
    expect(view).not.toMatch(/const\s*\{[^}]*\brenderCounter\b[^}]*\}\s*=\s*state(?:\.workspace)?\b/);
    expect(view).toMatch(/const\s+renderCounterCard\s*=\s*\(/);
    expect(view).not.toMatch(/const \{[^}]*\b(counters|trash|folders|preferences|superSettings|scripts|workspaceSnapshot),[^}]*\} = state;/);
    expect(entry).not.toMatch(/useCountersPage(?:Backup|Lifecycle|SyncAccount|Copy)Controller\(\{[^}]*counters,\s*trash/);
    expect(existsSync(resolve(pageRoot, 'CountersPageTypes.ts'))).toBe(false);
    expect(view).toContain('state: Record<string, any>');
    expect(view).toContain('actions: Record<string, any>');
    expect(view).toContain('services: Record<string, any>');
  });

  it('wires focused controllers for persistence, shutdown, activity, and organization', () => {
    expect(COUNTERS_PAGE_ORGANIZATION_RESPONSIBILITIES).toEqual([
      'search-and-filter', 'folder-navigation', 'folder-lifecycle', 'counter-placement',
    ]);
    expect(COUNTERS_PAGE_BACKUP_RESPONSIBILITIES).toContain('atomic-commit');
    expect(COUNTERS_PAGE_LIFECYCLE_RESPONSIBILITIES).toContain('restore');
    expect(COUNTERS_PAGE_COPY_RESPONSIBILITIES).toContain('recovery');
    expect(COUNTERS_PAGE_EDITOR_RESPONSIBILITIES).toContain('super-customization');
    expect(COUNTERS_PAGE_SYNC_RESPONSIBILITIES).toContain('conflict-resolution');
  });

  it('does not reintroduce inline folder lifecycle workflows', () => {
    expect(COUNTERS_PAGE_ORGANIZATION_RESPONSIBILITIES).not.toContain('rendering');
  });

  it('keeps live account synchronization behind the enabled controller', () => {
    expect(COUNTERS_PAGE_SYNC_RESPONSIBILITIES).toEqual([
      'auth-session', 'journal-replay', 'cloud-load', 'conflict-resolution', 'queued-upload',
    ]);
  });

  it('keeps presentation and storage boundaries explicit', () => {
    expect(COUNTERS_PAGE_ASSEMBLY_RESPONSIBILITIES).toContain('presentation-view');
    expect(ACTIVITY_STORAGE_KEYS.history).toBe('tally-history');
    expect(persistedBundleKey).toBe('tally-counter-bundle');
  });

  it('keeps the page as a composition-only assembly seam', () => {
    expect(COUNTERS_PAGE_ASSEMBLY_RESPONSIBILITIES).toEqual(expect.arrayContaining([
      'state-and-controller-assembly', 'presentation-view', 'enabled-sync-controller',
    ]));
  });
});
