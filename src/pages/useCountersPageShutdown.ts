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
import { useEffect, useRef, useState } from "react";
import { appendEligibleSyncJournal, commitStorageAtomically, workspaceDigest } from "../features/settings/backupImport";
import { acknowledgeJournal, buildEligibleUpload, deliverJournalEntry, stampJournalEntry } from "../features/settings/sync";
import { type AnyRecord } from "../features/counters/model";
import type { CountersPageWorkspace } from "./CountersPage";

type ShutdownInput = {
  workspace: CountersPageWorkspace;
  session: AnyRecord | null;
  shutdownStorage: Storage;
  shutdownTimeoutMs: number;
  scriptExecutions: { current: { active: Map<string, unknown>; stop: (id: string) => void } };
  setRunningScripts: (value: Set<string>) => void;
  setScripts: (value: AnyRecord) => void;
  setSyncStatus: (value: string) => void;
  sessionGeneration: { current: number };
  syncRevision: { current: number };
  supabase: AnyRecord | null;
  navigateTo: (target: string) => void;
};

export function useCountersPageShutdown(input: ShutdownInput) {
  const [shutdown, setShutdown] = useState<AnyRecord | null>(null);
  const preparedRef = useRef<AnyRecord | null>(null);
  const operationIdRef = useRef<string | null>(null);
  const callbacksRef = useRef(new Set<() => void>());
  const bestEffortDeliveryStarted = useRef(false);

  const prepare = () => {
    if (preparedRef.current) return preparedRef.current;
    const stoppedScripts = Object.fromEntries(
      Object.entries(input.workspace.scripts).map(([id, script]) => [id, { ...script, enabled: false }]),
    );
    for (const key of input.scriptExecutions.current.active.keys()) input.scriptExecutions.current.stop(key);
    const sharedStops = [...callbacksRef.current].map((callback) => Promise.resolve(callback()));
    input.setRunningScripts(new Set());
    input.setScripts(stoppedScripts);
    const workspace = {
      counters: input.workspace.counters,
      trash: input.workspace.trash,
      folders: input.workspace.folders,
      preferences: input.workspace.preferences,
      superSettings: input.workspace.superSettings,
      scripts: stoppedScripts,
    } as Parameters<typeof workspaceDigest>[0];
    let localOk = true;
    try {
      const durable = commitStorageAtomically(input.shutdownStorage, {
        "tally-counters": JSON.stringify(input.workspace.counters), "tally-folders": JSON.stringify(input.workspace.folders),
        "tally-trash": JSON.stringify(input.workspace.trash), "tally-scripts": JSON.stringify(stoppedScripts),
        "tally-super": JSON.stringify(input.workspace.superSettings), "tally-preferences": JSON.stringify(input.workspace.preferences),
      });
      if (!durable.ok) throw new Error("Stopped scripts could not be saved locally.");
    } catch {
      localOk = false;
      input.setSyncStatus("Stopped scripts saved with local errors");
    }
    const upload = buildEligibleUpload(workspace as any);
    const digest = workspaceDigest(workspace as any);
    const entry = stampJournalEntry({
      operationId: operationIdRef.current || (operationIdRef.current = crypto.randomUUID()),
      scope: "shutdown",
      digest,
    }, input.session?.user?.id || null, input.sessionGeneration.current, input.syncRevision.current, digest, upload);
    if (localOk && input.session?.user?.id) appendEligibleSyncJournal(input.shutdownStorage, entry);
    const prepared = { entry, localOk, sharedStops };
    if (localOk) preparedRef.current = prepared;
    return prepared;
  };

  const controlledShutdown = async (target: string) => {
    const prepared = prepare();
    if (!prepared?.localOk) {
      setShutdown({ target, ...prepared, error: "Stopped scripts could not be saved locally." });
      return;
    }
    setShutdown({ target, ...prepared, delivering: true });
    try {
      await Promise.race([Promise.allSettled(prepared.sharedStops || []), new Promise((_, reject) => setTimeout(() => reject(new Error("Shared scripts are still stopping.")), input.shutdownTimeoutMs))]);
    } catch {
      setShutdown({ target, ...prepared, delivering: false, error: "Shared scripts could not be stopped. Try again or continue with local recovery preserved." });
      return;
    }
    if (!input.session?.user?.id) {
      input.navigateTo(target);
      return;
    }
    const result = await Promise.race([
      deliverJournalEntry(prepared.entry, { accountId: input.session.user.id, generation: input.sessionGeneration.current, revision: prepared.entry.baseRevision, rpc: async (args) => input.supabase.rpc("update_user_data_revision", args) }),
      new Promise<AnyRecord>((resolve) => setTimeout(() => resolve({ state: "timeout" }), input.shutdownTimeoutMs)),
    ]);
    if (result.state === "acknowledged") {
      input.syncRevision.current = Number(result.revision ?? input.syncRevision.current);
      acknowledgeJournal(input.shutdownStorage, prepared.entry.operationId, input.sessionGeneration.current, prepared.entry.baseRevision);
      input.navigateTo(target);
      return;
    }
    setShutdown({ target, ...prepared, delivering: false, error: result.state === "timeout" ? "Saving timed out." : "Saving failed. Try again or continue with local recovery preserved." });
  };

  const bestEffortDelivery = (prepared: AnyRecord) => {
    if (bestEffortDeliveryStarted.current || !input.session?.user?.id || !input.supabase) return;
    bestEffortDeliveryStarted.current = true;
    void deliverJournalEntry(prepared.entry, {
      accountId: input.session.user.id,
      generation: input.sessionGeneration.current,
      revision: prepared.entry.baseRevision,
      rpc: async (args) => input.supabase.rpc("update_user_data_revision", args),
    });
  };

  useEffect(() => {
    const stopAndFlush = () => {
      const prepared = prepare();
      if (prepared?.localOk) bestEffortDelivery(prepared);
    };
    const register = (event: Event) => {
      const detail = (event as CustomEvent<{ type?: string; callback?: () => void }>).detail;
      if (detail?.type === "unregister" && detail.callback) callbacksRef.current.delete(detail.callback);
      else if (detail?.callback) callbacksRef.current.add(detail.callback);
    };
    window.addEventListener("tally-register-shutdown", register);
    window.addEventListener("beforeunload", stopAndFlush);
    window.addEventListener("pagehide", stopAndFlush);
    return () => {
      window.removeEventListener("tally-register-shutdown", register);
      window.removeEventListener("beforeunload", stopAndFlush);
      window.removeEventListener("pagehide", stopAndFlush);
    };
  });

  return { shutdown, controlledShutdown, retryShutdown: () => { if (shutdown?.target) void controlledShutdown(shutdown.target); } };
}
