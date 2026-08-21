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
import { isCurrentSession, resolveConflict } from "../features/settings/sync";

describe("synchronization conflict resolution", () => {
  it("rejects revoked sessions and stale acknowledgements", () => {
    expect(isCurrentSession({ sessionGeneration: 2, baseRevision: 4 }, 2, 4)).toBe(true);
    expect(isCurrentSession({ sessionGeneration: 1, baseRevision: 4 }, 2, 4)).toBe(false);
    expect(isCurrentSession({ sessionGeneration: 2, baseRevision: 3 }, 2, 4)).toBe(false);
  });
  it("keeps non-overlapping records and applies singleton authority", () => {
    const result = resolveConflict({ counters: [{ id: "device", value: 1 }], folders: [], preferences: { density: "compact" }, workspace: { device: true } }, { counters: [{ id: "cloud", value: 2 }], folders: [], preferences: { density: "spacious" }, workspace: { cloud: true } }, "merge", 3, 3, { preferences: "device" });
    expect(result.state).toBe("ready");
    expect(result.workspace.counters.map((item: { id: string }) => item.id)).toEqual(["device", "cloud"]);
    expect(result.workspace.preferences.density).toBe("compact");
  });
});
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
