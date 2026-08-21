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
import { selectHistoryCandidate } from "../pages/countersPageWorkflows";

describe("history workflow candidate selection", () => {
  const counters = [{ id: "first" }, { id: "second" }];
  it("selects the newest eligible candidate globally", () => expect(selectHistoryCandidate({ first: { undo: [{ value: 1, time: 10 }] }, second: { undo: [{ value: 2, time: 20 }] } }, counters, null, "undo")).toMatchObject({ id: "second", value: 2, time: 20 }));
  it("restricts candidates to the selected counter", () => expect(selectHistoryCandidate({ first: { undo: [{ value: 1, time: 10 }] }, second: { undo: [{ value: 2, time: 20 }] } }, counters, "first", "undo")).toMatchObject({ id: "first", value: 1, time: 10 }));
  it("selects from the requested redo branch", () => expect(selectHistoryCandidate({ first: { undo: [{ value: 1, time: 30 }], redo: [{ value: 3, time: 40 }] }, second: { redo: [{ value: 2, time: 20 }] } }, counters, null, "redo")).toMatchObject({ id: "first", value: 3, time: 40 }));
  it("excludes unavailable counters and resolves equal times deterministically", () => {
    expect(selectHistoryCandidate({ missing: { undo: [{ value: 9, time: 99 }] }, first: { undo: [{ value: 1, time: 10 }] } }, counters, null, "undo")).toMatchObject({ id: "first" });
    const branches = { first: { undo: [{ value: 1, time: 10 }] }, second: { undo: [{ value: 2, time: 10 }] } };
    expect(selectHistoryCandidate(branches, counters, null, "undo")).toMatchObject({ id: "first" });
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
