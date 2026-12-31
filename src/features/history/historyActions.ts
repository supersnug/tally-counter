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
export type HistoryRecord = Record<string, unknown>;

export function deleteHistoryForCounter(history: HistoryRecord[], redo: HistoryRecord[], branches: Record<string, HistoryRecord>, counterId: string) {
  const id = String(counterId);
  const nextBranches = { ...branches };
  delete nextBranches[id];
  return {
    history: history.filter((entry) => String(entry.id) !== id),
    redo: redo.filter((entry) => String(entry.id) !== id),
    branches: nextBranches,
  };
}

export function deleteAllHistory() {
  return { history: [] as HistoryRecord[], redo: [] as HistoryRecord[], branches: {} as Record<string, HistoryRecord> };
}

/** Collision restores get a new identity, but their history remains factual. */
export function relinkHistoryBundle(history: HistoryRecord[], oldId: string, newId: string, retainedOnly = false) {
  return history.map((entry) => String(entry.bundleId || entry.id) === String(oldId)
    && (!retainedOnly || entry.retained === true)
    ? { ...entry, bundleId: String(newId) }
    : entry);
}
