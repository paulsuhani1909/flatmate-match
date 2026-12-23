-- What the person is looking for
alter table public.profiles add column mode text not null default 'flatshare'
  check (mode in ('need_room', 'have_room', 'flatshare'));
grant insert (mode) on public.profiles to authenticated;
grant update (mode) on public.profiles to authenticated;

-- One room listing per person
create table public.listings (
  owner uuid primary key references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 80),
  rent int not null check (rent >= 0),
  deposit int check (deposit >= 0),
  available_from date,
  furnished boolean not null default false,
  bills_included boolean not null default false,
  description text check (char_length(description) <= 600),
  photos text[] not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.listings enable row level security;
revoke all on public.listings from anon;

create policy "read listings" on public.listings for select to authenticated
  using (active or owner = (select auth.uid()));
create policy "add own listing" on public.listings for insert to authenticated
  with check (owner = (select auth.uid()));
create policy "edit own listing" on public.listings for update to authenticated
  using (owner = (select auth.uid()));
create policy "remove own listing" on public.listings for delete to authenticated
  using (owner = (select auth.uid()));
