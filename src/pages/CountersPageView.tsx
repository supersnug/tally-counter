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
import { supabaseConfigured } from "../lib/supabase";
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
import { CounterCard, isComplete } from "../features/counters/CounterCard";
import { appendActivityEntry, applyCounterCommand } from "../features/counters/operations";
import { folderPath } from "../features/counters/organization";
import { workspaceDigest } from "../features/settings/backupImport";
import { syncStatusCopy } from "../features/settings/sync";


export type CountersPageViewModel = {
  state: Record<string, any>;
  actions: Record<string, any>;
  services: Record<string, any>;
};
export type CountersPageViewProps = { view: CountersPageViewModel; cloudSyncAllowed: boolean };

export function CountersPageView({ view, cloudSyncAllowed }: CountersPageViewProps) {
  const { state, actions, services } = view;
  const { counters, trash, folders, preferences, superSettings, scripts } = state.workspace;
  const { startupRecovery, storageReady, localStorage, editing, editingTrash, embedding, sharingCounter, history, historyQuarantine, sessionLedger, activityPersistenceStatus, activityDurable, redoStack, undoBranches, historyCounterId, counterSearch, tagFilter, organizationNotice, draggedFolder, currentFolder, newFolderOpen, newFolderName, renamingFolder, draggedCounterId, menu, superEditorOpen, statResets, session, sessionGeneration, copySharing, sharedGroups, workspaceTab, bundleHydrated, authOpen, syncReady, syncStatus, syncConflict, singletonChoices, authNotice, countersRef, trashRef, superSettingsRef, durableSuperSettings, scriptExecutions, runningScripts, scriptErrors, setStorageReady, setOrganizationNotice, setCounters, setTrash, setEditing, setEditingTrash, setEmbedding, setSharingCounter, setHistory, setHistoryQuarantine, setSessionLedger, setActivityPersistenceStatus, setRedoStack, setUndoBranches, setHistoryCounterId, setCounterSearch, setTagFilter, setFolders, setDraggedFolder, setCurrentFolder, setNewFolderOpen, setNewFolderName, setRenamingFolder, setDraggedCounterId, setMenu, setSuperEditorOpen, setStatResets, setSession, setWorkspaceTab, setAuthOpen, setSyncReady, setSyncStatus, setSyncConflict, setSingletonChoices, setAuthNotice, setSuperSettings, setPreferences, setScripts, setRunningScripts, setScriptErrors, theme, onThemeChange, navigateTo, shutdownTimeoutMs, shutdownStorage, setValue, change, reset, undoLatest, redoLatest, clearHistory, clearAllHistory, sessionHistory, saveScript, stopScript, executeScript, shutdown, controlledShutdown, retryShutdown, importBackup, patchCounter, save, edit, create, removeSuperItem, updateSuperItem, commitBundleState, removeCounter, restoreCounter, permanentlyDeleteTrashCounters, permanentlyDeleteActiveCounter, changeTrash, pendingPermanentDelete, cancelPermanentDelete, confirmPermanentDelete, resolveSyncConflict, acceptCounterCopy, denyCounterCopy, tags, filteringCounters, currentFolderPath, descendants, displayedCounters, childFolders, folderSegments, moveCounterToFolder, acceptFolderDrop, createFolder, renameFolder, deleteLocalFolder, recoverStorage } = { ...state, ...actions, ...services };
  const renderCounterCard = (counter: any) => <CounterCard
    counter={counter}
    index={Math.max(0, counters.findIndex((item: any) => String(item.id) === String(counter.id)))}
    showBounds={preferences.showBounds}
    showLocalBanner={Boolean(session)}
    customization={superSettings.counterCustomizations?.[String(counter.id)]}
    onPatch={patchCounter}
    onChange={change}
    onEdit={() => edit(counter)}
    onEmbed={() => setEmbedding(counter)}
    onShare={session ? () => setSharingCounter(counter) : null}
    onDelete={() => removeCounter(counter)}
    onReset={() => reset(counter.id)}
    onDragStart={(event) => { setDraggedCounterId(counter.id); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/tally-counter-id", String(counter.id)); }}
    onKeyDown={(event) => { if (event.key === "ArrowLeft" || event.key === "ArrowUp") { event.preventDefault(); moveCounterToFolder(counter.id, folders.find((folder: any) => folder.id === currentFolder)?.parentId || null); } if (event.key === "ArrowRight" || event.key === "ArrowDown") { event.preventDefault(); const first = folders.find((folder: any) => folder.parentId === (counter.folderId || null)); if (first) moveCounterToFolder(counter.id, first.id); } }}
  />;
  return (
    <div
      className={`app-shell density-${preferences.density} numbers-${preferences.numberSize} ${preferences.animations ? "" : "no-animations"} ${superEditorOpen ? "super-editing" : ""}`}
      data-theme={theme}
    >
      <header data-super-zone="top">
        <a className="brand" href={import.meta.env.BASE_URL} onClick={(event) => {
          if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault(); void controlledShutdown(import.meta.env.BASE_URL);
        }}>
          <span className="brand-mark">
            <span></span>
            <span></span>
            <span></span>
            <span></span>
          </span>
          TALLY
        </a>
        {shutdown && <div className="modal-backdrop" role="dialog" aria-modal="true"><div className="modal"><h2>Stopping scripts and saving</h2>{shutdown.delivering ? <p>Saving stopped scripts…</p> : <p>{shutdown.error}</p>}<div className="modal-footer"><button type="button" onClick={retryShutdown} disabled={shutdown.delivering}>Retry</button><button type="button" className="save" disabled={!shutdown.localOk || shutdown.delivering} onClick={() => shutdown.localOk && navigateTo(shutdown.target)}>Continue</button></div></div></div>}
        <SuperZoneContent
          zone="top"
          items={superSettings.uiCustomizations.items}
          counters={counters}
          history={sessionHistory}
          onRemove={superEditorOpen ? removeSuperItem : null}
          onUpdate={superEditorOpen ? updateSuperItem : null}
        />
        <div className="header-actions">
          <button
            className={`account-button ${session ? "signed-in" : ""}`}
            onClick={() => setAuthOpen(true)}
            title={session?.user?.email || "Sign in"}
          >
            {session && cloudSyncAllowed ? <Cloud /> : <User />}
            <span>{session ? (cloudSyncAllowed ? syncStatusCopy(syncStatus) : "Sync paused") : "Sign in"}</span>
          </button>
          <button className="header-tool" onClick={() => setMenu("trash")}>
            <Trash2 />{" "}
            <span>Trash{trash.length ? ` (${trash.length})` : ""}</span>
          </button>
          <button className="header-tool" onClick={() => setMenu("stats")}>
            <BarChart3 /> <span>Stats</span>
          </button>
          {workspaceTab === "mine" && <>
            <button className="header-tool" onClick={() => {
              setHistoryCounterId(String(counters[0]?.id || ""));
              setMenu("history");
            }}>
              <HistoryIcon /> <span>History</span>
            </button>
            <button className="header-tool undo-tool" disabled={!history.length} onClick={() => undoLatest()} title="Undo latest value change">
              <Undo2 /> <span>Undo</span>
            </button>
            <button className="header-tool redo-tool" disabled={!redoStack.length} onClick={() => redoLatest()} title="Redo latest undone change">
              <Redo2 /> <span>Redo</span>
            </button>
          </>}
          <button className="header-tool" aria-label="Settings" onClick={() => setMenu("settings")}>
            <Settings2 /> <span>Settings</span>
          </button>
          <button
            className="theme-toggle"
            onClick={() =>
              onThemeChange((current) =>
                current === "light" ? "dark" : "light",
              )
            }
            aria-label={`Use ${theme === "light" ? "dark" : "light"} mode`}
          >
            {theme === "light" ? <Moon /> : <Sun />}
          </button>
          <button className="add-top" onClick={create}>
            <Plus size={18} /> New counter
          </button>
        </div>
      </header>
      {authNotice && (
        <div className="session-notice" role="alert">
          <div>
            <strong>Account access ended</strong>
            <span>{authNotice}</span>
          </div>
          <button
            onClick={() => setAuthNotice("")}
            aria-label="Dismiss message"
          >
            <X />
          </button>
        </div>
      )}

      <main data-super-zone="workspace">
        <SuperZoneContent
          zone="workspace"
          items={superSettings.uiCustomizations.items}
          counters={counters}
          history={sessionHistory}
          onRemove={superEditorOpen ? removeSuperItem : null}
          onUpdate={superEditorOpen ? updateSuperItem : null}
        />
        <section className="workspace-heading">
          <div>
            <span className="eyebrow">
              <Hash /> YOUR WORKSPACE
            </span>
            <h1>My counters</h1>
          </div>
          <div className="summary">
            <div>
              <strong>{counters.length}</strong>
              <span>active counters</span>
            </div>
            <i></i>
            <div>
              <strong>{counters.filter(isComplete).length}</strong>
              <span>goals complete</span>
            </div>
          </div>
        </section>

        <section className="counter-section">
          <div className="section-heading">
            <div>
              <nav className="counter-workspace-tabs">
                <button
                  className={workspaceTab === "mine" ? "active" : ""}
                  onClick={() => setWorkspaceTab("mine")}
                >
                  MY COUNTERS
                </button>
                {session && <button
                  className={workspaceTab === "shared" ? "active" : ""}
                  onClick={() => setWorkspaceTab("shared")}
                >
                  SHARED COUNTERS
                </button>}
              </nav>
              <h2>
                {workspaceTab === "mine" ? "Today’s tallies" : "Group counters"}
              </h2>
            </div>
            {workspaceTab === "mine" && <button
              className="round-add"
              onClick={create}
              aria-label="Add counter"
            >
              <Plus />
            </button>}
          </div>
          {workspaceTab === "mine" && <div className="counter-organizer-bar">
            <label className="counter-search"><Search /><input value={counterSearch} onChange={(event) => setCounterSearch(event.target.value)} placeholder="Search counters, folders, or tags" aria-label="Search counters" /></label>
            <label><Tags /><select value={tagFilter} onChange={(event) => setTagFilter(event.target.value)} aria-label="Filter by tag"><option value="all">All tags</option>{tags.map((tag) => <option key={tag} value={tag}>{tag}</option>)}</select></label>
            <button type="button" onClick={() => setNewFolderOpen(true)}><FolderPlus /> New folder</button>
            {(counterSearch || tagFilter !== "all") && <button type="button" onClick={() => { setCounterSearch(""); setTagFilter("all"); }}><X /> Clear</button>}
          </div>}
          {(!storageReady || organizationNotice) && <div className="organization-status" role="status">
             {!storageReady && <><strong>Unsaved browser changes</strong> <span>Counting remains available in memory while storage recovery is unavailable.</span> <button type="button" onClick={recoverStorage}>Retry recovery</button></>}
            {storageReady && organizationNotice}
          </div>}
          {workspaceTab === "shared" ? (
            <SharedCountersView groups={sharedGroups} />
          ) : <div className="counter-folders">
            <nav className="folder-breadcrumbs" aria-label="Folder path">
              <button type="button" className={!currentFolder ? "active" : ""} onClick={() => setCurrentFolder(null)} onDragOver={(event) => event.preventDefault()} onDrop={(event) => acceptFolderDrop(event, null)}><Folder /> My counters</button>
              {folderSegments.map((segment, index) => {
                const path = folders.filter((folder) => folderSegments.slice(0, index + 1).join("/") === folderPath(folder.id, folders)).at(-1)?.id || null;
                return <span key={path || segment}><ChevronRight /><button type="button" className={path === currentFolder ? "active" : ""} onClick={() => setCurrentFolder(path)} onDragOver={(event) => event.preventDefault()} onDrop={(event) => acceptFolderDrop(event, path)}>{segment}</button></span>;
              })}
            </nav>
            {childFolders.length > 0 && <div className="folder-grid">
              {childFolders.map((folder) => {
                const count = counters.filter((counter) => descendants(folder.id).has(counter.folderId)).length;
                const name = folder.name;
 return <div role="button" tabIndex={0} draggable className="folder-tile" key={folder.id} onClick={() => setCurrentFolder(folder.id)} onKeyDown={(event) => { if ((event.key === "Enter" || event.key === " ") && event.target === event.currentTarget) { event.preventDefault(); setCurrentFolder(folder.id); } if (event.key.toLowerCase() === "r") { event.preventDefault(); setRenamingFolder(folder.id); setNewFolderName(folder.name); setNewFolderOpen(true); } if (event.key === "Delete" || event.key === "Backspace") { event.preventDefault(); deleteLocalFolder(folder.id); } }} onDragStart={(event) => { setDraggedFolder(folder.id); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/tally-folder", folder.id); }} onDragEnd={() => setDraggedFolder("")} onDragOver={(event) => { const source = draggedFolder || event.dataTransfer.getData("text/tally-folder"); if (!source || (source !== folder.id && !descendants(source).has(folder.id))) { event.preventDefault(); event.currentTarget.classList.add("drag-over"); } }} onDragLeave={(event) => event.currentTarget.classList.remove("drag-over")} onDrop={(event) => { event.currentTarget.classList.remove("drag-over"); acceptFolderDrop(event, folder.id); }}><span><Folder /></span><b>{name}</b><small>{count} {count === 1 ? "counter" : "counters"}</small><button type="button" className="folder-rename" aria-label={`Rename folder ${name}`} onClick={(event) => { event.stopPropagation(); setRenamingFolder(folder.id); setNewFolderName(folder.name); setNewFolderOpen(true); }}>Rename</button><button type="button" className="folder-delete" aria-label={`Delete folder ${name}`} onClick={(event) => { event.stopPropagation(); if (confirm(`Delete “${name}”? ${count} direct counters will move to ${currentFolder ? "this folder" : "My counters"}; child folders and their subtrees will be preserved and promoted.`)) deleteLocalFolder(folder.id); }}><Trash2 /></button></div>;
              })}
            </div>}
            {!displayedCounters.length && !childFolders.length && counters.length > 0 && <div className="counter-filter-empty"><Search /><b>{filteringCounters ? "No counters found" : "This folder is empty"}</b><span>{filteringCounters ? "Try another search or tag." : "Drag a counter here or create one in this folder."}</span></div>}
            <div className={`grid columns-${preferences.columns}`}>
              {displayedCounters.map(renderCounterCard)}
              <button className="new-card" onClick={create}>
              <span><Plus /></span><strong>Add another counter</strong><small>Start tracking something new</small>
              </button>
            </div>
          </div>}
        </section>
      </main>
      <footer data-super-zone="bottom">
        <span>Built for the little things that add up.</span>
        <SuperZoneContent
          zone="bottom"
          items={superSettings.uiCustomizations.items}
          counters={counters}
          history={sessionHistory}
          onRemove={superEditorOpen ? removeSuperItem : null}
          onUpdate={superEditorOpen ? updateSuperItem : null}
        />
        <div>
          <span>
            {session && cloudSyncAllowed
              ? "Saved on this device and synced to the cloud"
              : "Saved automatically on this device"}
          </span>
          <a
            href="https://github.com/supersnug/tally-counter"
            target="_blank"
            rel="noreferrer"
          >
            View on GitHub
          </a>
        </div>
      </footer>
      {editing && (
        <Editor
          draft={editing}
          setDraft={setEditing}
          isNew={
            !editingTrash &&
            !counters.some((counter) => counter.id === editing.id)
          }
          showLocalOption={
            Boolean(session) && (!editingTrash || preferences.syncTrash)
          }
          folderOptions={folders}
          superCustomization={
            superSettings.counterCustomizations?.[String(editing.id)]
          }
          script={
            scripts[String(editing.id)] || {
              language: "tallyscript",
              source: "",
            }
          }
          onScriptChange={(changes) => saveScript(editing.id, changes)}
          onRunScript={(source, language) =>
            executeScript(editing, source, language, editingTrash)
          }
          scriptRunning={runningScripts.has(String(editing.id))}
          scriptError={scriptErrors[String(editing.id)] || ""}
          onStopScript={() => stopScript(editing.id)}
          onSuperCustomization={(customization) =>
            setSuperSettings((current) => ({
              ...current,
              counterCustomizations: {
                ...current.counterCustomizations,
                [String(editing.id)]: customization,
              },
            }))
          }
          onClose={() => {
            setEditing(null);
            setEditingTrash(false);
          }}
          onSave={save}
        />
      )}
      {embedding && (
        <EmbedBuilder counter={embedding} onClose={() => setEmbedding(null)} />
      )}
      {sharingCounter && (
        <ShareCounterModal
          counter={sharingCounter}
          script={
            scripts[String(sharingCounter.id)]?.source?.trim()
              ? scripts[String(sharingCounter.id)]
              : null
          }
          customization={
            Object.keys(
              superSettings.counterCustomizations?.[
                String(sharingCounter.id)
              ] || {},
            ).length
              ? superSettings.counterCustomizations[String(sharingCounter.id)]
              : null
          }
          pinRequired={copySharing.settings.copySharingPinEnabled}
          onSend={copySharing.sendCounter}
          onClose={() => setSharingCounter(null)}
        />
      )}
      {menu === "settings" && (
        <AppSettings
          counters={counters}
          history={sessionHistory}
          theme={theme}
          preferences={preferences}
          superSettings={superSettings}
          scripts={scripts}
          trash={trash}
          folders={folders}
          destinationRevision={workspaceDigest({ counters, trash, folders, preferences, superSettings, scripts })}
          onStartSuperEditor={() => {
            setMenu(null);
            setSuperEditorOpen(true);
          }}
          onSuperSettings={setSuperSettings}
          onPreferences={setPreferences}
          onImport={importBackup}
          onThemeChange={onThemeChange}
          onClose={() => setMenu(null)}
        />
      )}
      {menu === "trash" && (
        <TrashModal
          items={trash}
          showBounds={preferences.showBounds}
          showLocalBanner={Boolean(session) && preferences.syncTrash}
         onChange={changeTrash}
         onReset={(counter) => {
           const result = applyCounterCommand(counter, { type: "reset" });
           if (result.status !== "accepted") return;
           setTrash((items) => items.map((item) => item.id === counter.id ? { ...result.counter, deletedAt: item.deletedAt } : item));
           const transition = { ...result.transition, name: counter.name, retained: true };
           setHistory((log) => appendActivityEntry(log, transition));
         }}
          onEdit={(counter) => {
            setMenu(null);
            edit(counter, true);
          }}
          onEmbed={setEmbedding}
          onRestore={restoreCounter}
          onDelete={(counter) => permanentlyDeleteTrashCounters([counter])}
          onDeleteAll={() => permanentlyDeleteTrashCounters(trash)}
          onClose={() => setMenu(null)}
        />
      )}
      {menu === "stats" && (
        <StatsModal
          history={sessionLedger}
          counters={counters}
          superItems={superSettings.uiCustomizations.items}
          resets={statResets}
          onResetStat={(key) => setStatResets((r) => ({ ...r, [key]: buildStatisticResetBaseline(key, counters) }))}
          onResetAll={() => {
            const now = Date.now();
            setStatResets({ actions: now, net: now, distance: now, active: now, activeCounters: buildStatisticResetBaseline("activeCounters", counters, now), increments: now, decrements: now, resets: now, completedGoals: buildStatisticResetBaseline("completedGoals", counters, now) });
          }}
          onClose={() => setMenu(null)}
        />
      )}
      {menu === "history" && (
        <HistoryModal
          counters={counters}
          history={history}
          redoStack={redoStack}
          selectedId={historyCounterId}
          onSelectedId={setHistoryCounterId}
          onUndo={undoLatest}
          onRedo={redoLatest}
           onClear={(selectedId) => {
             if (!selectedId || !window.confirm("Delete this counter's local history?")) return;
              clearHistory(selectedId);
           }}
           onClearAll={() => {
             if (!history.length || !window.confirm("Delete all local activity history? Counter values and session statistics will not change.")) return;
              clearAllHistory();
           }}
          quarantineCount={historyQuarantine.length}
          persistenceStatus={activityPersistenceStatus}
          onDeleteQuarantine={() => setHistoryQuarantine([])}
          onExportQuarantine={() => {
            const blob = new Blob([JSON.stringify(historyQuarantine, null, 2)], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = "tally-activity-quarantine.json";
            link.click();
            URL.revokeObjectURL(url);
          }}
          onClose={() => setMenu(null)}
        />
      )}
      {newFolderOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setNewFolderOpen(false)}>
          <form className="modal folder-create-modal" onSubmit={(event) => { event.preventDefault(); renamingFolder ? renameFolder() : createFolder(); }}>
            <div className="modal-head"><div><span>{renamingFolder ? "RENAME FOLDER" : "NEW FOLDER"}</span><h2>{renamingFolder ? "Rename folder" : "Create a folder"}</h2></div><button type="button" onClick={() => { setNewFolderOpen(false); setRenamingFolder(null); }}><X /></button></div>
            <p>{currentFolder ? <>This folder will be created inside <b>{currentFolderPath}</b>.</> : "This folder will be created in My counters."}</p>
            <label>Folder name<input autoFocus value={newFolderName} onChange={(event) => setNewFolderName(event.target.value)} placeholder="e.g. Fitness" /></label>
            <div className="modal-footer"><button className="cancel" type="button" onClick={() => { setNewFolderOpen(false); setRenamingFolder(null); }}>Cancel</button><button className="save" type="submit" disabled={!newFolderName.trim() || newFolderName.includes("/")}><FolderPlus /> {renamingFolder ? "Rename folder" : "Create folder"}</button></div>
          </form>
        </div>
      )}
      {pendingPermanentDelete && (
        <div
          className="modal-backdrop trash-confirm-backdrop"
          onMouseDown={(event) =>
            event.target === event.currentTarget &&
            cancelPermanentDelete()
          }
        >
          <div
            className="modal trash-confirm-modal"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="active-delete-confirm-title"
          >
            <div className="modal-head">
              <div>
                <span>PERMANENT DELETE</span>
                <h2 id="active-delete-confirm-title">
                  Delete “{pendingPermanentDelete.name}” forever?
                </h2>
              </div>
                <button onClick={cancelPermanentDelete}>
                <X />
              </button>
            </div>
            <p>
              Trash is turned off, so this counter cannot be restored after it
              is deleted.
            </p>
            <div className="modal-footer">
              <button
                className="cancel"
                  onClick={cancelPermanentDelete}
              >
                Cancel
              </button>
              <button
                className="save trash-confirm-delete"
                 onClick={confirmPermanentDelete}
              >
                <Trash2 /> Delete forever
              </button>
            </div>
          </div>
        </div>
      )}
      {authOpen && (
        <AuthModal
          session={session}
          sessionGeneration={sessionGeneration.current}
          configured={supabaseConfigured}
          syncStatus={cloudSyncAllowed ? syncStatus : "Sync paused"}
          cloudSyncAllowed={cloudSyncAllowed}
          onDeleted={() => {
            setAuthOpen(false);
            setAuthNotice(
              "Your account and cloud data were deleted. Your counters and settings remain saved on this device.",
            );
          }}
          onClose={() => setAuthOpen(false)}
        />
      )}
      {syncConflict && cloudSyncAllowed && (
        <SyncConflictModal
          deviceCount={syncConflict.deviceCounters.length}
          cloudCount={syncConflict.cloudCounters.length}
          onChoose={resolveSyncConflict}
          singletonChoices={singletonChoices}
          onSingletonChange={(key, value) => setSingletonChoices((current) => ({ ...current, [key]: value }))}
        />
      )}
      {superEditorOpen && (
        <SuperEditorPane
          counters={counters}
          value={superSettings.uiCustomizations}
          onChange={(uiCustomizations) =>
            setSuperSettings((current) => ({ ...current, uiCustomizations }))
          }
          onClose={() => setSuperEditorOpen(false)}
        />
      )}
      <CopySharePrompt
        incoming={copySharing.incoming[0]}
        outcome={copySharing.outcomes[0]}
        onAccept={acceptCounterCopy}
        onDeny={denyCounterCopy}
        onAcknowledge={(share) => copySharing.acknowledgeShare(share.id)}
      />
      <GroupInvitePrompt groups={sharedGroups} />
    </div>
  );
}
