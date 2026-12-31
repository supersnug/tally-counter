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

// @ts-nocheck
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('release database evidence workflow', () => {
  it('always runs the real local reset and multi-user harness', () => {
    const workflow = readFileSync('.github/workflows/release-evidence.yml', 'utf8');
    const databaseJob = workflow.slice(workflow.indexOf('  database-evidence:'));
    expect(databaseJob).not.toMatch(/if:.*SUPABASE_EVIDENCE_ENABLED/);
    expect(databaseJob).toContain('npx supabase db reset --local');
    expect(databaseJob).toContain('npm run verify:local-db');
    expect(databaseJob).not.toContain('Database evidence is enabled');
  });
});
