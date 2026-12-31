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
import type { ScriptOperation } from './tally-api';

export const SCRIPT_OPERATION_ARITY: Record<ScriptOperation, number | [number, number]> = {
  'value.add': [0, 1], 'value.subtract': [0, 1], 'value.set': 1, 'value.exact': 1, 'value.jump': 1, 'value.reset': 0,
  'starting.set': 1, 'step.positive': 1, 'step.negative': 1, 'goal.add': 1, 'goal.remove': 1, 'goal.clear': 0, 'direction.set': 1,
  'limit.minimum.set': 1, 'limit.minimum.remove': 0, 'limit.maximum.set': 1, 'limit.maximum.remove': 0, 'name.set': 1, 'color.set': 1,
  'quick-setting.add': 1, 'quick-setting.remove': 1, 'super.hide': 1, 'super.show': 1, 'super.reset': 1,
  'super.move': 3, 'super.scale': 3, 'super.rotate': 2, 'super.resize': 3,
};

export const SCRIPT_OPERATION_ALIASES: Record<string, ScriptOperation> = {
  'value.set': 'value.set', 'value.exact': 'value.exact', 'value.jump': 'value.jump', 'value.add': 'value.add', 'value.subtract': 'value.subtract', 'value.reset': 'value.reset', reset: 'value.reset',
  'startingValue.set': 'starting.set', 'steps.positive.set': 'step.positive', 'steps.negative.set': 'step.negative',
  'goals.add': 'goal.add', 'goals.remove': 'goal.remove', 'goals.clear': 'goal.clear', 'goalDirection.set': 'direction.set',
  'minimum.set': 'limit.minimum.set', 'minimum.remove': 'limit.minimum.remove', 'maximum.set': 'limit.maximum.set', 'maximum.remove': 'limit.maximum.remove',
  'cosmetic.preferences.name.set': 'name.set', 'cosmetic.preferences.color.set': 'color.set',
  'cosmetic.super.move': 'super.move', 'cosmetic.super.scale': 'super.scale', 'cosmetic.super.rotate': 'super.rotate', 'cosmetic.super.resize': 'super.resize', 'cosmetic.super.show': 'super.show', 'cosmetic.super.hide': 'super.hide', 'cosmetic.super.reset': 'super.reset',
  'cosmetic.super.quickSettings.add': 'quick-setting.add', 'cosmetic.super.quickSettings.remove': 'quick-setting.remove',
};
