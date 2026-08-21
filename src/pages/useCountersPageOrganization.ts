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
import { useMemo, type DragEvent } from 'react';
import { folderPath, normalizeTags, type Folder as FolderRecord, validateFolders } from '../features/counters/organization';
import { sanitize, type AnyRecord } from '../features/counters/model';

type SetState<T> = (value: T | ((current: T) => T)) => void;

export const COUNTERS_PAGE_ORGANIZATION_RESPONSIBILITIES = [
  'search-and-filter',
  'folder-navigation',
  'folder-lifecycle',
  'counter-placement',
] as const;

export function useCountersPageOrganization({
  counters,
  folders,
  currentFolder,
  counterSearch,
  tagFilter,
  draggedFolder,
  draggedCounterId,
  newFolderName,
  renamingFolder,
  setCounters,
  setFolders,
  setCurrentFolder,
  setDraggedFolder,
  setDraggedCounterId,
  setNewFolderName,
  setNewFolderOpen,
  setRenamingFolder,
  setOrganizationNotice,
}: {
  counters: AnyRecord[];
  folders: FolderRecord[];
  currentFolder: string | null;
  counterSearch: string;
  tagFilter: string;
  draggedFolder: string;
  draggedCounterId: string | number | null;
  newFolderName: string;
  renamingFolder: string | null;
  setCounters: SetState<AnyRecord[]>;
  setFolders: SetState<FolderRecord[]>;
  setCurrentFolder: SetState<string | null>;
  setDraggedFolder: SetState<string>;
  setDraggedCounterId: SetState<string | number | null>;
  setNewFolderName: SetState<string>;
  setNewFolderOpen: SetState<boolean>;
  setRenamingFolder: SetState<string | null>;
  setOrganizationNotice: SetState<string>;
}) {
  const tags = useMemo(() => [...new Set(counters.flatMap((counter) => normalizeTags(counter.tags)))].sort(), [counters]);
  const normalizedSearch = counterSearch.trim().toLowerCase();
  const filteringCounters = Boolean(normalizedSearch || tagFilter !== 'all');
  const currentFolderPath = folderPath(currentFolder, folders);
  const descendants = (id: string | null) => {
    if (!id) return new Set<string>(folders.filter((folder) => !folder.parentId).map((folder) => folder.id));
    const result = new Set([id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const folder of folders) {
        if (folder.parentId && result.has(folder.parentId) && !result.has(folder.id)) {
          result.add(folder.id);
          changed = true;
        }
      }
    }
    return result;
  };
  const inCurrentTree = (folderId: string | null) => !currentFolder || descendants(currentFolder).has(String(folderId));
  const visibleCounters = counters.filter((counter) => {
    const searchable = [counter.name, folderPath(counter.folderId || null, folders), ...normalizeTags(counter.tags)].join(' ').toLowerCase();
    return (!normalizedSearch || searchable.includes(normalizedSearch)) && inCurrentTree(counter.folderId || null) && (tagFilter === 'all' || normalizeTags(counter.tags).some((tag) => tag.toLowerCase() === tagFilter.toLowerCase()));
  });
  const displayedCounters = filteringCounters ? visibleCounters : visibleCounters.filter((counter) => (counter.folderId || null) === currentFolder);
  const childFolders = filteringCounters ? [] : folders.filter((folder) => folder.parentId === currentFolder);
  const folderSegments = currentFolderPath.split('/').filter(Boolean);

  const moveCounterToFolder = (id: string | number, folderId: string | null) => {
    setCounters((items) => items.map((counter) => String(counter.id) === String(id) ? sanitize({ ...counter, folderId }) : counter));
    setDraggedCounterId(null);
  };
  const moveFolderToFolder = (source: string, destination: string | null) => {
    if (!source || source === destination || descendants(source).has(destination || '')) return;
    try { setFolders(validateFolders(folders.map((folder) => folder.id === source ? { ...folder, parentId: destination } : folder))); }
    catch (error) { setOrganizationNotice(error instanceof Error ? error.message : 'Folder move failed.'); return; }
    setDraggedFolder('');
  };
  const acceptFolderDrop = (event: DragEvent, folder: string | null) => {
    event.preventDefault();
    const sourceFolder = draggedFolder || event.dataTransfer.getData('text/tally-folder');
    if (sourceFolder) { moveFolderToFolder(sourceFolder, folder); return; }
    const id = draggedCounterId ?? event.dataTransfer.getData('text/tally-counter-id');
    if (id !== '' && id != null) moveCounterToFolder(id, folder);
  };
  const createFolder = () => {
    const name = newFolderName.trim();
    if (!name || name.includes('/')) return;
    try { setFolders((current) => validateFolders([...current, { id: crypto.randomUUID(), name, parentId: currentFolder }])); }
    catch (error) { setOrganizationNotice(error instanceof Error ? error.message : 'Folder creation failed.'); return; }
    setNewFolderName(''); setNewFolderOpen(false);
  };
  const renameFolder = () => {
    if (!renamingFolder) return;
    const name = newFolderName.trim();
    if (!name || name.includes('/')) return;
    try { setFolders((current) => validateFolders(current.map((folder) => folder.id === renamingFolder ? { ...folder, name } : folder))); setNewFolderName(''); setRenamingFolder(null); setNewFolderOpen(false); }
    catch (error) { setOrganizationNotice(error instanceof Error ? error.message : 'Folder rename failed.'); }
  };
  const deleteLocalFolder = (folder: string) => {
    try {
      setFolders((current) => validateFolders(current.filter((item) => item.id !== folder).map((item) => item.parentId === folder ? { ...item, parentId: current.find((parent) => parent.id === folder)?.parentId || null } : item)));
      setCounters((items) => items.map((counter) => counter.folderId === folder ? { ...counter, folderId: folders.find((item) => item.id === folder)?.parentId || null } : counter));
      if (currentFolder === folder) setCurrentFolder(null);
    } catch (error) { setOrganizationNotice(error instanceof Error ? error.message : 'Folder deletion failed.'); }
  };
  return { tags, filteringCounters, currentFolderPath, descendants, displayedCounters, childFolders, folderSegments, moveCounterToFolder, acceptFolderDrop, createFolder, renameFolder, deleteLocalFolder };
}
