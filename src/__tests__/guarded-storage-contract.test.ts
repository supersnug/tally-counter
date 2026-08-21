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
import { guardedRawRead, guardedRawWrite, guardedRead } from "../shared/persistence/guardedStorage";

describe("guarded storage recovery", () => {
  it("preserves prior state across malformed, unavailable, security, and serialization failures", () => {
    const fallback = { records: [{ id: "safe" }] };
    expect(guardedRead({ getItem: () => "not-json" } as unknown as Storage, "state", fallback, (value): value is typeof fallback => Boolean(value && typeof value === "object" && Array.isArray((value as typeof fallback).records)))).toMatchObject({ ok: false, reason: "malformed", value: fallback });
    expect(guardedRawRead(null, "state", "safe")).toMatchObject({ ok: false, reason: "unavailable", value: "safe" });
    const security = { getItem: () => { throw Object.assign(new Error(), { name: "SecurityError" }); }, setItem: () => {}, removeItem: () => {} } as unknown as Storage;
    expect(guardedRawRead(security, "state", "safe")).toMatchObject({ ok: false, reason: "unavailable" });
    const blocked = { setItem: () => { throw new TypeError("cyclic"); }, getItem: () => null, removeItem: () => {} } as unknown as Storage;
    expect(guardedRawWrite(blocked, "state", "next", "safe")).toMatchObject({ ok: false, reason: "serialization", value: "safe" });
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
