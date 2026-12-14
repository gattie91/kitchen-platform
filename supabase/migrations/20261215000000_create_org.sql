-- Lets a signed-in person create a kitchen and become its owner.
create or replace function create_org(org_name text, org_slug text) returns uuid
language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  insert into orgs (name, slug) values (org_name, org_slug) returning id into new_id;
  insert into org_members (org_id, user_id, role) values (new_id, auth.uid(), 'owner');
  insert into wo_settings (org_id) values (new_id);
  return new_id;
end $$;

revoke all on function create_org(text, text) from public;
grant execute on function create_org(text, text) to authenticated;
