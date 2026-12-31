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

import { TRASH_LIFETIME, type AnyRecord } from './model';
import { expireTrash } from './bundle';

export type TrashPurgeState = {
  active: AnyRecord[];
  retained: AnyRecord[];
  scripts: AnyRecord;
  customizations: AnyRecord;
};

export function purgeExpiredTrash(state: TrashPurgeState, now = Date.now()) {
  const expiredIds = new Set(
    state.retained
      .filter((item) => Number(item.retainedUntil || Number(item.deletedAt) + TRASH_LIFETIME) <= now)
      .map((item) => String(item.id)),
  );
  if (!expiredIds.size) return { expiredIds, state };
  return {
    expiredIds,
    state: {
      active: state.active,
      retained: expireTrash(state.retained, now),
      scripts: Object.fromEntries(Object.entries(state.scripts).filter(([id]) => !expiredIds.has(String(id)))),
      customizations: Object.fromEntries(Object.entries(state.customizations).filter(([id]) => !expiredIds.has(String(id)))),
    },
  };
}
