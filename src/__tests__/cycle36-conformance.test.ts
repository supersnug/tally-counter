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
import { normalizeTags, sanitize } from "../features/counters/model";
import { directionalProgress } from "../features/counters/progress";
import { syncStatusCopy, workspaceFromCloudRecord } from "../features/settings/sync";
import { applyLimitEdit } from "../features/counters/operations";
import { counterSaveTransitions } from "../pages/countersPageWorkflows";

describe("cycle 36 conformance regressions", () => {
  it("deduplicates tags by normalized identity while keeping first spelling", () => {
    expect(normalizeTags([" Ideas ", "ideas", "ＩＤＥＡＳ", "Work"])).toEqual(["Ideas", "Work"]);
    expect(sanitize({ tags: ["Urgent", "urgent"], value: 1, start: 0, plusStep: 1, minusStep: 1 }).tags).toEqual(["Urgent"]);
  });

  it("uses the incomplete-side limit when the start is beyond the first goal", () => {
    const counter = { value: 5, start: 20, plusStep: 1, minusStep: 1, goals: [10, 30], goalDirection: "more", min: 0, max: 40 };
    expect(directionalProgress(counter).next).toBe(50);
    expect(directionalProgress({ ...counter, value: 40 }).complete).toBe(true);
  });

  it("uses truthful status-specific signed-in copy", () => {
    expect(syncStatusCopy("Saving · Offline")).toBe("Saving · Offline");
    expect(syncStatusCopy("Conflict")).toBe("Conflict");
    expect(syncStatusCopy("Error")).toBe("Error");
    expect(syncStatusCopy("Synchronized")).toBe("Up to date");
  });

  it("records one quick-limit clamp in history and session", () => {
    const result = applyLimitEdit({ id: "quick", value: 30, start: 0, plusStep: 1, minusStep: 1, goals: [], goalDirection: "more", min: null, max: null }, 5, 20, "limit-op", 10);
    expect(result.status).toBe("accepted");
    const transitions = counterSaveTransitions({ value: 30 }, result.counter, (result as any).transition, 10);
    expect(transitions.history).toHaveLength(1);
    expect(transitions.session).toHaveLength(1);
    expect(transitions.history[0].kind).toBe("limit-induced clamp");
  });

  it("projects the authoritative cloud workspace for actionable conflicts", () => {
    const cloud = workspaceFromCloudRecord({ counters: [{ id: "cloud", value: 2 }], folders: [{ id: "f", name: "Cloud", parentId: null }], preferences: { columns: "2" }, tally_super: { uiCustomizations: { items: [] }, counterCustomizations: { cloud: { parts: {} } } }, scripts: { cloud: { language: "tallyscript", source: "add" } } });
    expect(cloud.counters).toHaveLength(1);
    expect(cloud.folders[0].name).toBe("Cloud");
    expect(cloud.scripts.cloud.source).toBe("add");
    expect(cloud.counterCustomizations.cloud).toEqual({ parts: {} });
  });
});
