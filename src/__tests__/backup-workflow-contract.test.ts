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
import { createBackup } from "../features/settings/backup";
import { createImportPlan, prepareImport } from "../features/settings/backupImport";

describe("backup workflow scope", () => {
  it("round-trips scoped data while excluding history and account data", () => {
    const backup = createBackup({ counters: [{ id: "a", name: "A", value: 1, start: 0, plusStep: 1, minusStep: 1, goals: [], goalDirection: "more", min: null, max: null, color: "#ef6a47" }], folders: [], history: ["private"], account: { id: "private" } }, "counters", { selectedIds: ["a"] });
    const session = prepareImport(backup, "counters", "same");
    expect(session.excluded).toContain("history");
    expect(session.excluded).toContain("account/share/group/embed data");
    expect(createImportPlan({ counters: [], folders: [], trash: [], preferences: {}, superSettings: {}, scripts: {}, revision: "same" }, session).state.counters).toHaveLength(1);
  });
});
