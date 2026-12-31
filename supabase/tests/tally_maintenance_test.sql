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

begin;
select plan(20);

select is_empty('select * from public.tally_maintenance', 'starts in normal mode');
select is_empty('select * from public.tally_maintenance_authorized_users', 'starts without exceptions');

insert into auth.users (id, email) values
  ('81000000-0000-0000-0000-000000000001', 'maintenance-member@example.test'),
  ('81000000-0000-0000-0000-000000000002', 'maintenance-visitor@example.test');
insert into public.user_data (user_id) values
  ('81000000-0000-0000-0000-000000000001'),
  ('81000000-0000-0000-0000-000000000002');
insert into public.tally_maintenance_authorized_users (user_id)
values ('81000000-0000-0000-0000-000000000001');
insert into public.tally_maintenance (mode) values ('bugfix_fullscreen');

select throws_ok(
  $$insert into public.tally_maintenance (mode) values ('update_warning')$$,
  '23505', null, 'only one mode can be active'
);
set local role anon;
select is(public.tally_maintenance_status()->>'mode', 'bugfix_fullscreen', 'visitors can see the active event');
select is_empty('select * from public.tally_maintenance_authorized_users', 'visitors cannot list authorized users');
select throws_ok(
  $$delete from public.tally_maintenance$$,
  '42501', null, 'visitors cannot change the mode'
);

set local role authenticated;
set local request.jwt.claim.sub = '81000000-0000-0000-0000-000000000002';
select is(public.tally_maintenance_status()->>'authorized', 'false', 'other accounts are unauthorized');
select is_empty('select * from public.user_data', 'fullscreen mode blocks personal cloud reads');
select throws_ok(
  $$insert into public.user_data (user_id) values ('81000000-0000-0000-0000-000000000002')
    on conflict (user_id) do update set counters = '[]'$$,
  '42501', null, 'fullscreen mode blocks personal cloud upserts'
);
select throws_ok(
  $$select public.update_user_data_revision(0, '81000000-0000-0000-0000-000000000003', '[]', '{}', '{}', '{}', '[]')$$,
  '42501', 'Cloud sync is paused for maintenance', 'fullscreen mode blocks revision uploads'
);
select throws_ok(
  $$select public.update_user_data_revision(0, '81000000-0000-0000-0000-000000000003', '[]', '{}', '{}', '{}')$$,
  '42501', 'Cloud sync is paused for maintenance', 'fullscreen mode also blocks legacy revision uploads'
);
select throws_ok(
  $$select public.send_counter_copy_from_source('counter', 'maintenance-member@example.test')$$,
  '42501', 'Cloud sync is paused for maintenance', 'fullscreen mode blocks copying from the cloud workspace'
);
select throws_ok(
  $$select public.claim_counter_copy(-1, '81000000-0000-0000-0000-000000000003')$$,
  '42501', 'Cloud sync is paused for maintenance', 'fullscreen mode blocks accepting a copy into the cloud workspace'
);
select throws_ok(
  $$insert into public.tally_maintenance_authorized_users (user_id) values ('81000000-0000-0000-0000-000000000002')$$,
  '42501', null, 'signed-in users cannot grant themselves an exception'
);

set local request.jwt.claim.sub = '81000000-0000-0000-0000-000000000001';
select is(public.tally_maintenance_status()->>'authorized', 'true', 'the allowlisted account is authorized');
select results_eq(
  $$update public.user_data set counters = '[]' returning user_id$$,
  $$values ('81000000-0000-0000-0000-000000000001'::uuid)$$,
  'authorized accounts can still sync, with ownership enforced'
);
select is(
  public.update_user_data_revision(0, '81000000-0000-0000-0000-000000000003', '[]', '{}', '{}', '{}', '[]'),
  1::bigint, 'authorized accounts can upload revisions'
);

reset role;
update public.tally_maintenance set mode = 'update_sync_off';
set local role authenticated;
set local request.jwt.claim.sub = '81000000-0000-0000-0000-000000000002';
select is_empty(
  $$update public.user_data set counters = '[]' returning user_id$$,
  'sync-off mode also blocks direct updates'
);
select is_empty(
  $$delete from public.user_data returning user_id$$,
  'sync-off mode blocks direct deletes'
);

reset role;
update public.tally_maintenance set mode = 'update_warning';
set local role authenticated;
select results_eq(
  $$update public.user_data set counters = '[]' returning user_id$$,
  $$values ('81000000-0000-0000-0000-000000000002'::uuid)$$,
  'warning-only mode preserves personal sync'
);

select * from finish();
rollback;
