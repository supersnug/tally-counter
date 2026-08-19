#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const TEMPLATE = 'scripts/manual-mobile-evidence.template.json';
const file = process.argv.includes('--file') ? process.argv[process.argv.indexOf('--file') + 1] : process.env.MOBILE_EVIDENCE_FILE || TEMPLATE;
const release = process.argv.includes('--release');
const dryRun = process.argv.includes('--dry-run');
const JOURNEYS = ['workspace', 'persistence', 'clipboard', 'theme', 'focus', 'recovery'];
const errors = [];
const isPlaceholder = (value) => typeof value !== 'string' || !value.trim() || /<[^>]+>|YYYY-MM-DD/i.test(value);
export function validateManualEvidence(value, { today = new Date().toISOString().slice(0, 10), requireFinal = true } = {}) {
  const problems = [];
  if (value?.schemaVersion !== 1) problems.push('schemaVersion must be 1');
  if (requireFinal && value?.status !== 'final') problems.push('status must be final for release evidence');
  if (isPlaceholder(value?.testUrl)) problems.push('testUrl is missing or a placeholder');
  if (isPlaceholder(value?.executionDate) || !/^\d{4}-\d{2}-\d{2}$/.test(value?.executionDate || '') || value.executionDate > today) problems.push('executionDate must be a real non-future date');
  if (!Array.isArray(value?.platforms) || value.platforms.length !== 2) problems.push('exactly two platform entries are required');
  const seen = new Set();
  for (const entry of value?.platforms || []) {
    if (!['android-chrome', 'ios-safari'].includes(entry.platform)) problems.push('platform must be android-chrome or ios-safari');
    if (seen.has(entry.platform)) problems.push(`duplicate platform: ${entry.platform}`);
    seen.add(entry.platform);
    if (entry.source !== 'physical-device') problems.push(`${entry.platform} must be a physical-device result`);
    for (const field of ['device', 'osVersion', 'browserVersion']) if (isPlaceholder(entry[field])) problems.push(`${entry.platform} ${field} is missing`);
    if (!entry.journeys || JOURNEYS.some((journey) => entry.journeys[journey] !== 'pass')) problems.push(`${entry.platform} has a failed or incomplete journey`);
    if (!Array.isArray(entry.artifacts) || entry.artifacts.length === 0 || entry.artifacts.some(isPlaceholder)) problems.push(`${entry.platform} requires non-empty artifact paths or URLs`);
    if (JSON.stringify(entry).match(/(password|token|secret|access[_-]?key)\s*[:=]/i)) problems.push(`${entry.platform} appears to contain a secret`);
  }
  if (!seen.has('android-chrome') || !seen.has('ios-safari')) problems.push('both Android Chrome and iOS Safari are required');
  if (value?.overallPass !== true) problems.push('overallPass must be true');
  return problems;
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href && dryRun) {
  console.log(`Post-PR manual physical-device acceptance checklist:\n- Android Chrome and iOS Safari on separate current physical devices\n- Record exact device, OS, browser versions, date, and test URL\n- Pass workspace, persistence, clipboard, theme, focus, and recovery on both\n- Attach non-secret screenshot or recording paths/URLs\n- Set overallPass true only after both platforms pass`);
  process.exit(0);
}
if (import.meta.url !== pathToFileURL(process.argv[1] || '').href) {
  // Imported by unit tests; expose only the pure validator.
} else {
let value;
try { value = JSON.parse(await readFile(file, 'utf8')); } catch (error) { errors.push(`could not read evidence file: ${error.message}`); }
errors.push(...validateManualEvidence(value, { requireFinal: release }));
const report = { schemaVersion: 1, file, release, valid: errors.length === 0, errors };
await writeFile('manual-mobile-evidence.validation.json', `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report));
if (errors.length) process.exitCode = 1;
}
