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
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const harness = vi.hoisted(() => {
  const counter = { id: "counter-1", name: "Visible counter", value: 0, start: 0, plusStep: 1, minusStep: 1, goals: [], goalDirection: "more", min: null, max: null, color: "#ef6a47", localOnly: false };
  const rpcCalls: any[] = [];
  const state = { mode: "ack" as "ack" | "error" | "conflict" | "unknown", remoteData: null as any };
  const supabase = {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: { user: { id: "account-1" } } } })),
      onAuthStateChange: vi.fn((callback: (event: string, session: any) => void) => {
        queueMicrotask(() => callback("SIGNED_IN", { user: { id: "account-1" } }));
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      }),
      getUser: vi.fn(async () => ({ data: { user: { id: "account-1" } }, error: null })),
      signOut: vi.fn(async () => ({ error: null })),
    },
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({ maybeSingle: vi.fn(async () => ({ data: state.remoteData, error: null })) })),
      })),
    })),
    rpc: vi.fn(async (name: string, args: any) => {
      const call = { name, args, journalAtDispatch: localStorage.getItem("tally-sync-journal") };
      rpcCalls.push(call);
      if (state.mode === "error") return { data: null, error: { message: "validation failed" } };
      if (state.mode === "conflict") return { data: null, error: { message: "revision conflict" } };
      if (state.mode === "unknown") throw new Error("offline");
      return { data: 5, error: null };
    }),
  };
  return { counter, rpcCalls, state, supabase };
});

vi.mock("../lib/supabase", () => ({ supabase: harness.supabase, supabaseConfigured: true }));
vi.mock("../features/sharing/CopySharing", () => ({
  CopySharePrompt: () => null,
  ShareCounterModal: () => null,
  useCopySharing: () => ({ incoming: [], outcomes: [], outgoing: [], refresh: vi.fn() }),
}));
vi.mock("../features/groups/SharedGroups", () => ({ GroupInvitePrompt: () => null, SharedCountersView: () => null }));
vi.mock("../features/groups/useSharedGroups", () => ({ useSharedGroups: () => ({ groups: [], refresh: vi.fn() }) }));

import { CountersPage } from "../pages/CountersPage";

const renderPreloaded = async (active = [harness.counter], waitForUpload = true) => {
  localStorage.setItem("tally-counter-bundle", JSON.stringify({ version: 1, state: { active, retained: [], scripts: {}, customizations: {} } }));
  const view = render(<CountersPage theme="light" onThemeChange={vi.fn()} />);
  if (active.length) await waitFor(() => expect(screen.getByText("Visible counter")).toBeInTheDocument());
  if (waitForUpload) await waitFor(() => expect(harness.rpcCalls.length).toBeGreaterThan(0));
  harness.rpcCalls.length = 0;
  return view;
};

const cloudRecord = (change: Record<string, unknown> = {}, counters = [harness.counter]) => ({
  revision: 5,
  counters,
  folders: [],
  preferences: {},
  tally_super: {},
  scripts: {},
  ...change,
});

const mutate = async () => {
  fireEvent.click(document.querySelector("[data-counter-part=\"add\"]")!);
  await waitFor(() => expect(harness.rpcCalls.length).toBeGreaterThan(0), { timeout: 2000 });
  return harness.rpcCalls.at(-1)!;
};

describe("CountersPage ordinary synchronization", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    harness.rpcCalls.length = 0;
    harness.state.mode = "ack";
    harness.state.remoteData = null;
    vi.clearAllMocks();
  });

  it("keeps the session and defers cloud reads and writes while maintenance pauses sync", async () => {
    localStorage.setItem("tally-counters", JSON.stringify([harness.counter]));
    const onThemeChange = vi.fn();
    const view = render(<CountersPage theme="light" onThemeChange={onThemeChange} cloudSyncAllowed={false} />);
    await screen.findByRole("button", { name: "Sync paused" });
    expect(screen.getByText("Visible counter")).toBeInTheDocument();
    await act(async () => {
      window.dispatchEvent(new Event("online"));
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(harness.supabase.from).not.toHaveBeenCalled();
    expect(harness.supabase.rpc).not.toHaveBeenCalled();
    view.rerender(<CountersPage theme="light" onThemeChange={onThemeChange} cloudSyncAllowed />);
    await waitFor(() => expect(harness.supabase.rpc).toHaveBeenCalledWith("update_user_data_revision", expect.anything()));
  });

  it.each([
    ["folders", { folders: [{ id: "cloud-folder", name: "Cloud", parentId: null }] }],
    ["preferences", { preferences: { density: "compact" } }],
    ["scripts", { scripts: { "counter-1": { source: "add 1", language: "tallyscript" } } }],
    ["retained Trash", { counters: [harness.counter, { ...harness.counter, id: "cloud-trash", name: "Cloud trash", deletedAt: 10, retainedUntil: 20 }] }],
    ["counter customization", { tally_super: { counterCustomizations: { "counter-1": { color: "#112233" } } } }],
    ["workspace customization", { tally_super: { uiCustomizations: { items: [{ id: "cloud-item", type: "text", zone: "workspace", text: "Cloud" }] } } }],
  ] as const)("controller reports Conflict without replacing local state for %s divergence", async (_name, change) => {
    harness.state.remoteData = cloudRecord(change);
    await renderPreloaded([harness.counter], false);
    await waitFor(() => expect(screen.getByRole("dialog")).toBeInTheDocument());
    expect(screen.getByText(/Nothing will be overwritten until you choose/)).toBeInTheDocument();
    expect(screen.getByText("Visible counter")).toBeInTheDocument();
    expect(screen.queryByText("Cloud trash")).not.toBeInTheDocument();
  });

  it("partitions retained cloud rows during bootstrap without installing them as active", async () => {
    const retained = { ...harness.counter, id: "cloud-trash", name: "Cloud trash", deletedAt: 10, retainedUntil: 20 };
    harness.state.remoteData = cloudRecord({ counters: [harness.counter, retained] });
    await renderPreloaded([], false);
    await waitFor(() => expect(screen.getByText("Trash (1)")).toBeInTheDocument());
    expect(screen.getByText("Visible counter")).toBeInTheDocument();
    expect(screen.queryByText("Cloud trash")).not.toBeInTheDocument();
  });

  it("loads a pre-revision cloud workspace with stale counter links and syncs its linked data", async () => {
    const script = { source: "add 1", language: "tallyscript" };
    const customization = { parts: { title: { x: 12 } } };
    harness.state.remoteData = cloudRecord({
      revision: 0,
      scripts: { "counter-1": script, "missing-counter": script },
      tally_super: { counterCustomizations: { "counter-1": customization, "missing-counter": customization } },
    });

    await renderPreloaded([], false);
    expect(await screen.findByRole("button", { name: "Up to date" })).toBeInTheDocument();
    expect(screen.getByText("Visible counter")).toBeInTheDocument();

    const { args } = await mutate();
    expect(args.next_scripts).toEqual({ "counter-1": script });
    expect(args.next_tally_super.counterCustomizations).toEqual({ "counter-1": customization });
  });

  it("preserves the complete local bundle when an eligible cloud workspace loads", async () => {
    const local = { ...harness.counter, id: "local-only", name: "Local counter", localOnly: true };
    const localTrash = { ...local, id: "local-trash", name: "Local trash", deletedAt: Date.now(), retainedUntil: Date.now() + 86400000 };
    const localScript = { source: "add 1", language: "tallyscript", enabled: false };
    const localCustomization = { parts: { title: { x: 12 } } };
    const localWorkspace = { items: [{ id: "local-item", type: "counter", zone: "workspace", counterId: local.id }] };
    localStorage.setItem("tally-counter-bundle", JSON.stringify({ version: 1, state: {
      active: [local], retained: [localTrash], scripts: { [local.id]: localScript, [localTrash.id]: localScript },
      customizations: { [local.id]: localCustomization, [localTrash.id]: localCustomization }, workspace: { uiCustomizations: localWorkspace },
    } }));
    localStorage.setItem("tally-trash", JSON.stringify([localTrash]));
    localStorage.setItem("tally-scripts", JSON.stringify({ [local.id]: localScript, [localTrash.id]: localScript }));
    localStorage.setItem("tally-counter-customizations", JSON.stringify({ [local.id]: localCustomization, [localTrash.id]: localCustomization }));
    localStorage.setItem("tally-super", JSON.stringify({ uiCustomizations: localWorkspace, counterCustomizations: { [local.id]: localCustomization, [localTrash.id]: localCustomization } }));
    harness.state.remoteData = cloudRecord({ counters: [harness.counter] });

    render(<CountersPage theme="light" onThemeChange={vi.fn()} />);
    await waitFor(() => expect(screen.getByText("Visible counter")).toBeInTheDocument());
    expect(screen.getAllByText("Local counter").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: /Trash/ }));
    await waitFor(() => expect(screen.getByText("Local trash")).toBeInTheDocument());
    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem("tally-counter-bundle") || "{}").state;
      expect(saved.active.map((item: any) => item.id)).toEqual(expect.arrayContaining(["local-only", "counter-1"]));
      expect(saved.retained.map((item: any) => item.id)).toContain("local-trash");
      expect(JSON.parse(localStorage.getItem("tally-scripts") || "{}")).toHaveProperty("local-only");
      expect(JSON.parse(localStorage.getItem("tally-super") || "{}").counterCustomizations).toHaveProperty("local-only");
      expect(JSON.parse(localStorage.getItem("tally-super") || "{}").uiCustomizations.items).toContainEqual(expect.objectContaining({ counterId: "local-only" }));
    });
  });

  it.each(["device", "cloud", "merge"] as const)("partitions retained rows through %s conflict resolution", async (choice) => {
    const retained = { ...harness.counter, id: "cloud-trash", name: "Cloud trash", deletedAt: 10, retainedUntil: 20 };
    const cloudActive = { ...harness.counter, value: 2 };
    harness.state.remoteData = cloudRecord({ counters: [cloudActive, retained] });
    await renderPreloaded([harness.counter], false);
    await waitFor(() => expect(screen.getByRole("dialog")).toBeInTheDocument());
    if (choice === "merge") {
      fireEvent.change(screen.getByLabelText("Conflict preferences"), { target: { value: "device" } });
      fireEvent.change(screen.getByLabelText("Conflict workspace customization"), { target: { value: "device" } });
      fireEvent.change(screen.getByLabelText("Folder collisions"), { target: { value: "device" } });
    }
    fireEvent.click(screen.getByRole("button", { name: new RegExp(choice === "device" ? "Keep device version" : choice === "cloud" ? "Use cloud version" : "Merge both") }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    if (choice === "device") {
      expect(screen.getByText("Trash")).toBeInTheDocument();
      expect(screen.queryByText("Trash (1)")).not.toBeInTheDocument();
    } else {
      expect(screen.getByText("Trash (1)")).toBeInTheDocument();
    }
    expect(screen.queryByText("Cloud trash")).not.toBeInTheDocument();
  });

  it.each(["device", "cloud", "merge"] as const)("uploads the selected eligible customization projection for %s conflict resolution", async (choice) => {
    const deviceCustomization = { parts: { title: { x: 10 } } };
    const cloudCustomization = { parts: { title: { x: 20 } } };
    const deviceWorkspace = { items: [{ id: "device-item", type: "text", zone: "workspace", text: "Device" }] };
    const cloudWorkspace = { items: [{ id: "cloud-item", type: "text", zone: "workspace", text: "Cloud" }] };
    localStorage.setItem("tally-counter-bundle", JSON.stringify({ version: 1, state: { active: [harness.counter], retained: [], scripts: {}, customizations: { "counter-1": deviceCustomization } } }));
    localStorage.setItem("tally-super", JSON.stringify({ uiCustomizations: deviceWorkspace, counterCustomizations: { "counter-1": deviceCustomization } }));
    harness.state.remoteData = cloudRecord({
      tally_super: { uiCustomizations: cloudWorkspace, counterCustomizations: { "counter-1": cloudCustomization } },
      counters: [{ ...harness.counter, value: choice === "cloud" ? 2 : 1 }],
    });
    render(<CountersPage theme="light" onThemeChange={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole("dialog")).toBeInTheDocument());
    if (choice === "merge") {
      fireEvent.change(screen.getByLabelText("Conflict preferences"), { target: { value: "device" } });
      fireEvent.change(screen.getByLabelText("Conflict workspace customization"), { target: { value: "device" } });
      fireEvent.change(screen.getByLabelText("Folder collisions"), { target: { value: "device" } });
    }
    fireEvent.click(screen.getByRole("button", { name: new RegExp(choice === "device" ? "Keep device version" : choice === "cloud" ? "Use cloud version" : "Merge both") }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const upload = harness.rpcCalls.at(-1)!.args;
    expect(upload.next_tally_super.uiCustomizations).toEqual(choice === "cloud" ? cloudWorkspace : deviceWorkspace);
    expect(upload.next_tally_super.counterCustomizations).toEqual(expect.objectContaining({ "counter-1": choice === "cloud" ? cloudCustomization : deviceCustomization }));
    if (choice === "merge") expect(Object.keys(upload.next_tally_super.counterCustomizations)).toHaveLength(2);
    expect(screen.getByText("Up to date")).toBeInTheDocument();
  });

  it.each(["device", "cloud", "merge"] as const)("preserves the Local Counter bundle while resolving a %s conflict", async (choice) => {
    const local = { ...harness.counter, id: "local-only", name: "Local counter", localOnly: true };
    const localScript = { source: "add 1", language: "tallyscript", enabled: false };
    const localCustomization = { parts: { title: { x: 12 } } };
    const localWorkspace = { items: [{ id: "local-item", type: "counter", zone: "workspace", counterId: local.id }] };
    localStorage.setItem("tally-counter-bundle", JSON.stringify({ version: 1, state: { active: [harness.counter, local], retained: [], scripts: { [local.id]: localScript }, customizations: { [local.id]: localCustomization }, workspace: { uiCustomizations: localWorkspace } } }));
    localStorage.setItem("tally-scripts", JSON.stringify({ [local.id]: localScript }));
    localStorage.setItem("tally-super", JSON.stringify({ uiCustomizations: localWorkspace, counterCustomizations: { [local.id]: localCustomization } }));
    harness.state.remoteData = cloudRecord({ counters: [{ ...harness.counter, value: 2 }] });
    render(<CountersPage theme="light" onThemeChange={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole("dialog")).toBeInTheDocument());
    if (choice === "merge") {
      fireEvent.change(screen.getByLabelText("Conflict preferences"), { target: { value: "device" } });
      fireEvent.change(screen.getByLabelText("Conflict workspace customization"), { target: { value: "device" } });
      fireEvent.change(screen.getByLabelText("Folder collisions"), { target: { value: "device" } });
    }
    fireEvent.click(screen.getByRole("button", { name: new RegExp(choice === "device" ? "Keep device version" : choice === "cloud" ? "Use cloud version" : "Merge both") }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getAllByText("Local counter").length).toBeGreaterThan(0);
    const upload = harness.rpcCalls.at(-1)!.args;
    expect(upload.next_counters).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: local.id })]));
    expect(upload.next_scripts).not.toHaveProperty(local.id);
    expect(upload.next_tally_super.counterCustomizations).not.toHaveProperty(local.id);
    expect(upload.next_tally_super.uiCustomizations.items).not.toEqual(expect.arrayContaining([expect.objectContaining({ counterId: local.id })]));
  });

  it("does not report Synchronized when conflict delivery fails", async () => {
    harness.state.remoteData = cloudRecord({ tally_super: { counterCustomizations: { "counter-1": { parts: { title: { x: 20 } } } } }, counters: [{ ...harness.counter, value: 2 }] });
    await renderPreloaded([harness.counter], false);
    await waitFor(() => expect(screen.getByRole("dialog")).toBeInTheDocument());
    harness.state.mode = "error";
    fireEvent.click(screen.getByRole("button", { name: /Keep device version/ }));
    expect(screen.queryByText("Up to date")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(/Error|Saving/)).toBeInTheDocument());
  });

  it("journals before dispatches and removes only after matching acknowledgement", async () => {
    await renderPreloaded();
    const call = await mutate();
    const journal = JSON.parse(call.journalAtDispatch);
    expect(journal).toHaveLength(1);
    expect(journal[0]).toMatchObject({ accountId: "account-1", sessionGeneration: expect.any(Number), baseRevision: 5, digest: expect.any(String), operationId: expect.any(String), workspace: expect.objectContaining({ next_counters: expect.any(Array) }) });
    expect(call.args.operation_id).toBe(journal[0].operationId);
    expect(call.args.expected_revision).toBe(journal[0].baseRevision);
    expect(call.args.next_counters).toEqual(journal[0].workspace.next_counters);
    await waitFor(() => expect(localStorage.getItem("tally-sync-journal")).toBe("[]"));
  });

  it.each(["error", "conflict"] as const)("retains the exact journal on confirmed %s", async (mode) => {
    await renderPreloaded();
    harness.state.mode = mode;
    const call = await mutate();
    const journal = JSON.parse(call.journalAtDispatch);
    expect(localStorage.getItem("tally-sync-journal")).toBe(call.journalAtDispatch);
    expect(journal[0].operationId).toBe(call.args.operation_id);
    expect(journal[0].workspace).toEqual(expect.objectContaining({ next_counters: call.args.next_counters }));
  });

  it("replays an unknown outcome online with the same operation and payload", async () => {
    await renderPreloaded();
    harness.state.mode = "unknown";
    const first = await mutate();
    const pending = JSON.parse(first.journalAtDispatch)[0];
    harness.state.mode = "ack";
    window.dispatchEvent(new Event("online"));
    await waitFor(() => expect(harness.rpcCalls.some((call) => call.args.operation_id === pending.operationId)).toBe(true));
    const replay = harness.rpcCalls.find((call) => call.args.operation_id === pending.operationId);
    expect(replay.args).toEqual(expect.objectContaining({ operation_id: pending.operationId, next_counters: pending.workspace.next_counters, next_tally_super: pending.workspace.next_tally_super, next_scripts: pending.workspace.next_scripts }));
    await waitFor(() => expect(localStorage.getItem("tally-sync-journal")).toBe("[]"));
  });

  it("replays the same pending operation after unmount and remount", async () => {
    const firstView = await renderPreloaded();
    harness.state.mode = "unknown";
    const first = await mutate();
    const pending = JSON.parse(first.journalAtDispatch)[0];
    firstView.unmount();
    harness.state.mode = "ack";
    await renderPreloaded();
    await waitFor(() => expect(harness.rpcCalls.some((call) => call.args.operation_id === pending.operationId)).toBe(true), { timeout: 3000 });
    await waitFor(() => expect(localStorage.getItem("tally-sync-journal")).toBe("[]"));
  });
});
