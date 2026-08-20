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
import { BUNDLE_STORAGE_KEY, hydrateBundleState } from "../features/counters/bundle";

type RecordReader = (key: string) => any[];
type RawReader = (key: string) => string | null;

/** Reads the aggregate before CountersPage renders, quarantining malformed records. */
export function readPersistedActiveCounters(storage: Storage, fallback: any[], readRecords: RecordReader, readRaw: RawReader) {
  const readMap = (key: string) => {
    try {
      const value = JSON.parse(readRaw(key) || "{}");
      return value && typeof value === "object" && !Array.isArray(value) ? value : {};
    } catch {
      return {};
    }
  };
  return hydrateBundleState(storage, {
    active: fallback,
    retained: readRecords("tally-trash"),
    scripts: readMap("tally-scripts"),
    customizations: readMap("tally-counter-customizations"),
  }).active;
}

export const persistedBundleKey = BUNDLE_STORAGE_KEY;
