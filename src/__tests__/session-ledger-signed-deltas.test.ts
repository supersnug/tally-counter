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
import { calculateSessionStats } from "../features/stats/sessionLedger";

describe("session statistic reset deltas", () => {
  it("keeps Active Counters and Completed Goals signed after reset", () => {
    const counters = [{ id: "a", value: 10, goals: [5], goalDirection: "more" }];
    const stats = calculateSessionStats([], counters, { activeCounters: 3, completedGoals: 2 });
    expect(stats.activeCounters).toBe(-2);
    expect(stats.completedGoals).toBe(-1);
  });

  it("counts only active counters and resolves ties by earliest activity", () => {
    const stats = calculateSessionStats([
      { id: "deleted", time: 1 },
      { id: "a", time: 4 },
      { id: "b", time: 3 },
      { id: "a", time: 5 },
      { id: "b", time: 6 },
    ], [{ id: "b" }, { id: "a" }]);
    expect(stats.mostActiveId).toBe("b");
    expect(stats.mostActiveCount).toBe(2);
  });
});
