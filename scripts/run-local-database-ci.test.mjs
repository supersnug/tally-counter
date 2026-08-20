import assert from 'node:assert/strict';
import process from 'node:process';
import test from 'node:test';
import { isTransientBootstrapFailure, run, runWithTransientRetry } from './run-local-database-ci.mjs';

test('only known bootstrap convergence failures are retryable', () => {
  assert.equal(isTransientBootstrapFailure({ code: 1, output: 'LegacyGoChildError: failed to bootstrap the local database' }), true);
  assert.equal(isTransientBootstrapFailure({ code: 1, output: 'connection refused while waiting for health check' }), true);
  assert.equal(isTransientBootstrapFailure({ code: 1, output: 'migration failed: duplicate column' }), false);
  assert.equal(isTransientBootstrapFailure({ code: 0, output: 'LegacyGoChildError' }), false);
});

test('hung commands time out, terminate, and resolve with redacted evidence', async () => {
  const started = Date.now();
  const result = await run(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { timeoutMs: 25 });
  assert.ok(Date.now() - started < 3000);
  assert.equal(result.code !== 0, true);
  assert.equal(result.timedOut, true);
  assert.match(result.output, /command timeout after 25ms/);
});

test('timeout retries are finite while schema errors remain non-retryable', async () => {
  let attempts = 0;
  const result = await runWithTransientRetry('ignored', [], {
    runImpl: async () => {
      attempts += 1;
      return { code: 124, timedOut: true, output: '[command timeout]' };
    },
  });
  assert.equal(attempts, 3);
  assert.equal(result.attempts.length, 3);
  assert.equal(isTransientBootstrapFailure({ code: 1, output: 'migration failed: duplicate column' }, { allowTimeout: true }), false);
});
