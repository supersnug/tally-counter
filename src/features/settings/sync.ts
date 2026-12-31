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
import { eligibleCloudBundles } from "../counters/bundle";
import { COUNTER_SUPER_PARTS, sanitize } from "../counters/model";
import { validateFolders, type Folder } from "../counters/organization";
import { DEFAULT_PREFERENCES, normalizePreferences } from "./preferences";
import { mutateJsonJournal } from "../../shared/persistence/journal";
import type { PersistedCounter, PersistedPreferences, PersistedRecord, PersistedScript, PersistedScripts, PersistedSuperSettings } from "./persistedTypes";
import { validateSuperItem } from "../tally-super/validator";

type WorkspaceItem = PersistedRecord & { counterId?: string; folderId?: string };
type WorkspaceData = PersistedRecord & { items?: WorkspaceItem[] };

const WORKSPACE_ITEM_KEYS = new Set(["id", "type", "zone", "counterId", "folderId", "text", "label", "value", "statistic", "hidden", "x", "y", "rotation", "scaleX", "scaleY", "width", "height"]);
const CUSTOMIZATION_KEYS = new Set(["parts", "quickSettings"]);
const COUNTER_PART_KEYS = new Set(COUNTER_SUPER_PARTS.map(([key]) => key));
const QUICK_SETTING_ALIASES: Record<string, string> = { plusStep: "plusStep", minusStep: "minusStep", min: "min", max: "max", positiveStep: "plusStep", negativeStep: "minusStep", minimum: "min", maximum: "max", color: "color", goalDirection: "goalDirection" };
const PART_VALUE_KEYS = new Set(["hidden", "x", "y", "rotation", "scaleX", "scaleY", "width", "height"]);

function projectPart(partKey: string, value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Customization part is malformed.");
  const definition = COUNTER_SUPER_PARTS.find(([key]) => key === partKey);
  const projected: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (!PART_VALUE_KEYS.has(key)) throw new Error("Customization part property is unsupported.");
    if (key === "hidden" && typeof item !== "boolean") throw new Error("Customization hidden value is malformed.");
    if (key === "hidden" && item === true && !definition?.[2]) throw new Error("Required customization part cannot be hidden.");
    if (["x", "y", "rotation", "scaleX", "scaleY", "width", "height"].includes(key) && typeof item !== "number") throw new Error("Customization transform is malformed.");
    if (typeof item === "number" && !Number.isFinite(item)) throw new Error("Customization transform is malformed.");
    if ((key === "x" || key === "y") && (item < -120 || item > 120)) throw new Error("Customization position is out of bounds.");
    if (key === "rotation" && (item < -180 || item > 180)) throw new Error("Customization rotation is out of bounds.");
    if ((key === "scaleX" || key === "scaleY") && (item < 0.25 || item > 4)) throw new Error("Customization scale is out of bounds.");
    if ((key === "scaleX" || key === "scaleY") && definition?.[3]) throw new Error("Fixed customization part cannot scale.");
    if ((key === "width" || key === "height") && partKey !== "add" && partKey !== "subtract") throw new Error("Only add and subtract customization parts accept dimensions.");
    if ((key === "width" && (item < 70 || item > 280)) || (key === "height" && (item < 40 || item > 140))) throw new Error("Customization dimension is out of bounds.");
    projected[key] = item;
  }
  return projected;
}

function projectItem(raw: unknown, strict = false) {
  const result = validateSuperItem(raw);
  if (!result.ok) {
    if (strict) throw new Error(`Customization is malformed: ${"reason" in result ? result.reason : "schema"}.`);
    return null;
  }
  return Object.fromEntries(Object.entries(result.value).filter(([key]) => WORKSPACE_ITEM_KEYS.has(key)));
}

function projectCustomization(raw: unknown) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Customization is malformed.");
  const value = raw as Record<string, unknown>;
  const projected: Record<string, unknown> = {};
  if (Object.prototype.hasOwnProperty.call(value, "parts")) {
    if (!value.parts || typeof value.parts !== "object" || Array.isArray(value.parts)) throw new Error("Customization parts are malformed.");
    projected.parts = Object.fromEntries(Object.entries(value.parts).map(([key, part]) => {
      if (!COUNTER_PART_KEYS.has(key)) throw new Error("Customization part identity is unsupported.");
      return [key, projectPart(key, part)];
    }));
  }
  if (Object.prototype.hasOwnProperty.call(value, "quickSettings")) {
    if (!Array.isArray(value.quickSettings)) throw new Error("Customization quick settings are malformed.");
    if (value.quickSettings.some((key) => typeof key !== "string" || !QUICK_SETTING_ALIASES[key])) throw new Error("Customization quick setting is unsupported.");
    projected.quickSettings = [...new Set(value.quickSettings.map((key) => QUICK_SETTING_ALIASES[key as string]))];
  }
  return projected;
}

export const SYNC_STATES = ["Local-only", "Loading", "Saving", "Synchronized", "Conflict", "Error"] as const;
export type SyncState = (typeof SYNC_STATES)[number];

export function eligibleWorkspace(input: { counters: PersistedCounter[]; trash: PersistedCounter[]; folders: Folder[]; preferences: PersistedPreferences; superSettings: PersistedSuperSettings; scripts: PersistedScripts }) {
  const preferences = normalizePreferences(input.preferences);
  const eligibleCounterIds = new Set([
    ...input.counters.filter((counter) => !counter.localOnly).map((counter) => String(counter.id)),
    ...input.trash.filter((counter) => !counter.localOnly && preferences.syncTrash).map((counter) => String(counter.id)),
  ]);
  const sourceWorkspace = input.superSettings?.uiCustomizations as WorkspaceData | undefined;
  const workspace = sourceWorkspace && typeof sourceWorkspace === "object" && !Array.isArray(sourceWorkspace)
    ? {
        ...(typeof sourceWorkspace.theme === "string" ? { theme: sourceWorkspace.theme } : {}),
        ...(Array.isArray(sourceWorkspace.items)
           ? { items: sourceWorkspace.items.filter((item) => item && typeof item === "object" && (!item.counterId || eligibleCounterIds.has(String(item.counterId)))).map((item) => {
               const projectedItem = projectItem(item, true);
               const projected = Object.fromEntries(Object.entries(projectedItem));
              if (projected.id != null) projected.id = String(projected.id);
              if (projected.counterId != null) projected.counterId = String(projected.counterId);
              if (projected.folderId != null) projected.folderId = String(projected.folderId);
              delete projected.localOnly;
              return projected;
            }) }
          : {}),
      }
    : {};
  const scripts = Object.fromEntries(Object.entries(input.scripts || {})
    .filter(([id]) => eligibleCounterIds.has(id))
    .map(([id, value]: [string, PersistedScript]) => [id, {
      source: typeof value?.source === "string" ? value.source : "",
      ...(value?.language ? { language: value.language === "javascript" ? "javascript" : "tallyscript" } : {}),
      ...(value?.enabled != null ? { enabled: false } : {}),
    }]));
  const counterCustomizations = Object.fromEntries(Object.entries(input.superSettings?.counterCustomizations || {})
    .filter(([id]) => eligibleCounterIds.has(id))
    .map(([id, value]) => [id, projectCustomization(value)]));
  return {
    version: 1,
    counters: eligibleCloudBundles(input.counters, input.trash, preferences.syncTrash),
    folders: validateFolders(input.folders),
    preferences: { ...preferences },
    workspace,
    scripts,
    counterCustomizations,
  };
}
export const buildEligibleWorkspace = eligibleWorkspace;

/** Validate a complete remote projection before any page state is changed. */
export function validateCloudWorkspaceCandidate(data: any) {
  if (!data || typeof data !== "object" || !Array.isArray(data.counters) || !Array.isArray(data.folders) || !data.preferences || typeof data.preferences !== "object" || Array.isArray(data.preferences)) throw new Error("Cloud workspace is malformed.");
  if (data.tally_super != null && (typeof data.tally_super !== "object" || Array.isArray(data.tally_super))) throw new Error("Cloud customization section is malformed.");
  if (data.tally_super?.uiCustomizations != null && (typeof data.tally_super.uiCustomizations !== "object" || Array.isArray(data.tally_super.uiCustomizations))) throw new Error("Cloud workspace customization is malformed.");
  const preferenceChoices: Record<string, unknown> = { density: ["compact", "comfortable", "spacious"], columns: ["auto", "2", "3", "4"], numberSize: ["small", "standard", "large"], theme: ["light", "dark"] };
  for (const [key, choices] of Object.entries(preferenceChoices)) if (data.preferences[key] != null && !(choices as unknown[]).includes(data.preferences[key])) throw new Error("Cloud preferences are malformed.");
  for (const key of ["showBounds", "animations", "trashEnabled", "syncTrash"]) if (data.preferences[key] != null && typeof data.preferences[key] !== "boolean") throw new Error("Cloud preferences are malformed.");
  const counters = data.counters;
  const ids = new Set<string>();
  for (const counter of counters) {
    if (!counter || typeof counter !== "object" || counter.id == null || typeof counter.name !== "string" || !counter.name.trim() || !Number.isFinite(Number(counter.value)) || !Number.isFinite(Number(counter.start)) || (counter.plusStep != null && !Number.isFinite(Number(counter.plusStep))) || (counter.minusStep != null && !Number.isFinite(Number(counter.minusStep))) || !Array.isArray(counter.goals) || counter.goals.some((goal: unknown) => !Number.isFinite(Number(goal))) || (counter.goalDirection != null && !["more", "less"].includes(counter.goalDirection)) || (counter.min != null && !Number.isFinite(Number(counter.min))) || (counter.max != null && !Number.isFinite(Number(counter.max))) || (counter.color != null && (typeof counter.color !== "string" || !/^#[\da-f]{6}$/i.test(counter.color)))) throw new Error("Cloud counter record/link is malformed.");
    const id = String(counter.id); if (ids.has(id)) throw new Error("Cloud workspace contains duplicate counter identities."); ids.add(id);
  }
  for (const folder of data.folders) if (!folder || typeof folder !== "object" || folder.id == null || typeof folder.name !== "string" || !folder.name.trim()) throw new Error("Cloud folder record is malformed.");
  const folders = validateFolders(data.folders);
  const folderIds = new Set(folders.map((folder) => String(folder.id)));
  for (const counter of counters) if (counter.folderId != null && counter.folderId !== "" && !folderIds.has(String(counter.folderId))) throw new Error("Cloud counter folder reference is invalid.");
  const scripts = data.scripts || {};
  const customizations = data.tally_super?.counterCustomizations || {};
  // Before revisioned sync, the client uploaded all linked settings even when it omitted their counters.
  const legacy = data.revision === 0;
  for (const [name, records] of [["scripts", scripts], ["customizations", customizations]] as const) {
    if (!records || typeof records !== "object" || Array.isArray(records)) throw new Error(`Cloud ${name} section is malformed.`);
    for (const [id, record] of Object.entries(records)) {
      if (legacy && !ids.has(id)) continue;
      if (!ids.has(id) || !record || typeof record !== "object" || Array.isArray(record)) throw new Error(`Cloud ${name} link is invalid.`);
      if (name === "scripts" && (!(["tallyscript", "javascript"] as string[]).includes(String((record as any).language)) || typeof (record as any).source !== "string")) throw new Error("Cloud script record is malformed.");
    }
  }
  const candidate = { ...data, folders, counters: counters.map((counter: any) => sanitize({ ...counter })) };
  if (legacy) {
    candidate.scripts = Object.fromEntries(Object.entries(scripts).filter(([id]) => ids.has(id)));
    candidate.tally_super = {
      ...data.tally_super,
      counterCustomizations: Object.fromEntries(Object.entries(customizations).filter(([id]) => ids.has(id))),
    };
  }
  return candidate;
}

/** Compare the complete eligible projection, not just its counter array. */
export function eligibleWorkspaceDigest(value: unknown) {
  const canonicalize = (input: any): any => {
    if (Array.isArray(input)) return input.map(canonicalize);
    if (input && typeof input === "object") return Object.keys(input).sort().reduce((result, key) => ({ ...result, [key]: canonicalize(input[key]) }), {});
    return input;
  };
  return JSON.stringify(canonicalize(value));
}

export function eligibleWorkspacesDiffer(device: ReturnType<typeof eligibleWorkspace>, cloud: ReturnType<typeof eligibleWorkspace>) {
  return eligibleWorkspaceDigest(device) !== eligibleWorkspaceDigest(cloud);
}

/** Conflict discovery belongs to synchronization, not the workspace page renderer. */
export function shouldPresentWorkspaceConflict(
  device: ReturnType<typeof eligibleWorkspace>,
  cloud: ReturnType<typeof eligibleWorkspace>,
  authoritativeCopy = false,
) {
  const hasMaterialContent = (workspace: ReturnType<typeof eligibleWorkspace>) => {
    const preferencesDifferFromDefaults = Object.keys(workspace.preferences || {}).length > 0
      && eligibleWorkspaceDigest(workspace.preferences) !== eligibleWorkspaceDigest(DEFAULT_PREFERENCES);
    return workspace.counters.length > 0
      || workspace.folders.length > 0
      || Object.keys(workspace.scripts).length > 0
      || Object.keys(workspace.counterCustomizations).length > 0
      || Object.keys(workspace.workspace).some((key) => key !== "items" || (workspace.workspace as any).items?.length > 0)
      || preferencesDifferFromDefaults;
  };
  return !authoritativeCopy && hasMaterialContent(device) && hasMaterialContent(cloud) && eligibleWorkspacesDiffer(device, cloud);
}

export function splitEligibleRows(rows: PersistedRecord[]) {
  return {
    active: rows.filter((row) => !row?.deletedAt),
    retained: rows.filter((row) => Boolean(row?.deletedAt)),
  };
}

export function preserveLocalBrowserSections(candidate: PersistedRecord, localCounters: PersistedCounter[], localTrash: PersistedCounter[], localScripts: PersistedScripts, localWorkspace: PersistedRecord, localCustomizations: PersistedRecord = {}) {
  const localIds = new Set([...localCounters, ...localTrash].map((counter) => String(counter.id)));
  const workspace = localWorkspace as PersistedRecord;
  const localItems = Array.isArray(workspace.items)
    ? (workspace.items as PersistedRecord[]).filter((item) => item?.type === "counter" && localIds.has(String(item.counterId)))
    : [];
  const candidateWorkspace = candidate.workspace as PersistedRecord | undefined;
  const candidateItems = Array.isArray(candidateWorkspace?.items) ? candidateWorkspace.items as PersistedRecord[] : [];
  return {
    active: [...localCounters, ...splitEligibleRows((candidate.counters as PersistedRecord[]) || []).active],
    retained: [...localTrash, ...splitEligibleRows((candidate.counters as PersistedRecord[]) || []).retained],
    scripts: { ...(candidate.scripts as PersistedScripts), ...localScripts },
    customizations: { ...((candidate.counterCustomizations as PersistedRecord) || {}), ...localCustomizations },
    workspace: { ...candidateWorkspace, ...(localItems.length || candidateItems.length ? { items: [...candidateItems, ...localItems] } : {}) },
  };
}

/** Build the one RPC payload shared by discovery and Local conversion uploads. */
export function buildEligibleUpload(input: Parameters<typeof eligibleWorkspace>[0]) {
  const workspace = eligibleWorkspace(input);
  return {
    next_counters: workspace.counters,
    next_preferences: workspace.preferences,
    next_tally_super: { uiCustomizations: workspace.workspace, counterCustomizations: workspace.counterCustomizations },
    next_scripts: workspace.scripts,
    next_folders: workspace.folders,
  };
}

export function workspaceFromCloudRecord(data: any) {
  const counters = Array.isArray(data?.counters) ? data.counters.map((counter: any) => ({ ...counter, localOnly: false })) : [];
  return {
    version: 1,
    counters: counters.filter((counter: any) => !counter.deletedAt),
    folders: Array.isArray(data?.folders) ? validateFolders(data.folders) : [],
    preferences: data?.preferences || {},
    workspace: data?.tally_super?.uiCustomizations || {},
    scripts: data?.scripts || {},
    counterCustomizations: data?.tally_super?.counterCustomizations || {},
    trash: counters.filter((counter: any) => counter.deletedAt),
  };
}

export const statusLabel = (state: SyncState, offline = false) => `${state}${offline ? " · Offline" : ""}`;
export const syncStatusCopy = (status: string) => {
  if (status.startsWith("Synchronized")) return status.replace("Synchronized", "Up to date");
  if (status.startsWith("Local-only")) return "Local only";
  return status;
};

export function isCurrentSession(entry: { sessionGeneration?: number; baseRevision?: number }, generation: number, revision: number) {
  return entry.sessionGeneration === generation && entry.baseRevision === revision;
}

export function acknowledgeJournal(storage: Storage, operationId: string, generation: number, revision: number) {
  const current = JSON.parse(storage.getItem("tally-sync-journal") || "[]");
  if (!Array.isArray(current)) throw new Error("Sync journal is malformed.");
  const entry = current.find((item) => item.operationId === operationId);
  if (!entry || !isCurrentSession(entry, generation, revision)) return false;
  storage.setItem("tally-sync-journal", JSON.stringify(current.filter((item) => item.operationId !== operationId)));
  return true;
}

export function appendJournal(storage: Storage, entry: Record<string, unknown>) {
  return mutateJsonJournal<Record<string, unknown>>(storage, "tally-sync-journal", (current) => [...current.filter((item) => item.operationId !== entry.operationId), entry]);
}

export function readReplayJournal(storage: Storage, accountId: string, generation: number) {
  try {
    const current = JSON.parse(storage.getItem("tally-sync-journal") || "[]");
    if (!Array.isArray(current)) throw new Error("Sync journal is malformed.");
    const valid = current.filter((entry) => entry && entry.accountId === accountId && entry.sessionGeneration === generation && entry.operationId && entry.baseRevision != null);
    const quarantined = current.filter((entry) => !valid.includes(entry));
    if (quarantined.length) storage.setItem("tally-sync-journal-quarantine", JSON.stringify(quarantined));
    return valid.sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0));
  } catch (error) {
    storage.setItem("tally-sync-journal-quarantine", JSON.stringify([{ error: error instanceof Error ? error.message : "Malformed journal" }]));
    return [];
  }
}

export function stampJournalEntry(entry: Record<string, unknown>, accountId: string | null, sessionGeneration: number, baseRevision: number, digest: string, workspace: unknown) {
  return { ...entry, accountId, sessionGeneration, baseRevision, digest, workspace, deliveryState: entry.deliveryState || "pending", createdAt: entry.createdAt || Date.now() };
}

export async function deliverJournalEntry(entry: any, context: { accountId: string; generation: number; revision: number; rpc: (args: any) => Promise<{ data?: unknown; error?: any }> }) {
  if (!isCurrentSession(entry, context.generation, context.revision) || entry.accountId !== context.accountId) return { state: "stale" as const };
  try {
    const result = await context.rpc({ expected_revision: entry.baseRevision, operation_id: entry.operationId, ...entry.workspace });
    if (result.error) {
      const message = String(result.error.message || result.error.code || result.error);
      if (/revision|conflict/i.test(message)) return { state: "conflict" as const, error: result.error, workspace: result.error?.workspace, revision: result.error?.revision };
      return { state: "error" as const, error: result.error };
    }
    return { state: "acknowledged" as const, revision: Number(result.data) };
  } catch (error) { return { state: "unknown" as const, error }; }
}

export function mergeEligible(device: any, cloud: any) {
  const counters = [...(device.counters || [])];
  const byId = new Map(counters.map((counter) => [String(counter.id), counter]));
  const scripts = { ...(device.scripts || {}) };
  const counterCustomizations = { ...(device.counterCustomizations || {}) };
  const counterIdMap = new Map<string, string>();
  const cloudCounterIds = new Set<string>();
  for (const counter of cloud.counters || []) {
    const current = byId.get(String(counter.id));
    if (!current) {
      counters.push(counter);
      cloudCounterIds.add(String(counter.id));
      if (cloud.scripts?.[String(counter.id)]) scripts[String(counter.id)] = cloud.scripts[String(counter.id)];
      if (cloud.counterCustomizations?.[String(counter.id)]) counterCustomizations[String(counter.id)] = cloud.counterCustomizations[String(counter.id)];
    } else {
      const linkedDevice = { script: device.scripts?.[String(counter.id)] || null, customization: device.counterCustomizations?.[String(counter.id)] || null };
      const linkedCloud = { script: cloud.scripts?.[String(counter.id)] || null, customization: cloud.counterCustomizations?.[String(counter.id)] || null };
      const linkedDiffers = Object.values(linkedDevice).some(Boolean) || Object.values(linkedCloud).some(Boolean);
      if (JSON.stringify(current) !== JSON.stringify(counter) || (linkedDiffers && JSON.stringify(linkedDevice) !== JSON.stringify(linkedCloud))) {
        const id = `${counter.id}-cloud-${crypto.randomUUID()}`;
        counters.push({ ...counter, id, name: `${counter.name} (cloud)` });
        counterIdMap.set(String(counter.id), id);
        cloudCounterIds.add(id);
        if (cloud.scripts?.[String(counter.id)]) scripts[id] = cloud.scripts[String(counter.id)];
        if (cloud.counterCustomizations?.[String(counter.id)]) counterCustomizations[id] = cloud.counterCustomizations[String(counter.id)];
      } else {
        if (cloud.scripts?.[String(counter.id)]) scripts[String(counter.id)] = cloud.scripts[String(counter.id)];
        if (cloud.counterCustomizations?.[String(counter.id)]) counterCustomizations[String(counter.id)] = cloud.counterCustomizations[String(counter.id)];
      }
    }
  }
  const folders = [...(device.folders || [])];
  const folderIdMap = new Map<string, string>();
  for (const folder of cloud.folders || []) {
    const existing = folders.find((item) => item.id === folder.id);
    if (!existing) folders.push(folder);
    else if (JSON.stringify(existing) !== JSON.stringify(folder)) {
      const id = `${folder.id}-cloud-${crypto.randomUUID()}`;
      folderIdMap.set(String(folder.id), id);
      folders.push({ ...folder, id, name: `${folder.name} (cloud)` });
    }
  }
  const remappedCounters = counters.map((counter) => {
    const isCloudCounter = cloudCounterIds.has(String(counter.id));
    const folderId = counter.folderId == null || !isCloudCounter ? counter.folderId : folderIdMap.get(String(counter.folderId)) || counter.folderId;
    return folderId === counter.folderId ? counter : { ...counter, folderId };
  });
  const remapWorkspaceItem = (item: any) => {
      const counterId = item.counterId == null ? item.counterId : counterIdMap.get(String(item.counterId)) || item.counterId;
      const folderId = item.folderId == null ? item.folderId : folderIdMap.get(String(item.folderId)) || item.folderId;
      return counterId === item.counterId && folderId === item.folderId ? item : { ...item, ...(counterId == null ? {} : { counterId }), ...(folderId == null ? {} : { folderId }) };
    };
  const workspaceItems = [
    ...(device.workspace?.items || []),
    ...(cloud.workspace?.items || []).map(remapWorkspaceItem),
  ].filter((item) => item && typeof item === "object");
  return { ...device, ...cloud, counters: remappedCounters, folders: validateFolders(folders), workspace: { ...(cloud.workspace || device.workspace || {}), ...(workspaceItems.length ? { items: workspaceItems } : {}) }, scripts, counterCustomizations };
}

export function resolveConflict(device: any, cloud: any, choice: "device" | "cloud" | "merge", observedRevision: number, currentRevision: number, singleton: { preferences?: "device" | "cloud"; workspace?: "device" | "cloud"; folders?: "device" | "cloud" } = {}) {
  if (observedRevision !== currentRevision) return { state: "stale" as const };
  if (choice === "device") return { state: "ready" as const, workspace: { ...device, preferences: singleton.preferences === "cloud" ? cloud.preferences : device.preferences, workspace: singleton.workspace === "cloud" ? cloud.workspace : device.workspace } };
  if (choice === "cloud") return { state: "ready" as const, workspace: { ...cloud, preferences: singleton.preferences === "device" ? device.preferences : cloud.preferences, workspace: singleton.workspace === "device" ? device.workspace : cloud.workspace } };
  const merged = mergeEligible(device, cloud);
  // A merge must retain one-sided folders.  The explicit folder choice is only
  // meaningful when the caller deliberately selected one side; otherwise the
  // merge result is the conflict-safe union (including remapped collisions).
  const folders = singleton.folders
    ? singleton.folders === "cloud" ? cloud.folders : device.folders
    : merged.folders;
  return { state: "ready" as const, workspace: { ...merged, folders, preferences: singleton.preferences === "cloud" ? cloud.preferences : device.preferences, workspace: singleton.workspace === "cloud" ? cloud.workspace : device.workspace } };
}

export function persistConflictIntent(storage: Storage, operationId: string, revision: number, aggregate: string) {
  return storage.setItem("tally-sync-conflict-intent", JSON.stringify({ operationId, revision, aggregate, createdAt: Date.now() }));
}

export async function commitConflictAtomically(storage: Storage, aggregateKey: string, previous: string, candidate: string, rpc: () => Promise<{ data?: unknown; error?: unknown }>, sections: { key: string; previous: string | null; candidate: string }[] = []) {
  const writes = [{ key: aggregateKey, previous, candidate }, ...sections];
  try { storage.setItem(aggregateKey, candidate); } catch (error) { return { state: "browser-error" as const, error }; }
  try {
    for (const write of sections) storage.setItem(write.key, write.candidate);
  } catch (error) {
    for (const write of writes) if (write.previous == null) storage.removeItem(write.key); else storage.setItem(write.key, write.previous);
    return { state: "browser-error" as const, error };
  }
  try {
    const result = await rpc();
    if (result.error) { for (const write of writes) if (write.previous == null) storage.removeItem(write.key); else storage.setItem(write.key, write.previous); return { state: "cloud-error" as const, error: result.error }; }
    return { state: "acknowledged" as const, revision: result.data };
  } catch (error) {
    // The request may have reached the server. Keep the candidate and let the
    // durable journal retry the same operation identity instead of asserting a
    // false local rollback.
    return { state: "unknown" as const, error, pending: true };
  }
}
