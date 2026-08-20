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
import type { AnyRecord } from '../features/counters/model';

export type CounterTransition = AnyRecord & {
  eventId: string;
  id: string | number;
  from: number;
  to: number;
  kind: string;
  time: number;
};

export type HistoryBranch = { undo?: AnyRecord[]; redo?: AnyRecord[] };

/** Selects one eligible per-counter candidate without coupling history policy to rendering. */
export function selectHistoryCandidate(
  branches: Record<string, HistoryBranch>,
  counters: AnyRecord[],
  counterId: string | null,
  direction: 'undo' | 'redo',
) : (AnyRecord & { id: string }) | undefined {
  const candidates = Object.entries(branches)
    .flatMap(([id, branch]) => (branch[direction] || []).map((entry) => ({ ...entry, id })))
    .filter((entry) => counters.some((counter) => String(counter.id) === String(entry.id)) && (counterId == null || String(entry.id) === String(counterId))) as (AnyRecord & { id: string })[];
  return candidates.sort((first, second) => Number(second.time) - Number(first.time))[0];
}

/**
 * Owns the page's value-history policy. Limit edits are already represented
 * by their clamp transition, so the editor's intermediate value is never
 * recorded as a second event.
 */
export function counterSaveTransitions(
  previous: AnyRecord | undefined,
  clean: AnyRecord,
  limitTransition: CounterTransition | undefined,
  now = Date.now(),
) {
  if (limitTransition) return { history: [{ ...limitTransition, name: clean.name }], session: [{ ...limitTransition, name: clean.name }] };
  if (!previous || previous.value === clean.value) return { history: [], session: [] };
  const transition: CounterTransition = {
    eventId: crypto.randomUUID(),
    bundleId: String(clean.bundleId || clean.id),
    counterId: clean.id,
    id: clean.id,
    name: clean.name,
    from: previous.value,
    to: clean.value,
    kind: 'direct value entry',
    time: now,
  };
  return { history: [transition], session: [transition] };
}
