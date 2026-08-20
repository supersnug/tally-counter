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
 // @ts-expect-error Vitest's browser-oriented project types do not include Node modules.
 import { readFileSync } from "node:fs";
 // @ts-expect-error Vitest's browser-oriented project types do not include Node modules.
 import { resolve } from "node:path";
 import { describe, expect, it } from "vitest";

 declare const process: { cwd(): string };

 describe("release evidence workflow contract", () => {
   it("keeps every release step directly under the job steps list", () => {
     const workflow = readFileSync(resolve(process.cwd(), ".github/workflows/release-evidence.yml"), "utf8");
     expect(workflow).toMatch(/^      - run: npm run e2e -- /m);
     expect(workflow).not.toMatch(/^        - run: npm run e2e -- /m);
   });
 });
