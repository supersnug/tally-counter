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
import { guardedAtomicWrite } from '../shared/persistence/guardedStorage';
import { applyCounterCommand, type CounterCommand } from '../features/counters/operations';
import type { AnyRecord } from '../features/counters/model';
import { deleteAllHistory, deleteHistoryForCounter } from '../features/history/historyActions';

type ActivityState = {
  history: Record<string, unknown>[];
  redo: Record<string, unknown>[];
  branches: Record<string, unknown>;
  quarantine?: Record<string, unknown>[];
};

export function createActivityCommitter({ storage, durable, getQuarantine, setHistory, setRedo, setBranches, setQuarantine, setStatus }: {
  storage: Storage;
  durable: { current: Record<string, string | null> };
  getQuarantine: () => Record<string, unknown>[];
  setHistory: (value: Record<string, unknown>[]) => void;
  setRedo: (value: Record<string, unknown>[]) => void;
  setBranches: (value: Record<string, unknown>) => void;
  setQuarantine: (value: Record<string, unknown>[]) => void;
  setStatus: (value: string) => void;
}) {
  return (next: ActivityState) => {
    const durableNext = {
      history: JSON.stringify(next.history),
      redo: JSON.stringify(next.redo),
      branches: JSON.stringify(next.branches),
      quarantine: JSON.stringify(next.quarantine ?? getQuarantine()),
    };
    const previous = Object.entries(durable.current).map(([key, value]) => [`tally-${key === 'branches' ? 'undo-branches' : key}`, value] as [string, string | null]);
    const result = guardedAtomicWrite(storage, Object.entries(durableNext).map(([key, value]) => [`tally-${key === 'branches' ? 'undo-branches' : key}`, value] as [string, string]), previous);
    if (!result.ok) {
      setStatus('Unsaved activity changes — retry available');
      return false;
    }
    durable.current = durableNext;
    setHistory(next.history); setRedo(next.redo); setBranches(next.branches);
    if (next.quarantine) setQuarantine(next.quarantine);
    setStatus('Saved locally');
    return true;
  };
}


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


type SetState<T> = (value: T | ((current: T) => T)) => void;

export function useCountersPageActivityController({
  counters, history, sessionStartedAt, redoStack, countersForHistory, setCounters, setHistory, setSessionLedger, setRedoStack, setUndoBranches, undoBranches,
  setHistoryQuarantine,
}: {
  counters: AnyRecord[];
  setCounters: SetState<AnyRecord[]>;
  setHistory: SetState<AnyRecord[]>;
  setSessionLedger: SetState<AnyRecord[]>;
  setRedoStack: SetState<AnyRecord[]>;
  setUndoBranches: SetState<AnyRecord>;
  undoBranches: AnyRecord;
  history?: AnyRecord[];
  redoStack?: AnyRecord[];
  sessionStartedAt?: { current: number };
  countersForHistory?: AnyRecord[];
  setHistoryQuarantine?: SetState<AnyRecord[]>;
}) {
  const setValue = (id: string | number, requested: number, kind = 'direct value entry') => {
    const counter = counters.find((item) => String(item.id) === String(id));
    if (!counter) return;
    const command: CounterCommand = kind === 'positive control' ? { type: 'positive' } : kind === 'negative control' ? { type: 'negative' } : kind === 'reset' ? { type: 'reset' } : { type: 'set', value: requested };
    const result = applyCounterCommand(counter, command);
    if (result.status !== 'accepted') return;
    const transition = { ...result.transition, name: counter.name };
    setRedoStack((current) => current.filter((entry) => String(entry.id) !== String(id)));
    if (kind !== 'undo' && kind !== 'redo') setUndoBranches((branches) => ({ ...branches, [String(id)]: { undo: [...(branches[String(id)]?.undo || []), transition], redo: [] } }));
    setHistory((log) => [...log, transition]);
    setSessionLedger((ledger) => [...ledger, transition]);
    setCounters((items) => items.map((item) => String(item.id) === String(id) ? result.counter : item));
  };
  const change = (id: string | number, amount: number) => {
    const counter = counters.find((item) => String(item.id) === String(id));
    if (counter) setValue(id, Number(counter.value) + amount, amount > 0 ? 'positive control' : 'negative control');
  };
  const reset = (id: string | number) => {
    const counter = counters.find((item) => String(item.id) === String(id));
    if (counter) setValue(id, Number(counter.start), 'reset');
  };
  const applyHistoryAction = (counterId: string | null, mode: 'undo' | 'redo') => {
    const entry = selectHistoryCandidate(undoBranches as Record<string, { undo?: AnyRecord[]; redo?: AnyRecord[] }>, counters, counterId, mode);
    if (!entry) return;
    const counter = counters.find((item) => String(item.id) === String(entry.id));
    if (!counter) return;
    const result = applyCounterCommand(counter, { type: 'set', value: mode === 'undo' ? entry.from : entry.to });
    if (result.status !== 'accepted') return;
    const transition = { ...result.transition, kind: mode, name: counter.name, anchorEventId: entry.eventId };
    setCounters((items) => items.map((item) => String(item.id) === String(entry.id) ? result.counter : item));
    setHistory((log) => [...log, transition]);
    setSessionLedger((ledger) => [...ledger, transition]);
    setUndoBranches((branches) => {
      const branch = branches[String(entry.id)] || { undo: [], redo: [] };
      return { ...branches, [String(entry.id)]: mode === 'undo' ? { undo: branch.undo.filter((item) => item.eventId !== entry.eventId), redo: [...branch.redo, entry] } : { undo: [...branch.undo, entry], redo: branch.redo.filter((item) => item.eventId !== entry.eventId) } };
    });
    setRedoStack((stack) => mode === 'undo' ? [...stack.filter((item) => String(item.id) !== String(entry.id)), entry] : stack.filter((item) => item !== entry));
  };
  const commitActivityState = (next: { history: AnyRecord[]; redo: AnyRecord[]; branches: AnyRecord; quarantine?: AnyRecord[] }) => {
    setHistory(next.history); setRedoStack(next.redo); setUndoBranches(next.branches);
    if (next.quarantine && setHistoryQuarantine) setHistoryQuarantine(next.quarantine);
  };
  const clearHistory = (selectedId: string) => commitActivityState(deleteHistoryForCounter(history || [], redoStack || [], undoBranches, selectedId));
  const clearAllHistory = () => commitActivityState(deleteAllHistory());
  const sessionHistory = (history || []).filter((entry) => !sessionStartedAt || entry.time >= sessionStartedAt.current);
  return { setValue, change, reset, undoLatest: (id: string | null = null) => applyHistoryAction(id, 'undo'), redoLatest: (id: string | null = null) => applyHistoryAction(id, 'redo'), commitActivityState, clearHistory, clearAllHistory, sessionHistory };
}
