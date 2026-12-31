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

create table public.tally_maintenance (
  singleton boolean primary key default true check (singleton),
  mode text not null check (mode in (
    'update_fullscreen', 'update_warning', 'update_sync_off',
    'bugfix_fullscreen', 'bugfix_warning', 'bugfix_sync_off'
  ))
);

create table public.tally_maintenance_authorized_users (
  user_id uuid primary key references auth.users (id) on delete cascade
);

alter table public.tally_maintenance enable row level security;
alter table public.tally_maintenance_authorized_users enable row level security;

revoke all on public.tally_maintenance, public.tally_maintenance_authorized_users
  from public, anon, authenticated;
grant select on public.tally_maintenance to anon, authenticated;
grant select on public.tally_maintenance_authorized_users to anon, authenticated;
grant all on public.tally_maintenance, public.tally_maintenance_authorized_users to service_role;

create policy "Anyone can read the current maintenance mode"
on public.tally_maintenance for select to anon, authenticated
using (true);

create policy "Users can check only their own maintenance authorization"
on public.tally_maintenance_authorized_users for select to authenticated
using (user_id = (select auth.uid()));

create function public.tally_maintenance_status()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'mode', (select mode from public.tally_maintenance),
    'user_id', (select auth.uid()),
    'authorized', exists (
      select 1 from public.tally_maintenance_authorized_users
      where user_id = (select auth.uid())
    )
  );
$$;

revoke all on function public.tally_maintenance_status() from public, anon, authenticated;
grant execute on function public.tally_maintenance_status() to anon, authenticated;

create function public.tally_cloud_sync_allowed()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(status ->> 'mode' not in (
    'update_fullscreen', 'update_sync_off', 'bugfix_fullscreen', 'bugfix_sync_off'
  ), true) or (status ->> 'authorized')::boolean
  from (select public.tally_maintenance_status() as status) as maintenance;
$$;

revoke all on function public.tally_cloud_sync_allowed() from public, anon, authenticated;
grant execute on function public.tally_cloud_sync_allowed() to authenticated;

-- Restrictive policies supplement the existing user_data ownership checks.
create policy "Maintenance controls personal cloud access"
on public.user_data as restrictive for all to authenticated
using ((select public.tally_cloud_sync_allowed()))
with check ((select public.tally_cloud_sync_allowed()));
