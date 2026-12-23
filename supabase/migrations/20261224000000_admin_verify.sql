-- Remove self-verification. Only an admin can mark someone's ID as checked.
drop function if exists public.demo_verify_my_id();
update public.profiles set id_verified = false;

create or replace function public.admin_set_verified(target uuid, value boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  update public.profiles set id_verified = value where id = target;
end $$;
revoke all on function public.admin_set_verified(uuid, boolean) from public, anon;
grant execute on function public.admin_set_verified(uuid, boolean) to authenticated;
