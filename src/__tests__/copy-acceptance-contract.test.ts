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
import { buildLocalCopyBundle, commitLocalCopyAtomically, readCopyAcceptanceJournal, writeCopyAcceptanceJournal } from "../features/sharing/copyAcceptance";

const storage = () => { const values = new Map<string, string>(); return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) } as unknown as Storage; };
const journal = { version: 1 as const, requestId: "7", operationId: "11111111-1111-4111-8111-111111111111", destinationId: "22222222-2222-4222-8222-222222222222", localOnly: true, includeScript: false, includeCustomization: false, stage: "claimed" as const };

describe("copy acceptance persistence", () => {
  it("persists a copy exactly once and rejects malformed acceptance records", () => {
    const store = storage();
    writeCopyAcceptanceJournal(store, journal);
    expect(readCopyAcceptanceJournal(store, "7")?.stage).toBe("claimed");
    const bundle = buildLocalCopyBundle({ id: "7", state: "Pending", mode: "local", operationId: journal.operationId, destinationId: journal.destinationId, offeredScript: false, offeredCustomization: false, counter: { name: "Copied", value: 4, start: 0, plusStep: 1, minusStep: 1, goals: [], goalDirection: "more", min: null, max: null, color: "#ef6a47" } }, journal);
    const current = { active: [{ id: journal.destinationId, value: 0 }], retained: [], scripts: {}, customizations: {} };
    const first = commitLocalCopyAtomically(store, current, bundle, journal);
    const second = commitLocalCopyAtomically(store, first, bundle, { ...journal, stage: "persisted" });
    expect(second.active.filter((item) => item.id === journal.destinationId)).toHaveLength(1);
    store.setItem("tally-copy-acceptance-journal", "{bad");
    expect(readCopyAcceptanceJournal(store)).toBeNull();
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
