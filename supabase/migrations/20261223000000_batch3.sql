-- Shared house checklist
create or replace function public.in_match(m uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.matches where id = m and (select auth.uid()) in (user_a, user_b));
$$;

create table public.house_notes (
  match_id uuid not null references public.matches(id) on delete cascade,
  item text not null check (item in ('rent', 'deposit', 'chores', 'guests', 'rules')),
  note text not null default '' check (char_length(note) <= 500),
  updated_at timestamptz not null default now(),
  primary key (match_id, item)
);
create table public.house_agreements (
  match_id uuid not null references public.matches(id) on delete cascade,
  item text not null check (item in ('rent', 'deposit', 'chores', 'guests', 'rules')),
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (match_id, item, user_id)
);
alter table public.house_notes enable row level security;
alter table public.house_agreements enable row level security;
revoke all on public.house_notes, public.house_agreements from anon;

create policy "read notes" on public.house_notes for select to authenticated using (public.in_match(match_id));
create policy "add notes" on public.house_notes for insert to authenticated with check (public.in_match(match_id));
create policy "edit notes" on public.house_notes for update to authenticated using (public.in_match(match_id));
create policy "read agreements" on public.house_agreements for select to authenticated using (public.in_match(match_id));
create policy "agree" on public.house_agreements for insert to authenticated
  with check (user_id = (select auth.uid()) and public.in_match(match_id));
create policy "undo agreement" on public.house_agreements for delete to authenticated
  using (user_id = (select auth.uid()));

-- Changing a note clears both agreements for it
create or replace function public.reset_agreements() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.note is distinct from old.note then
    delete from public.house_agreements where match_id = new.match_id and item = new.item;
  end if;
  return new;
end $$;
create trigger house_notes_reset after insert or update on public.house_notes
for each row execute function public.reset_agreements();

-- Admins and bans. Nobody can add themselves as admin through the app.
create table public.admins (user_id uuid primary key references auth.users(id) on delete cascade);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;

create table public.bans (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.bans enable row level security;
revoke all on public.bans from anon;
create policy "admins manage bans" on public.bans for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create or replace function public.is_banned() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bans where user_id = (select auth.uid()));
$$;

alter table public.reports add column resolved boolean not null default false;
revoke update on public.reports from authenticated;
grant update (resolved) on public.reports to authenticated;
create policy "admins read reports" on public.reports for select to authenticated using (public.is_admin());
create policy "admins resolve reports" on public.reports for update to authenticated using (public.is_admin());

-- Banned people can't swipe, message, list or edit, and are hidden from everyone
create policy "banned cannot swipe" on public.swipes as restrictive for insert to authenticated with check (not public.is_banned());
create policy "banned cannot message" on public.messages as restrictive for insert to authenticated with check (not public.is_banned());
create policy "banned cannot add listing" on public.listings as restrictive for insert to authenticated with check (not public.is_banned());
create policy "banned cannot edit listing" on public.listings as restrictive for update to authenticated using (not public.is_banned());
create policy "banned cannot edit profile" on public.profiles as restrictive for update to authenticated using (not public.is_banned());

create or replace function public.drop_matches_on_ban() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.matches where new.user_id in (user_a, user_b);
  return new;
end $$;
create trigger bans_drop_matches after insert on public.bans
for each row execute function public.drop_matches_on_ban();

create or replace function public.hidden_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select blocked from public.blocks where blocker = (select auth.uid())
  union
  select blocker from public.blocks where blocked = (select auth.uid())
  union
  select user_id from public.bans;
$$;

alter publication supabase_realtime add table public.house_notes, public.house_agreements;
