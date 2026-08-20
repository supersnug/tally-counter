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
export type PersistedId = string | number;
export type PersistedRecord = Record<string, unknown>;
export type PersistedCounter = PersistedRecord & {
  id?: PersistedId;
  name?: string;
  value?: number;
  start?: number;
  plusStep?: number;
  minusStep?: number;
  goals?: number[];
  goalDirection?: 'more' | 'less';
  min?: number | null;
  max?: number | null;
  color?: string;
  folderId?: string | null;
  localOnly?: boolean;
  deletedAt?: number;
  retainedUntil?: number;
};
export type PersistedScript = PersistedRecord & { source: string; language?: string; enabled?: boolean };
export type PersistedScripts = Record<string, PersistedScript>;
export type PersistedPreferences = PersistedRecord;
export type PersistedSuperSettings = PersistedRecord & {
  uiCustomizations?: PersistedRecord;
  counterCustomizations?: Record<string, PersistedRecord>;
};
