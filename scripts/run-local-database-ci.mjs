#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';

const redact = (text) => text
  .replace(/(service_role|anon|access[_-]?key|password|token)["'=:\s]+[^\s,;}]+/gi, '$1=<REDACTED>')
  .replace(/eyJ[A-Za-z0-9._-]+/g, '<REDACTED>');
const RETRY_LIMIT = 3;
const configuredTimeout = Number(process.env.LOCAL_DATABASE_COMMAND_TIMEOUT_MS || 120000);
const COMMAND_TIMEOUT_MS = Number.isFinite(configuredTimeout) && configuredTimeout > 0 ? configuredTimeout : 120000;
const TERMINATION_GRACE_MS = 1000;
const configuredDelay = Number(process.env.LOCAL_DATABASE_RETRY_DELAY_MS || 1000);
const RETRY_DELAY_MS = Number.isFinite(configuredDelay) && configuredDelay >= 0 ? configuredDelay : 1000;
const TRANSIENT_BOOTSTRAP = [
  /LegacyGoChildError/i,
  /failed to bootstrap (?:the )?local database/i,
  /connection refused/i,
  /service is not ready/i,
  /health check/i,
];
export const run = (command, args, { spawnImpl = spawn, timeoutMs = COMMAND_TIMEOUT_MS } = {}) => new Promise((resolve) => {
  const child = spawnImpl(command, args, {
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, CI: 'true' },
  });
  let output = '';
  let settled = false;
  let didTimeout = false;
  let timeoutTimer;
  let forceTimer;
  let fallbackTimer;
  const commandName = [command, ...args].join(' ');
  const cleanup = () => {
    clearTimeout(timeoutTimer);
    clearTimeout(forceTimer);
    clearTimeout(fallbackTimer);
    child.stdout?.removeAllListeners('data');
    child.stderr?.removeAllListeners('data');
    child.removeAllListeners('close');
  };
  const settle = (code, signal, timedOut = false) => {
    if (settled) return;
    settled = true;
    cleanup();
    const evidence = timedOut ? `${output}\n[command timeout after ${timeoutMs}ms]` : output;
    resolve({ command: commandName, code: code ?? 1, signal, timedOut, output: redact(evidence) });
  };
  const killGroup = (signal) => {
    if (!child.pid) return false;
    try {
      process.kill(-child.pid, signal);
      return true;
    } catch {
      return false;
    }
  };
  const terminate = () => {
    killGroup('SIGTERM');
    forceTimer = setTimeout(() => {
      killGroup('SIGKILL');
      fallbackTimer = setTimeout(() => settle(124, 'SIGKILL', true), TERMINATION_GRACE_MS);
    }, TERMINATION_GRACE_MS);
  };
  child.stdout?.on('data', (chunk) => { output += chunk; });
  child.stderr?.on('data', (chunk) => { output += chunk; });
  child.once('close', (code, signal) => settle(code, signal, didTimeout));
  timeoutTimer = setTimeout(() => {
    if (!settled) {
      didTimeout = true;
      terminate();
    }
  }, timeoutMs);
});

export const isTransientBootstrapFailure = (step, { allowTimeout = false } = {}) => step.code !== 0
  && ((allowTimeout && step.timedOut) || TRANSIENT_BOOTSTRAP.some((pattern) => pattern.test(String(step.output || ''))));

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export const runWithTransientRetry = async (command, args, { runImpl = run } = {}) => {
  // A bounded retry is the harness equivalent of stop/start for a service that
  // is converging after bootstrap; it never retries schema, lint, or assertions.
  const attempts = [];
  for (let attempt = 1; attempt <= RETRY_LIMIT; attempt += 1) {
    const result = await runImpl(command, args);
    attempts.push(result);
    if (result.code === 0 || !isTransientBootstrapFailure(result, { allowTimeout: true }) || attempt === RETRY_LIMIT) {
      return { ...result, attempts };
    }
    await wait(RETRY_DELAY_MS * attempt);
  }
  throw new Error('unreachable retry state');
};

const skipped = (command, reason) => ({ command, code: 1, signal: null, output: `Skipped: ${reason}` });

export const runChecks = async () => {
  const steps = [];
  const start = await runWithTransientRetry('npx', ['supabase', 'start']);
  steps.push(start);
  if (start.code !== 0) {
    steps.push(skipped('npx supabase db reset --local', 'local service did not start'));
  } else {
    const reset = await runWithTransientRetry('npx', ['supabase', 'db', 'reset', '--local']);
    steps.push(reset);
    if (reset.code !== 0) {
      steps.push(skipped('npx supabase db lint', 'local database reset did not complete'));
    } else {
      const lint = await run('npx', ['supabase', 'db', 'lint']);
      steps.push(lint);
      if (lint.code !== 0) {
        steps.push(skipped('npm run verify:local-db', 'database lint failed'));
      } else {
        steps.push(await run('npm', ['run', 'verify:local-db']));
      }
    }
  }
  return steps;
};

export const main = async () => {
  await mkdir('artifacts', { recursive: true });
  const steps = await runChecks();
  const report = { harness: 'local-database-boundaries', redacted: true, steps, passed: steps.every((step) => step.code === 0) };
  await writeFile('artifacts/local-database-boundaries.json', `${JSON.stringify(report, null, 2)}\n`);
  if (!report.passed) process.exitCode = 1;
};

if (import.meta.url === `file://${process.argv[1]}`) await main();
