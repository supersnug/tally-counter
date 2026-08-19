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
const load = async () => (await import('../../scripts/validate-manual-mobile-evidence.mjs')).validateManualEvidence;
const valid = () => ({ schemaVersion: 1, status: 'final', testUrl: 'https://release.example/counters', executionDate: '2026-08-19', overallPass: true, platforms: ['android-chrome', 'ios-safari'].map((platform) => ({ platform, source: 'physical-device', device: 'Device model', osVersion: 'Current OS', browserVersion: 'Current browser', journeys: Object.fromEntries(['workspace', 'persistence', 'clipboard', 'theme', 'focus', 'recovery'].map((name) => [name, 'pass'])), artifacts: ['artifacts/mobile.png'] })) });

describe('manual physical mobile evidence contract', () => {
  it('accepts two complete physical-device results', async () => { expect((await load())(valid(), { today: '2026-08-20' })).toEqual([]); });
  it('rejects emulation, duplicate platforms, stale placeholders, and failed journeys', async () => {
    const value = valid(); value.platforms[1] = { ...value.platforms[0], source: 'emulation', journeys: { ...value.platforms[0].journeys, focus: 'fail' }, artifacts: [] };
    expect((await load())(value, { today: '2026-08-20' }).length).toBeGreaterThan(0);
  });
});
