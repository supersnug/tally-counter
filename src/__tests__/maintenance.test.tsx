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
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { MaintenanceGate } from '../features/maintenance/MaintenanceGate';

const auth = vi.hoisted(() => ({
  change: undefined as (event: string, session: { user: { id: string } } | null) => void,
  status: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      onAuthStateChange: (callback: typeof auth.change) => {
        auth.change = callback;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    },
    rpc: (name: string) => {
      expect(name).toBe('tally_maintenance_status');
      return { abortSignal: auth.status };
    },
  },
}));

const renderGate = () => render(
  <MaintenanceGate>
    {(sync) => <main>Website with cloud sync {sync ? 'on' : 'off'}</main>}
  </MaintenanceGate>,
);

function setStatus(mode: string | null, authorized = false) {
  auth.status.mockResolvedValue({
    data: { mode, authorized, user_id: authorized ? 'authorized-user' : null },
  });
}

describe('maintenance', () => {
  const originalShowModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
  const originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close');

  beforeAll(() => {
    Object.defineProperties(HTMLDialogElement.prototype, {
      showModal: { configurable: true, value() { this.setAttribute('open', ''); } },
      close: { configurable: true, value() { this.removeAttribute('open'); } },
    });
  });

  afterAll(() => {
    if (originalShowModal) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', originalShowModal);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
    if (originalClose) Object.defineProperty(HTMLDialogElement.prototype, 'close', originalClose);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  });

  beforeEach(() => {
    auth.status.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  test.each([
    ['update_fullscreen', "We're updating Tally."],
    ['bugfix_fullscreen', "We're fixing bugs in Tally."],
  ])('%s replaces the website for visitors', async (mode, title) => {
    setStatus(mode);
    renderGate();
    expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument();
    expect(screen.queryByText(/website with cloud sync/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();

    act(() => window.tallySignIn());
    expect(await screen.findByRole('dialog', { name: 'Sign in' })).toBeInTheDocument();
  });

  test.each([
    ['update_warning', 'on', 'Some features might not work properly.'],
    ['bugfix_warning', 'on', 'Some features might not work properly.'],
    ['update_sync_off', 'off', 'Some features will not work properly, and cloud syncs are disabled.'],
    ['bugfix_sync_off', 'off', 'Some features will not work properly, and cloud syncs are disabled.'],
  ])('%s keeps routes available with cloud sync %s', async (mode, sync, message) => {
    setStatus(mode);
    renderGate();
    expect(await screen.findByText(`Website with cloud sync ${sync}`)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(message);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  test('signing in as an authorized user bypasses both types of blocking only during an event', async () => {
    setStatus('update_fullscreen');
    renderGate();
    await screen.findByRole('heading', { name: "We're updating Tally." });

    setStatus('update_fullscreen', true);
    act(() => auth.change('SIGNED_IN', { user: { id: 'authorized-user' } }));
    expect(await screen.findByText('Website with cloud sync on')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Some features might not work properly.');

    setStatus('bugfix_sync_off', true);
    act(() => window.dispatchEvent(new Event('focus')));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent("We're fixing bugs in Tally"));
    expect(screen.getByText('Website with cloud sync on')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();

    setStatus('update_warning', true);
    act(() => window.dispatchEvent(new Event('focus')));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent("We're updating Tally"));
    expect(screen.queryByRole('button')).not.toBeInTheDocument();

    setStatus(null, true);
    act(() => window.dispatchEvent(new Event('focus')));
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
    act(() => window.tallySignIn());
    expect(await screen.findByRole('dialog', { name: 'Sign in' })).toBeInTheDocument();
  });

  test.each([
    ['update_fullscreen', "We're updating Tally"],
    ['bugfix_fullscreen', "We're fixing bugs in Tally"],
  ])('authorized users can preview %s without losing the current screen', async (mode, title) => {
    setStatus(null);
    renderGate();
    const website = await screen.findByText('Website with cloud sync on');

    setStatus(mode, true);
    act(() => auth.change('SIGNED_IN', { user: { id: 'authorized-user' } }));
    const banner = await screen.findByRole('button', { name: `${title}. Some features might not work properly.` });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(banner);
    expect(screen.getByRole('dialog', { name: `${title}.` })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('heading', { name: `${title}.` }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Website with cloud sync on')).toBe(website);

    fireEvent.click(banner);
    setStatus(null, true);
    act(() => window.dispatchEvent(new Event('focus')));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByText('Website with cloud sync on')).toBe(website);
  });

  test('loads the website when the migration is not yet available', async () => {
    auth.status.mockResolvedValue({ error: { code: 'PGRST202' } });
    renderGate();
    expect(await screen.findByText('Website with cloud sync on')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
