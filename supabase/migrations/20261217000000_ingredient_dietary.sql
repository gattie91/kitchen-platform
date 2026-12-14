-- Ingredient dietary fields that match the workbook's Ingredients tab, and the allergen keyword list.
alter table ingredients add column if not exists manual_allergens text;
alter table ingredients add column if not exists status text not null default 'Active';
alter table ingredients add column if not exists notes text;

create table if not exists allergen_keywords (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs(id) on delete cascade,
  keyword text not null,
  allergen text not null,
  note text,
  unique (org_id, keyword, allergen)
);

alter table allergen_keywords enable row level security;
drop policy if exists allergen_keywords_read on allergen_keywords;
drop policy if exists allergen_keywords_write on allergen_keywords;
create policy allergen_keywords_read on allergen_keywords for select using (is_member(org_id));
create policy allergen_keywords_write on allergen_keywords for all using (can_edit(org_id)) with check (can_edit(org_id));
grant select, insert, update, delete on allergen_keywords to authenticated;
grant all on allergen_keywords to service_role;
