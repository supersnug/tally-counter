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
import { supabase } from '../../lib/supabase';
export const normalizeUsername = (value: string) => value.trim().toLowerCase();

export async function signIn(identifier: string, password: string) {
  if (!supabase) return 'Sign-in is unavailable.';
  if (identifier.includes('@')) {
    const { error } = await supabase.auth.signInWithPassword({ email: identifier, password });
    return error?.message;
  }

  const login = await supabase.functions.invoke('username-login', {
    body: { username: normalizeUsername(identifier), password },
  });
  if (login.error || !login.data?.access_token) {
    return login.data?.error || 'Invalid username or password.';
  }
  const { error } = await supabase.auth.setSession({
    access_token: login.data.access_token,
    refresh_token: login.data.refresh_token,
  });
  return error?.message;
}
