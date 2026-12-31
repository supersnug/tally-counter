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
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { signIn } from './signIn';

export function ConsoleSignIn({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const message = await signIn(String(form.get('identifier')), String(form.get('password')));
      if (message) setError(message);
      else onClose();
    } catch {
      setError('Sign-in failed. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="modal auth-modal console-sign-in"
      aria-labelledby="console-sign-in-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="modal-head">
        <h2 id="console-sign-in-title">Sign in</h2>
        <button type="button" aria-label="Close sign-in" onClick={onClose}><X /></button>
      </div>
      <form className="auth-form" onSubmit={submit}>
        <label>
          Email or username
          <input name="identifier" autoComplete="username" required />
        </label>
        <label>
          Password
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        {error && <div className="auth-status" role="alert">{error}</div>}
        <button className="save" disabled={busy}>{busy ? 'Please wait…' : 'Sign in'}</button>
      </form>
    </dialog>
  );
}
