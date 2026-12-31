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
import { syncStatusCopy, workspaceFromCloudRecord } from "../features/settings/sync";

describe("cloud workspace projection and status", () => {
  it("uses truthful status-specific signed-in copy", () => {
    expect(syncStatusCopy("Saving · Offline")).toBe("Saving · Offline");
    expect(syncStatusCopy("Conflict")).toBe("Conflict");
    expect(syncStatusCopy("Error")).toBe("Error");
    expect(syncStatusCopy("Synchronized")).toBe("Up to date");
  });
  it("projects the authoritative cloud workspace", () => {
    const cloud = workspaceFromCloudRecord({ counters: [{ id: "cloud", value: 2 }], folders: [{ id: "f", name: "Cloud", parentId: null }], preferences: { columns: "2" }, tally_super: { uiCustomizations: { items: [] }, counterCustomizations: { cloud: { parts: {} } } }, scripts: { cloud: { language: "tallyscript", source: "add" } } });
    expect(cloud.counters).toHaveLength(1);
    expect(cloud.folders[0].name).toBe("Cloud");
    expect(cloud.scripts.cloud.source).toBe("add");
    expect(cloud.counterCustomizations.cloud).toEqual({ parts: {} });
  });
});
