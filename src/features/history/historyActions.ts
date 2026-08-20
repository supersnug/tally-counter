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
import type { AnyRecord } from "../counters/model";

export function deleteHistoryForCounter(history: AnyRecord[], redo: AnyRecord[], branches: AnyRecord, counterId: string) {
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
  return { history: [] as AnyRecord[], redo: [] as AnyRecord[], branches: {} as AnyRecord };
}

/** Collision restores get a new identity, but their history remains factual. */
export function relinkHistoryBundle(history: AnyRecord[], oldId: string, newId: string) {
  return history.map((entry) => String(entry.bundleId || entry.id) === String(oldId)
    ? { ...entry, bundleId: String(newId) }
    : entry);
}
