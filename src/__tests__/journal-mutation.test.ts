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
 import { describe, expect, it } from "vitest";
import { appendEligibleSyncJournal } from "../features/settings/backupImport";
import { appendJournal } from "../features/settings/sync";

const storage = () => {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) || null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) } as unknown as Storage;
};

describe("shared journal mutation boundary", () => {
  it("deduplicates backup and sync mutations by operation identity", () => {
    const target = storage();
    appendJournal(target, { operationId: "one", state: "pending" });
    appendEligibleSyncJournal(target, { operationId: "one", state: "acknowledged" });
    expect(JSON.parse(target.getItem("tally-sync-journal") || "[]")).toEqual([{ operationId: "one", state: "acknowledged" }]);
  });
});
