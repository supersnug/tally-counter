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
import { useEffect } from 'react';
import { persistBundleState } from '../features/counters/bundle';

export function useBundlePersistence({ storage, hydrated, counters, trash, scripts, customizations, onError }) {
  useEffect(() => {
    if (!hydrated) return;
    try { persistBundleState(storage, { active: counters, retained: trash, scripts, customizations }); }
    catch { onError(); }
  }, [storage, hydrated, counters, trash, scripts, customizations, onError]);
}
