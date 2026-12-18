create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  age int check (age between 18 and 99),
  role text,
  bio text,
  area text not null,
  budget_min int not null,
  budget_max int not null check (budget_max >= budget_min),
  sleep smallint not null check (sleep between 0 and 2),
  cleaning smallint not null check (cleaning between 0 and 2),
  smoking smallint not null check (smoking between 0 and 2),
  pets smallint not null check (pets between 0 and 2),
  photo_url text,
  id_verified boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.swipes (
  swiper uuid not null references public.profiles(id) on delete cascade,
  target uuid not null references public.profiles(id) on delete cascade,
  liked boolean not null,
  created_at timestamptz not null default now(),
  primary key (swiper, target),
  check (swiper <> target)
);

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references public.profiles(id) on delete cascade,
  user_b uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (user_a < user_b),
  unique (user_a, user_b)
);

create table public.messages (
  id bigint generated always as identity primary key,
  match_id uuid not null references public.matches(id) on delete cascade,
  sender uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);

create or replace function public.make_match() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.liked and exists (
    select 1 from public.swipes s
    where s.swiper = new.target and s.target = new.swiper and s.liked
  ) then
    insert into public.matches (user_a, user_b)
    values (least(new.swiper, new.target), greatest(new.swiper, new.target))
    on conflict do nothing;
  end if;
  return new;
end $$;

create trigger swipes_make_match after insert on public.swipes
for each row execute function public.make_match();

alter table public.profiles enable row level security;
alter table public.swipes enable row level security;
alter table public.matches enable row level security;
alter table public.messages enable row level security;

revoke all on public.profiles, public.swipes, public.matches, public.messages from anon;
revoke insert, update on public.profiles from authenticated;
grant insert (id, name, age, role, bio, area, budget_min, budget_max, sleep, cleaning, smoking, pets, photo_url)
  on public.profiles to authenticated;
grant update (name, age, role, bio, area, budget_min, budget_max, sleep, cleaning, smoking, pets, photo_url)
  on public.profiles to authenticated;

create policy "read profiles" on public.profiles for select to authenticated using (true);
create policy "insert own profile" on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy "update own profile" on public.profiles for update to authenticated using (id = (select auth.uid()));

create policy "read own swipes" on public.swipes for select to authenticated using (swiper = (select auth.uid()));
create policy "insert own swipes" on public.swipes for insert to authenticated with check (swiper = (select auth.uid()));

create policy "read own matches" on public.matches for select to authenticated
  using ((select auth.uid()) in (user_a, user_b));
create policy "unmatch" on public.matches for delete to authenticated
  using ((select auth.uid()) in (user_a, user_b));

create policy "read match messages" on public.messages for select to authenticated
  using (exists (select 1 from public.matches m where m.id = match_id and (select auth.uid()) in (m.user_a, m.user_b)));
create policy "send match messages" on public.messages for insert to authenticated
  with check (sender = (select auth.uid()) and exists (select 1 from public.matches m where m.id = match_id and (select auth.uid()) in (m.user_a, m.user_b)));

alter publication supabase_realtime add table public.messages, public.matches;
