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
import { describe, expect, it } from 'vitest';
import { isTransientBootstrapFailure, run, runWithTransientRetry } from '../../scripts/run-local-database-ci.mjs';

describe('local database CI harness boundaries', () => {
  it('only retries known bootstrap convergence failures', () => {
    expect(isTransientBootstrapFailure({ code: 1, output: 'LegacyGoChildError: failed to bootstrap the local database' })).toBe(true);
    expect(isTransientBootstrapFailure({ code: 1, output: 'connection refused while waiting for health check' })).toBe(true);
    expect(isTransientBootstrapFailure({ code: 1, output: 'migration failed: duplicate column' })).toBe(false);
    expect(isTransientBootstrapFailure({ code: 0, output: 'LegacyGoChildError' })).toBe(false);
  });

  it('times out and terminates hung commands with redacted evidence', async () => {
    const started = Date.now();
    const nodeExecutable = (globalThis as typeof globalThis & { process: { execPath: string } }).process.execPath;
    const result = await run(nodeExecutable, ['-e', 'setInterval(() => {}, 1000)'], { timeoutMs: 25 });
    expect(Date.now() - started).toBeLessThan(3000);
    expect(result.code).not.toBe(0);
    expect(result.timedOut).toBe(true);
    expect(result.output).toMatch(/command timeout after 25ms/);
  });

  it('limits timeout retries and does not retry schema failures', async () => {
    let attempts = 0;
    const result = await runWithTransientRetry('ignored', [], {
      runImpl: async () => {
        attempts += 1;
        return { code: 124, timedOut: true, output: '[command timeout]' };
      },
    });
    expect(attempts).toBe(3);
    expect(result.attempts).toHaveLength(3);
    expect(isTransientBootstrapFailure({ code: 1, output: 'migration failed: duplicate column' }, { allowTimeout: true })).toBe(false);
  });
});
