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
import { getGoals, type AnyRecord } from "./model";

export const boundedPercent = (value: number) => Math.max(0, Math.min(100, value));

export function directionalProgress(counter: AnyRecord, value = counter.value) {
  const goals = getGoals(counter);
  const direction = counter.goalDirection === "less" ? "less" : "more";
  if (!goals.length) return { next: null, final: null, maximum: null, complete: false };
  const reached = (goal: number) => direction === "less" ? value <= goal : value >= goal;
  const complete = goals.every(reached);
  const index = goals.findIndex((goal) => !reached(goal));
  const next = index < 0 ? null : goals[index];
  const anchor = index <= 0
    ? (direction === "less" ? counter.start >= (next ?? counter.start) : counter.start <= (next ?? counter.start))
      ? counter.start
      : direction === "less" ? counter.max : counter.min
    : goals[index - 1];
  const ratio = (from: number | null | undefined, to: number | null | undefined) => {
    if (from == null || to == null) return 0;
    const distance = direction === "less" ? from - to : to - from;
    if (distance <= 0) return reached(to) ? 100 : 0;
    return boundedPercent(((direction === "less" ? from - value : value - from) / distance) * 100);
  };
  return {
    next: next == null ? 100 : ratio(anchor, next),
    final: ratio(counter.start, goals.at(-1)),
    maximum: counter.max == null || counter.max === counter.start ? null : boundedPercent(((value - counter.start) / (counter.max - counter.start)) * 100),
    complete,
  };
}
