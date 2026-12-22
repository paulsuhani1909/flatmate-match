-- Photo gallery (up to 4 photos, first one is the main photo)
alter table public.profiles add column photos text[] not null default '{}';
grant insert (photos) on public.profiles to authenticated;
grant update (photos) on public.profiles to authenticated;

-- Photos: people can list and delete files in their own folder
create policy "list own photos" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "delete own photo" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Read receipts: only the recipient can mark a message read, and only the read_at column
alter table public.messages add column read_at timestamptz;
revoke update on public.messages from authenticated;
grant update (read_at) on public.messages to authenticated;
create policy "mark read" on public.messages for update to authenticated
  using (sender <> (select auth.uid())
    and exists (select 1 from public.matches m where m.id = match_id and (select auth.uid()) in (m.user_a, m.user_b)))
  with check (sender <> (select auth.uid())
    and exists (select 1 from public.matches m where m.id = match_id and (select auth.uid()) in (m.user_a, m.user_b)));

-- Delete my account: removes the login, which cascades to profile, swipes, matches, messages
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.users where id = (select auth.uid());
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
