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
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Plus,
  Minus,
  Settings2,
  RotateCcw,
  Trash2,
  X,
  Check,
  Target,
  Hash,
  Sparkles,
  Moon,
  Sun,
  Code2,
  Copy,
  BarChart3,
  Download,
  Upload,
  User,
  Cloud,
  LogOut,
  Search,
  Folder,
  Tags,
  History as HistoryIcon,
  Undo2,
  Redo2,
  FolderPlus,
  ChevronRight,
} from "lucide-react";
import {
  supabase,
  supabaseConfigured,
} from "../lib/supabase";
import { createInvocationRegistry } from "../features/scripting/runtime";
import {
  COLORS,
  COUNTER_SUPER_PARTS,
  EMBED_ORIGIN,
  REMOVED_SUPER_TYPES,
  TRASH_LIFETIME,
  countersEqual,
  decodeCounter,
  encodeCounter,
  getGoals,
  normalizeSuperSettings,
  sanitize,
  STARTER,
  type AnyRecord,
} from "../features/counters/model";
import { AuthModal } from "../features/auth/AuthModal";
import { EmbedBuilder } from "../features/embed/EmbedComponents";
import { Editor } from "../features/counters/CounterEditor";
import {
  SuperEditorPane,
  SuperSettings,
  SuperZoneContent,
} from "../features/tally-super/TallySuper";
import { persistCustomization } from "../features/tally-super/persistence";
import { purgeExpiredTrash } from "../features/counters/trashPurge";
import { guardedRawWrite, guardedAtomicWrite, guardedRemove } from "../shared/persistence/guardedStorage";
import { readJson, readRaw, readRecords } from "../features/counters/workspacePersistence";

import { TrashModal } from "../features/trash/TrashModal";
import { StatsModal } from "../features/stats/StatsModal";
import { buildStatisticResetBaseline } from "../features/stats/sessionLedger";
import { HistoryModal } from "../features/history/HistoryModal";
import { relinkHistoryBundle } from "../features/history/historyActions";
import { AppSettings } from "../features/settings/AppSettings";
import {
  CopySharePrompt,
  ShareCounterModal,
  useCopySharing,
} from "../features/sharing/CopySharing";
import {
  GroupInvitePrompt,
  SharedCountersView,
} from "../features/groups/SharedGroups";
import { useSharedGroups } from "../features/groups/useSharedGroups";
import {
  SettingChoice,
  SyncConflictModal,
} from "../shared/components/SettingsControls";
import { appendActivityEntry, applyCounterCommand, normalizeScriptRecords, readActivityPartitions } from "../features/counters/operations";
import { recoverStorageTransaction, workspaceDigest } from "../features/settings/backupImport";
import { folderPath, migrateLegacyOrganization, type Folder as FolderRecord, validateFolders } from "../features/counters/organization";
import { normalizePreferences } from "../features/settings/preferences";
import { BUNDLE_STORAGE_KEY, hydrateBundleState } from "../features/counters/bundle";
import { statusLabel, syncStatusCopy } from "../features/settings/sync";
import { ACTIVITY_STORAGE_KEYS, STORAGE_RECOVERY_MESSAGE, UNAVAILABLE_STORAGE } from "./countersPageData";
import { counterSaveTransitions, selectHistoryCandidate } from "./countersPageActivity";
import { readPersistedActiveCounters } from "./countersPageData";
import { useBundlePersistence } from "./countersPageData";
import { useCountersPageShutdown } from "./useCountersPageShutdown";
import { createActivityCommitter } from "./countersPageActivity";
import { useCountersPageOrganization } from "./useCountersPageOrganization";
import { useCountersPageActivityController } from "./countersPageActivity";
import { useCountersPageScriptingController } from "./countersPageCounters";
import { useCountersPageBackupController } from "./countersPageData";
import { useCountersPageLifecycleController } from "./countersPageCounters";
import { useCountersPageEditorController } from "./countersPageCounters";
import { useCountersPageCopyController } from "./countersPageOnline";
import { useCountersPageSyncAccountController } from "./countersPageOnline";
import { useCountersPageRecoveryController } from './countersPageData';
import { CountersPageView } from './CountersPageView';


export const COUNTERS_PAGE_ASSEMBLY_RESPONSIBILITIES = ['state-and-controller-assembly', 'state-initialization', 'controller-assembly', 'presentation-view', 'enabled-sync-controller'] as const;

export function CountersPage({ theme, onThemeChange, navigateTo = (target) => window.location.assign(target), shutdownTimeoutMs = 5000, shutdownStorage = localStorage }) {
  const [startupRecovery] = useState(() => recoverStorageTransaction(window.localStorage));
  const [storageReady, setStorageReady] = useState(startupRecovery.ok);
  // A failed prior transaction must not expose a mixture of aggregate sections.
  const localStorage = storageReady ? window.localStorage : UNAVAILABLE_STORAGE;
  const [counters, setCounters] = useState(() => {
    try {
      const saved = readRecords(localStorage, "tally-counters");
      const legacy = saved.some((counter) => counter.folder && !counter.folderId)
        ? migrateLegacyOrganization(readRecords(localStorage, "tally-folders"), saved).counters
        : saved;
      return readPersistedActiveCounters(localStorage, legacy, (key) => readRecords(localStorage, key), (key) => readRaw(localStorage, key));
    } catch {
      return [];
    }
  });
  const [trash, setTrash] = useState(() => {
    try {
      return readRecords(localStorage, "tally-trash").filter(
        (counter) => Date.now() - Number(counter.deletedAt) < TRASH_LIFETIME,
      );
    } catch {
      return [];
    }
  });
  const [editing, setEditing] = useState(null);
  const [editingTrash, setEditingTrash] = useState(false);
  const [embedding, setEmbedding] = useState(null);
  const [sharingCounter, setSharingCounter] = useState(null);
  const [history, setHistory] = useState(() => readActivityPartitions(localStorage).valid);
  const [historyQuarantine, setHistoryQuarantine] = useState(() => readActivityPartitions(localStorage).quarantine);
  const [sessionLedger, setSessionLedger] = useState<AnyRecord[]>([]);
  const [activityPersistenceStatus, setActivityPersistenceStatus] = useState("Saved locally");
  const activityDurable = useRef({
    history: readRaw(localStorage, ACTIVITY_STORAGE_KEYS.history),
    redo: readRaw(localStorage, ACTIVITY_STORAGE_KEYS.redo),
    branches: readRaw(localStorage, ACTIVITY_STORAGE_KEYS.branches),
    quarantine: readRaw(localStorage, ACTIVITY_STORAGE_KEYS.quarantine),
  });
  const sessionStartedAt = useRef(Date.now());
  const [redoStack, setRedoStack] = useState(() => {
    try {
      const saved = JSON.parse(readRaw(localStorage, "tally-redo") || "null");
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const [undoBranches, setUndoBranches] = useState(() => {
    try {
      const saved = JSON.parse(readRaw(localStorage, "tally-undo-branches") || "null");
      return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
    } catch { return {}; }
  });
  const [historyCounterId, setHistoryCounterId] = useState("");
  const [counterSearch, setCounterSearch] = useState("");
  const [tagFilter, setTagFilter] = useState("all");
  const [organizationNotice, setOrganizationNotice] = useState("");
  const [folders, setFolders] = useState<FolderRecord[]>(() => {
    try {
      const saved = readRecords(localStorage, "tally-folders");
      if (Array.isArray(saved) && saved.every((folder) => folder && typeof folder === "object" && folder.id)) return validateFolders(saved);
      const migrated = migrateLegacyOrganization(saved, counters);
      return migrated.folders;
    } catch {
      const migrated = migrateLegacyOrganization([], counters);
      return migrated.folders;
    }
  });
  const [draggedFolder, setDraggedFolder] = useState("");
  const [currentFolder, setCurrentFolder] = useState<string | null>(null);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [renamingFolder, setRenamingFolder] = useState<string | null>(null);
  const [draggedCounterId, setDraggedCounterId] = useState(null);
  const [menu, setMenu] = useState(null);
  const [superEditorOpen, setSuperEditorOpen] = useState(false);
  const [statResets, setStatResets] = useState({});
  const [session, setSession] = useState(null);
  const [sessionEpoch, setSessionEpoch] = useState(0);
  const copySharing = useCopySharing(session);
  const sharedGroups = useSharedGroups(session);
  const [workspaceTab, setWorkspaceTab] = useState("mine");
  const bundleHydrated = useRef(false);
  useEffect(() => {
    if (!session && workspaceTab === "shared") setWorkspaceTab("mine");
  }, [session, workspaceTab]);
  const [authOpen, setAuthOpen] = useState(false);
  const [syncReady, setSyncReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState("Local only");
  const [syncConflict, setSyncConflict] = useState(null);
  const [singletonChoices, setSingletonChoices] = useState({});
  const syncRevision = useRef(0);
  const sessionGeneration = useRef(0);
  const syncWorkerRunning = useRef(false);
  const authoritativeCopyRefresh = useRef<(() => Promise<boolean>) | null>(null);
  const [authNotice, setAuthNotice] = useState("");
  const [superSettings, setSuperSettings] = useState(() => {
    try {
      return normalizeSuperSettings(
        readJson(localStorage, "tally-super", {}, (value): value is AnyRecord => Boolean(value && typeof value === "object" && !Array.isArray(value))),
      );
    } catch {
      return normalizeSuperSettings({});
    }
  });
  const countersRef = useRef(counters);
  const trashRef = useRef(trash);
  const superSettingsRef = useRef(superSettings);
  const durableSuperSettings = useRef(superSettings);
  countersRef.current = counters;
  trashRef.current = trash;
  superSettingsRef.current = superSettings;
  const [scripts, setScripts] = useState<AnyRecord>(() => {
    try {
      const saved = readJson(localStorage, "tally-scripts", {}, (value): value is AnyRecord => Boolean(value && typeof value === "object" && !Array.isArray(value)));
       return Object.fromEntries(
         Object.entries(normalizeScriptRecords(saved)).map(([key, script]) => [key, { ...script, enabled: false }]),
       );
    } catch {
      return {};
    }
  });
  const scriptExecutions = useRef(createInvocationRegistry());
  const [runningScripts, setRunningScripts] = useState(() => new Set());
  const [scriptErrors, setScriptErrors] = useState<AnyRecord>({});
  const [preferences, setPreferences] = useState(() => {
    const defaults = normalizePreferences({ defaultColor: COLORS[0] });
    try {
      return {
        ...defaults,
        ...normalizePreferences(readJson(localStorage, "tally-preferences", {}, (value): value is AnyRecord => Boolean(value && typeof value === "object" && !Array.isArray(value)))),
      };
    } catch {
      return defaults;
    }
  });
  const workspaceSnapshot = useRef({ counters, trash, scripts, superSettings, preferences, folders });
  workspaceSnapshot.current = { counters, trash, scripts, superSettings, preferences, folders };

  const handlePersistenceError = useCallback(() => {
    setOrganizationNotice(STORAGE_RECOVERY_MESSAGE);
  }, []);
  useBundlePersistence({
    storage: localStorage,
    hydrated: storageReady,
    counters,
    trash,
    scripts,
    customizations: superSettings.counterCustomizations || {},
    folders,
    preferences,
    workspace: superSettings,
    onError: handlePersistenceError,
  });
  useEffect(() => {
    if (!storageReady) return;
    const next = {
      history: JSON.stringify(history),
      redo: JSON.stringify(redoStack),
      branches: JSON.stringify(undoBranches),
      quarantine: JSON.stringify(historyQuarantine),
    };
    const previous = Object.keys(next).map((key) => [`tally-${key === 'branches' ? 'undo-branches' : key}`, activityDurable.current[key as keyof typeof activityDurable.current]] as [string, string | null]);
    const result = guardedAtomicWrite(localStorage, Object.entries(next).map(([key, value]) => [`tally-${key === 'branches' ? 'undo-branches' : key}`, value] as [string, string]), previous);
    if (result.ok) {
      activityDurable.current = next;
      setActivityPersistenceStatus("Saved locally");
    } else {
      setActivityPersistenceStatus("Unsaved activity changes — retry available");
    }
  }, [localStorage, storageReady, history, redoStack, undoBranches, historyQuarantine]);

  const { setValue, change, reset, undoLatest, redoLatest, clearHistory, clearAllHistory, sessionHistory } = useCountersPageActivityController({ counters, history, sessionStartedAt, redoStack, setCounters, setHistory, setSessionLedger, setRedoStack, setUndoBranches, setHistoryQuarantine, undoBranches });
  const { saveScript, stopScript, executeScript } = useCountersPageScriptingController({ countersRef, trashRef, superSettingsRef, scripts, setScripts, executions: scriptExecutions, setRunningScripts, setScriptErrors, setCounters, setTrash, setSuperSettings, setHistory, setSessionLedger, setRedoStack, setUndoBranches });


  useEffect(
    () => () => {
      for (const key of scriptExecutions.current.active.keys()) scriptExecutions.current.stop(key);
    },
    [],
  );

  const { shutdown, controlledShutdown, retryShutdown } = useCountersPageShutdown({
    counters, trash, folders, preferences, superSettings, scripts, session,
    shutdownStorage, shutdownTimeoutMs, scriptExecutions, setRunningScripts, setScripts,
    setSyncStatus, sessionGeneration, syncRevision, supabase, navigateTo,
  });
  const { importBackup } = useCountersPageBackupController({ localStorage, counters, trash, folders, preferences, superSettings, scripts, session, sessionGeneration, syncRevision, stopScript, waitForScripts: (ids) => scriptExecutions.current.waitFor(ids), setSyncStatus: (value) => setSyncStatus(statusLabel(value)), setCounters, setTrash, setFolders: (value) => setFolders(validateFolders(value)), setScripts, setSuperSettings, setPreferences });
  const { patchCounter, save, edit, create, removeSuperItem, updateSuperItem } = useCountersPageEditorController({ counters, trash, editingTrash, preferences, currentFolder, setCounters, setTrash, setEditing, setEditingTrash, setHistory, setSessionLedger, setRedoStack, setSuperSettings });
  const { commitBundleState, removeCounter, restoreCounter, permanentlyDeleteTrashCounters, permanentlyDeleteActiveCounter, changeTrash, pendingPermanentDelete, cancelPermanentDelete, confirmPermanentDelete } = useCountersPageLifecycleController({ localStorage, counters, trash, scripts, superSettings, preferences, setCounters, setTrash, setScripts: (value) => setScripts(normalizeScriptRecords(value)), setSuperSettings, setHistory, stopScript });
  const { resolveSyncConflict } = useCountersPageSyncAccountController({ enabled: true, supabase, localStorage, session, syncConflict, setSession, setSessionEpoch, sessionEpoch, setSyncReady, setSyncStatus, setSyncConflict, setAuthNotice, setOrganizationNotice, counters, trash, folders, preferences, superSettings, scripts, setCounters, setTrash, setFolders, setPreferences, setSuperSettings, setScripts, singletonChoices, setSingletonChoices, sessionGeneration, syncRevision, syncWorkerRunning, authoritativeCopyRefresh });
  const { acceptCounterCopy, denyCounterCopy } = useCountersPageCopyController({ copySharing, localStorage, session, counters, trash, scripts, superSettings, setCounters, setScripts, setSuperSettings, setSyncStatus: (value) => setSyncStatus(statusLabel(value)), authoritativeCopyRefresh });

  const { tags, filteringCounters, currentFolderPath, descendants, displayedCounters, childFolders, folderSegments, moveCounterToFolder, acceptFolderDrop, createFolder, renameFolder, deleteLocalFolder } = useCountersPageOrganization({
    counters, folders, currentFolder, counterSearch, tagFilter, draggedFolder, draggedCounterId, newFolderName, renamingFolder,
    setCounters, setFolders, setCurrentFolder, setDraggedFolder, setDraggedCounterId, setNewFolderName, setNewFolderOpen, setRenamingFolder, setOrganizationNotice,
  });
  const recoverStorage = useCountersPageRecoveryController({ setStorageReady, setOrganizationNotice, message: STORAGE_RECOVERY_MESSAGE });

  return <CountersPageView view={{ state: {startupRecovery, storageReady, localStorage, counters, trash, editing, editingTrash, embedding, sharingCounter, history, historyQuarantine, sessionLedger, activityPersistenceStatus, activityDurable, redoStack, undoBranches, historyCounterId, counterSearch, tagFilter, organizationNotice, folders, draggedFolder, currentFolder, newFolderOpen, newFolderName, renamingFolder, draggedCounterId, menu, superEditorOpen, statResets, session, sessionGeneration, copySharing, sharedGroups, workspaceTab, bundleHydrated, authOpen, syncReady, syncStatus, syncConflict, singletonChoices, authNotice, superSettings, countersRef, trashRef, superSettingsRef, durableSuperSettings, scripts, scriptExecutions, runningScripts, scriptErrors, preferences, workspaceSnapshot}, actions: {setStorageReady, setOrganizationNotice, setCounters, setTrash, setEditing, setEditingTrash, setEmbedding, setSharingCounter, setHistory, setHistoryQuarantine, setSessionLedger, setActivityPersistenceStatus, setRedoStack, setUndoBranches, setHistoryCounterId, setCounterSearch, setTagFilter, setFolders, setDraggedFolder, setCurrentFolder, setNewFolderOpen, setNewFolderName, setRenamingFolder, setDraggedCounterId, setMenu, setSuperEditorOpen, setStatResets, setSession, setWorkspaceTab, setAuthOpen, setSyncReady, setSyncStatus, setSyncConflict, setSingletonChoices, setAuthNotice, setSuperSettings, setPreferences, setScripts, setRunningScripts, setScriptErrors, theme, onThemeChange}, services: {navigateTo, shutdownTimeoutMs, shutdownStorage, setValue, change, reset, undoLatest, redoLatest, clearHistory, clearAllHistory, sessionHistory, saveScript, stopScript, executeScript, shutdown, controlledShutdown, retryShutdown, importBackup, patchCounter, save, edit, create, removeSuperItem, updateSuperItem, commitBundleState, removeCounter, restoreCounter, permanentlyDeleteTrashCounters, permanentlyDeleteActiveCounter, changeTrash, pendingPermanentDelete, cancelPermanentDelete, confirmPermanentDelete, resolveSyncConflict, acceptCounterCopy, denyCounterCopy, tags, filteringCounters, currentFolderPath, descendants, displayedCounters, childFolders, folderSegments, moveCounterToFolder, acceptFolderDrop, createFolder, renameFolder, deleteLocalFolder, recoverStorage} }} />;
}
