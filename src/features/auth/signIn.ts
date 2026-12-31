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
