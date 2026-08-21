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
export type ScriptRecord = { source: string; language: "tallyscript" | "javascript"; enabled: false };
export type Invocation = { id: string; counterId: string; controller: AbortController; done: Promise<void> };

export function createInvocationRegistry() {
  const active = new Map<string, Invocation>();
  const stopping = new Map<string, Invocation>();
  const start = (counterId: string) => {
    active.get(counterId)?.controller.abort();
    let resolveDone!: () => void;
    const done = new Promise<void>((resolve) => { resolveDone = resolve; });
    const invocation = { id: crypto.randomUUID(), counterId, controller: new AbortController(), done, resolveDone };
    active.set(counterId, invocation);
    return invocation;
  };
  const stop = (counterId: string) => { const invocation = active.get(counterId); if (invocation) stopping.set(invocation.id, invocation); invocation?.controller.abort(); active.delete(counterId); return invocation; };
  const finish = (invocation: Invocation) => { stopping.delete(invocation.id); (invocation as Invocation & { resolveDone: () => void }).resolveDone(); };
  const waitFor = async (counterIds: Iterable<string>) => {
    await Promise.all([...counterIds].map((id) => {
      const invocation = active.get(String(id));
      return invocation?.done || [...stopping.values()].find((candidate) => candidate.counterId === String(id))?.done;
    }).filter(Boolean));
  };
  const isCurrent = (invocation: Invocation) => active.get(invocation.counterId)?.id === invocation.id && !invocation.controller.signal.aborted;
  return { active, start, stop, finish, waitFor, isCurrent };
}
