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
/* Shared guarded mutation boundary for small browser journals. */
export function mutateJsonJournal<T extends Record<string, unknown>>(
  storage: Storage,
  key: string,
  mutate: (entries: T[]) => T[],
): T[] {
  const raw = storage.getItem(key);
  const parsed = raw == null ? [] : JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error(`${key} is malformed.`);
  const next = mutate(parsed as T[]);
  if (!Array.isArray(next)) throw new Error(`${key} mutation returned malformed data.`);
  storage.setItem(key, JSON.stringify(next));
  return next;
}
