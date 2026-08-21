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

describe("counter progress and identity normalization", () => {
  it("deduplicates tags by normalized identity while keeping first spelling", () => {
    expect(normalizeTags([" Ideas ", "ideas", "ＩＤＥＡＳ", "Work"])).toEqual(["Ideas", "Work"]);
    expect(sanitize({ tags: ["Urgent", "urgent"], value: 1, start: 0, plusStep: 1, minusStep: 1 }).tags).toEqual(["Urgent"]);
  });
  it("uses the incomplete-side limit when start is beyond the first goal", () => {
    const counter = { value: 5, start: 20, plusStep: 1, minusStep: 1, goals: [10, 30], goalDirection: "more", min: 0, max: 40 };
    expect(directionalProgress(counter).next).toBe(50);
    expect(directionalProgress({ ...counter, value: 40 }).complete).toBe(true);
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
