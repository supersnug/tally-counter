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
import { useState } from 'react';
import { getGoals, sanitize, type AnyRecord } from '../features/counters/model';
import { applyCounterCommand, applyLimitEdit, appendActivityEntry, applyScriptProposal, validateScriptRecord } from '../features/counters/operations';
import { enterTrash, permanentDelete, persistBundleState, restoreBundle } from '../features/counters/bundle';
import { relinkHistoryBundle } from '../features/history/historyActions';
import { runTallyScript } from '../features/scripting/tallyscript';
import { counterSaveTransitions } from './countersPageActivity';

export const COUNTERS_PAGE_EDITOR_RESPONSIBILITIES = ['patch', 'save', 'edit', 'create', 'super-customization'] as const;

export function useCountersPageEditorController({ counters, trash, editingTrash, preferences, currentFolder, setCounters, setTrash, setEditing, setEditingTrash, setHistory, setSessionLedger, setRedoStack, setSuperSettings }: any) {
  const patchCounter = (id: string | number, changes: AnyRecord) => setCounters((items: AnyRecord[]) => items.map((counter) => String(counter.id) === String(id) ? sanitize({ ...counter, ...changes }) : counter));
  const save = async (draft: AnyRecord) => { const existing = (editingTrash ? trash : counters).find((counter: AnyRecord) => String(counter.id) === String(draft.id)); const clean = sanitize(draft); const limitResult = existing && (String(existing.min) !== String(draft.min) || String(existing.max) !== String(draft.max)) ? applyLimitEdit(existing, draft.min, draft.max) : null; if (limitResult?.status === 'rejected') return; if (editingTrash) { setTrash((items: AnyRecord[]) => items.map((counter) => counter.id === clean.id ? { ...clean, deletedAt: counter.deletedAt } : counter)); if (limitResult?.status === 'accepted') setHistory((log: AnyRecord[]) => appendActivityEntry(log, { ...limitResult.transition, name: clean.name, retained: true })); } else { const transitions = counterSaveTransitions(existing, clean, limitResult?.status === 'accepted' ? limitResult.transition as any : undefined); if (transitions.history.length) { setRedoStack((stack: AnyRecord[]) => stack.filter((entry) => String(entry.id) !== String(clean.id))); setHistory((log: AnyRecord[]) => appendActivityEntry(log, transitions.history[0])); setSessionLedger((ledger: AnyRecord[]) => [...ledger, ...transitions.session]); } setCounters((items: AnyRecord[]) => items.some((counter) => counter.id === clean.id) ? items.map((counter) => counter.id === clean.id ? clean : counter) : [...items, clean]); } setEditing(null); setEditingTrash(false); };
  const edit = (counter: AnyRecord, inTrash = false) => { setEditingTrash(inTrash); setEditing({ ...counter, goals: getGoals(counter), goalDirection: counter.goalDirection || (counter.goal < counter.start ? 'less' : 'more') }); };
  const create = () => { setEditingTrash(false); setEditing({ id: Date.now(), name: '', value: 0, start: 0, plusStep: 1, minusStep: 1, goals: [], goalDirection: 'more', min: '', max: '', color: preferences.defaultColor, localOnly: false, folderId: currentFolder, tags: [] }); };
  const removeSuperItem = (id: string) => setSuperSettings((current: AnyRecord) => ({ ...current, uiCustomizations: { ...current.uiCustomizations, items: (current.uiCustomizations.items || []).filter((item: AnyRecord) => item.id !== id) } }));
  const updateSuperItem = (id: string, changes: AnyRecord) => setSuperSettings((current: AnyRecord) => ({ ...current, uiCustomizations: { ...current.uiCustomizations, items: (current.uiCustomizations.items || []).map((item: AnyRecord) => item.id === id ? { ...item, ...changes } : item) } }));
  return { patchCounter, save, edit, create, removeSuperItem, updateSuperItem };
}



export const COUNTERS_PAGE_LIFECYCLE_RESPONSIBILITIES = ['trash', 'restore', 'permanent-delete', 'retained-counting'] as const;

export function useCountersPageLifecycleController({ localStorage, workspace, setCounters, setTrash, setScripts, setSuperSettings, setHistory, stopScript }: any) {
  const { counters, trash, scripts, superSettings, preferences } = workspace;
  const [pendingPermanentDelete, setPendingPermanentDelete] = useState<AnyRecord | null>(null);
  const commitBundleState = (next: { active: AnyRecord[]; retained: AnyRecord[]; scripts: AnyRecord; customizations: AnyRecord }) => { persistBundleState(localStorage, next); setCounters(next.active); setTrash(next.retained); setScripts(next.scripts); setSuperSettings((current: AnyRecord) => ({ ...current, counterCustomizations: next.customizations })); };
  const removeCounter = (counter: AnyRecord) => {
    if (!preferences.trashEnabled) { setPendingPermanentDelete(counter); return false; }
    stopScript(counter.id); const id = String(counter.id); const retained = enterTrash({ ...counter, script: scripts[id], customization: superSettings.counterCustomizations?.[id] });
    commitBundleState({ active: counters.filter((item) => String(item.id) !== id), retained: [retained, ...trash.filter((item) => String(item.id) !== id)], scripts: Object.fromEntries(Object.entries(scripts).filter(([key]) => key !== id)), customizations: Object.fromEntries(Object.entries(superSettings.counterCustomizations || {}).filter(([key]) => key !== id)) });
    return true;
  };
  const restoreCounter = (counter: AnyRecord) => {
    stopScript(counter.id); const { counter: restored } = restoreBundle(counters, counter); const oldId = String(counter.id); const newId = String((restored as AnyRecord).id); const nextScripts = { ...scripts }; const linkedScript = counter.script || scripts[oldId]; delete nextScripts[oldId]; if (linkedScript) nextScripts[newId] = { ...linkedScript, enabled: false }; const nextCustomizations = { ...(superSettings.counterCustomizations || {}) }; const linkedCustomization = counter.customization || nextCustomizations[oldId]; delete nextCustomizations[oldId]; if (linkedCustomization) nextCustomizations[newId] = linkedCustomization;
    const restoredCore = { ...(restored as AnyRecord) }; delete restoredCore.script; delete restoredCore.customization; if (newId !== oldId) setHistory((current: AnyRecord[]) => relinkHistoryBundle(current, oldId, newId, true)); commitBundleState({ active: [...counters, restoredCore], retained: trash.filter((item) => String(item.id) !== oldId), scripts: nextScripts, customizations: nextCustomizations });
  };
  const permanentlyDeleteTrashCounters = (deletedCounters: AnyRecord[]) => { const ids = new Set(deletedCounters.map((counter) => String(counter.id))); deletedCounters.forEach((counter) => stopScript(counter.id)); commitBundleState({ active: counters, retained: permanentDelete(trash, ids), scripts: Object.fromEntries(Object.entries(scripts).filter(([id]) => !ids.has(String(id)))), customizations: Object.fromEntries(Object.entries(superSettings.counterCustomizations || {}).filter(([id]) => !ids.has(String(id)))) }); };
  const permanentlyDeleteActiveCounter = (counter: AnyRecord) => { const id = String(counter.id); stopScript(id); commitBundleState({ active: counters.filter((item) => String(item.id) !== id), retained: trash, scripts: Object.fromEntries(Object.entries(scripts).filter(([key]) => key !== id)), customizations: Object.fromEntries(Object.entries(superSettings.counterCustomizations || {}).filter(([key]) => key !== id)) }); };
  const changeTrash = (id: string | number, amount: number) => { const counter = trash.find((item) => String(item.id) === String(id)); if (!counter) return; const result = applyCounterCommand(counter, amount > 0 ? { type: 'positive' } : { type: 'negative' }); if (result.status !== 'accepted') return; setTrash((items: AnyRecord[]) => items.map((item) => String(item.id) === String(id) ? { ...result.counter, deletedAt: item.deletedAt } : item)); setHistory((log: AnyRecord[]) => appendActivityEntry(log, { ...result.transition, name: counter.name, retained: true })); };
  const cancelPermanentDelete = () => setPendingPermanentDelete(null);
  const confirmPermanentDelete = () => { if (!pendingPermanentDelete) return; permanentlyDeleteActiveCounter(pendingPermanentDelete); setPendingPermanentDelete(null); };
  return { commitBundleState, removeCounter, restoreCounter, permanentlyDeleteTrashCounters, permanentlyDeleteActiveCounter, changeTrash, pendingPermanentDelete, cancelPermanentDelete, confirmPermanentDelete };
}



type SetState<T> = (value: T | ((current: T) => T)) => void;

export function useCountersPageScriptingController({ countersRef, trashRef, superSettingsRef, scripts, setScripts, executions, setRunningScripts, setScriptErrors, setCounters, setTrash, setSuperSettings, setHistory, setSessionLedger, setRedoStack, setUndoBranches }: any) {
  const saveScript = (id: string | number, changes: AnyRecord) => setScripts((current: AnyRecord) => ({ ...current, [String(id)]: { language: 'tallyscript', source: '', ...current[String(id)], ...validateScriptRecord({ language: changes.language || current[String(id)]?.language || 'tallyscript', source: changes.source ?? (current[String(id)]?.source || '') }), ...changes, enabled: false } }));
  const stopScript = (id: string | number, disable = true) => {
    const key = String(id); executions.current.stop(key);
    setRunningScripts((current: Set<string>) => { const next = new Set(current); next.delete(key); return next; });
    if (disable) saveScript(id, { enabled: false });
  };
  const executeScript = (counter: AnyRecord, source: string, language: string, inTrash = false) => {
    const key = String(counter.id); const customization = superSettingsRef.current.counterCustomizations?.[key] || {};
    if (executions.current.active.has(key)) { setScriptErrors((current: AnyRecord) => ({ ...current, [key]: 'A script is already running for this counter.' })); return { background: false, rejected: true }; }
    setScriptErrors((current: AnyRecord) => ({ ...current, [key]: '' }));
    const invocation = executions.current.start(key); if (!invocation) return { background: false, rejected: true }; const controller = invocation.controller;
    setRunningScripts((current: Set<string>) => new Set(current).add(key));
    const onProposal = async (proposal: AnyRecord) => {
      if (!executions.current.isCurrent(invocation)) throw new Error('Stale script invocation.');
      const current = (inTrash ? trashRef.current : countersRef.current).find((item: AnyRecord) => String(item.id) === key) || counter;
      const result = applyScriptProposal(current, { ...proposal, value: proposal.value ?? proposal.args?.[0] } as any, invocation.id, superSettingsRef.current.counterCustomizations?.[key] || {});
      if (result.status === 'rejected') throw new Error(result.reason);
      if (result.status === 'accepted') {
        if (inTrash) { trashRef.current = trashRef.current.map((item: AnyRecord) => String(item.id) === key ? { ...result.counter, deletedAt: item.deletedAt } : item); setTrash(trashRef.current); }
        else { countersRef.current = countersRef.current.map((item: AnyRecord) => String(item.id) === key ? result.counter : item); setCounters(countersRef.current); }
        if (result.customization) { superSettingsRef.current = { ...superSettingsRef.current, counterCustomizations: { ...superSettingsRef.current.counterCustomizations, [key]: result.customization } }; setSuperSettings(superSettingsRef.current); }
        if (result.transition) { setHistory((log: AnyRecord[]) => appendActivityEntry(log, result.transition)); if (!inTrash) { setSessionLedger((log: AnyRecord[]) => [...log, result.transition]); setRedoStack((stack: AnyRecord[]) => stack.filter((entry) => String(entry.id) !== key)); setUndoBranches((branches: AnyRecord) => ({ ...branches, [key]: { undo: [...(branches[key]?.undo || []), result.transition], redo: [] } })); } }
      }
      return { counter: result.counter, customization: result.customization || superSettingsRef.current.counterCustomizations?.[key] || {} };
    };
    const options = { signal: controller.signal, onProposal, invocationId: invocation.id, counterId: counter.id, authority: (inTrash ? 'retained' : 'personal') as 'retained' | 'personal' };
    const execution = language === 'javascript' ? import('../features/scripting/javascript').then(({ runJavaScript }) => runJavaScript(source, countersRef.current.find((item: AnyRecord) => String(item.id) === key) || counter, superSettingsRef.current.counterCustomizations?.[key] || customization, options)) : runTallyScript(source, countersRef.current.find((item: AnyRecord) => String(item.id) === key) || counter, superSettingsRef.current.counterCustomizations?.[key] || customization, options);
    void execution.catch((error) => { if (!controller.signal.aborted) setScriptErrors((current: AnyRecord) => ({ ...current, [key]: error instanceof Error ? error.message : 'The script could not run.' })); }).finally(() => { executions.current.finish(invocation); if (!executions.current.isCurrent(invocation)) return; executions.current.stop(key); setRunningScripts((current: Set<string>) => { const next = new Set(current); next.delete(key); return next; }); if (!controller.signal.aborted) saveScript(key, { enabled: false }); });
    return { background: true };
  };
  return { saveScript, stopScript, executeScript };
}
