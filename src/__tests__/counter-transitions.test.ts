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
import { applyLimitEdit } from "../features/counters/operations";
import { counterSaveTransitions } from "../pages/countersPageWorkflows";

describe("counter transition history", () => {
  it("records one quick-limit clamp in history and session", () => {
    const result = applyLimitEdit({ id: "quick", value: 30, start: 0, plusStep: 1, minusStep: 1, goals: [], goalDirection: "more", min: null, max: null }, 5, 20, "limit-op", 10);
    expect(result.status).toBe("accepted");
    const transitions = counterSaveTransitions({ value: 30 }, result.counter, (result as any).transition, 10);
    expect(transitions.history).toHaveLength(1);
    expect(transitions.session).toHaveLength(1);
    expect(transitions.history[0].kind).toBe("limit-induced clamp");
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
