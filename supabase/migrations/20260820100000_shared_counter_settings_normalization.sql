-- This file is part of Tally.
--
-- Copyright (C) 2026 Tally contributors
--
-- Tally is free software: you can redistribute it and/or modify
-- it under the terms of the GNU Affero General Public License as
-- published by the Free Software Foundation, version 3 of the
-- License.
--
-- Tally is distributed in the hope that it will be useful,
-- but WITHOUT ANY WARRANTY; without even the implied warranty of
-- MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
-- GNU Affero General Public License for more details.
--
-- You should have received a copy of the GNU Affero General Public License
-- along with Tally. If not, see <https://www.gnu.org/licenses/>.

-- SPEC-003: route exact-value, jump, and limit-setting calls through the
-- authoritative live-group normalization boundary.  The legacy RPC signature
-- remains intact for existing clients, while these settings now clamp the
-- current and starting values atomically with the requested configuration.

create or replace function public.perform_shared_counter_action(
  target_counter uuid,
  action_key text,
  action_value jsonb default null,
  client_event_id uuid default gen_random_uuid(),
  expected_version bigint default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_version bigint;
  prior_version bigint;
  shared public.shared_counters%rowtype;
  proposal jsonb;
  changed_fields text[];
  result jsonb;
begin
  if client_event_id is null then
    raise exception 'An event ID is required';
  end if;

  select resulting_version into prior_version
  from public.shared_counter_events
  where actor_id = (select auth.uid())
    and shared_counter_events.client_event_id = perform_shared_counter_action.client_event_id;
  if prior_version is not null then
    return prior_version;
  end if;

  select * into shared
  from public.shared_counters
  where id = target_counter
  for update;
  if not found then
    raise exception 'Shared counter not found';
  end if;

  select version into current_version
  from public.shared_counters
  where id = target_counter;

  if expected_version is not null and expected_version <> current_version
     and action_key not in ('add', 'subtract') then
    raise exception using
      errcode = '40001',
      message = 'This counter changed on another device. Reloaded the latest version; review your change and try again.';
  end if;

  if action_key in ('settings_exactvalue', 'settings_jump', 'settings_min', 'settings_max') then
    if action_value is null or jsonb_typeof(action_value) <> 'object' then
      raise exception 'A settings action requires an object value';
    end if;

    proposal := shared.counter_data;
    if action_key in ('settings_exactvalue', 'settings_jump') then
      if not (action_value ? 'value') then
        raise exception 'An exact-value action requires a value';
      end if;
      proposal := jsonb_set(proposal, '{value}', action_value->'value', true);
      changed_fields := array['value'];
    elsif action_key = 'settings_min' then
      proposal := jsonb_set(proposal, '{min}', action_value->'min', true);
      changed_fields := array['min'];
    else
      proposal := jsonb_set(proposal, '{max}', action_value->'max', true);
      changed_fields := array['max'];
    end if;

    result := public.perform_live_group_operation(
      shared.group_id,
      target_counter,
      'counter_save',
      client_event_id,
      current_version,
      shared.folder_id,
      shared.folder_id,
      changed_fields,
      shared.counter_data,
      proposal,
      shared.customization,
      shared.customization,
      shared.script,
      shared.script,
      null
    );
    return (result->>'version')::bigint;
  end if;

  perform set_config('tally.action_key', action_key, true);
  perform set_config('tally.client_event_id', client_event_id::text, true);
  perform public.perform_shared_counter_action_unlocked(target_counter, action_key, action_value);

  select version into current_version
  from public.shared_counters
  where id = target_counter;
  return current_version;
end;
$$;

revoke execute on function public.perform_shared_counter_action(uuid, text, jsonb, uuid, bigint)
  from public, anon;
grant execute on function public.perform_shared_counter_action(uuid, text, jsonb, uuid, bigint)
  to authenticated;
