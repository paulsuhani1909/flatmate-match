-- Photos: public bucket, people can only write inside their own folder
insert into storage.buckets (id, name, public) values ('photos', 'photos', true)
on conflict (id) do nothing;

create policy "upload own photo" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "replace own photo" on storage.objects for update to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Meet-first step: each person marks "we met" on a match
create table public.match_steps (
  match_id uuid not null references public.matches(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  met boolean not null default false,
  primary key (match_id, user_id)
);
alter table public.match_steps enable row level security;
revoke all on public.match_steps from anon;

create policy "read steps" on public.match_steps for select to authenticated
  using (exists (select 1 from public.matches m where m.id = match_id and (select auth.uid()) in (m.user_a, m.user_b)));
create policy "insert own step" on public.match_steps for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.matches m where m.id = match_id and (select auth.uid()) in (m.user_a, m.user_b)));
create policy "update own step" on public.match_steps for update to authenticated
  using (user_id = (select auth.uid()));

-- Block and report
create table public.blocks (
  blocker uuid not null references public.profiles(id) on delete cascade,
  blocked uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
create table public.reports (
  id bigint generated always as identity primary key,
  reporter uuid not null references public.profiles(id) on delete cascade,
  reported uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (char_length(reason) between 3 and 500),
  created_at timestamptz not null default now(),
  check (reporter <> reported)
);
alter table public.blocks enable row level security;
alter table public.reports enable row level security;
revoke all on public.blocks, public.reports from anon;

create policy "read own blocks" on public.blocks for select to authenticated using (blocker = (select auth.uid()));
create policy "block someone" on public.blocks for insert to authenticated with check (blocker = (select auth.uid()));
create policy "unblock" on public.blocks for delete to authenticated using (blocker = (select auth.uid()));
create policy "file a report" on public.reports for insert to authenticated with check (reporter = (select auth.uid()));

-- Blocking ends any match between the two people
create or replace function public.drop_match_on_block() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.matches
  where user_a = least(new.blocker, new.blocked) and user_b = greatest(new.blocker, new.blocked);
  return new;
end $$;
create trigger blocks_drop_match after insert on public.blocks
for each row execute function public.drop_match_on_block();

-- Ids to hide from Discover: people I blocked and people who blocked me
create or replace function public.hidden_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select blocked from public.blocks where blocker = (select auth.uid())
  union
  select blocker from public.blocks where blocked = (select auth.uid());
$$;
revoke all on function public.hidden_ids() from public, anon;
grant execute on function public.hidden_ids() to authenticated;

-- DEMO ONLY: lets a user mark their own ID as verified.
-- Before real use, delete this and set id_verified from a verification provider's webhook.
create or replace function public.demo_verify_my_id() returns void
language sql security definer set search_path = '' as $$
  update public.profiles set id_verified = true where id = (select auth.uid());
$$;
revoke all on function public.demo_verify_my_id() from public, anon;
grant execute on function public.demo_verify_my_id() to authenticated;

alter publication supabase_realtime add table public.match_steps;
