-- Kitchen platform: one space (organisation) per kitchen business.
-- Every table carries org_id and is protected by row level security.

create extension if not exists pgcrypto;

create table orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  created_at timestamptz not null default now()
);

create table org_members (
  org_id uuid not null references orgs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'editor' check (role in ('owner', 'editor', 'viewer')),
  primary key (org_id, user_id)
);

create or replace function is_member(o uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from org_members m where m.org_id = o and m.user_id = auth.uid());
$$;

create or replace function can_edit(o uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from org_members m where m.org_id = o and m.user_id = auth.uid() and m.role in ('owner', 'editor'));
$$;

-- Units are shared by everyone.
create table units (
  code text primary key,
  base text not null check (base in ('g', 'ml', 'ea')),
  factor numeric not null check (factor > 0)
);
insert into units values ('g','g',1),('kg','g',1000),('ml','ml',1),('L','ml',1000),('ea','ea',1),('dozen','ea',12);

create table catalogue_items (
  org_id uuid not null references orgs(id) on delete cascade,
  item_no text not null, -- Birchstreet Item #, kept as text for leading zeros
  name text not null,
  long_desc text,
  brand text,
  price_uom text,
  price numeric,
  active boolean not null default true,
  order_uom text,
  primary key (org_id, item_no)
);

create table ingredients (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs(id) on delete cascade,
  code text not null,
  description text not null,
  supplier text,
  supplier_code text,
  price numeric,
  ingredients_text text,
  allergens text[] not null default '{}',
  vegan text check (vegan in ('Y', 'N', '')),
  vegetarian text check (vegetarian in ('Y', 'N', '')),
  halal text check (halal in ('Y', 'N', '')),
  order_uom text,
  pack_size numeric,
  pack_uom text references units(code),
  updated_at timestamptz not null default now(),
  unique (org_id, code)
);

create table recipes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs(id) on delete cascade,
  code text not null,
  name text not null,
  type text not null default 'sub' check (type in ('main', 'sub')),
  category text,
  yield_qty numeric,
  yield_uom text not null default 'kg' references units(code),
  portions numeric,
  method text,
  critical_info text,
  service_process text,
  status text not null default 'active' check (status in ('active', 'inactive')),
  notes text,
  updated_at timestamptz not null default now(),
  unique (org_id, code)
);

create table recipe_lines (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs(id) on delete cascade,
  recipe_id uuid not null references recipes(id) on delete cascade,
  seq int not null,
  ingredient_id uuid references ingredients(id) on delete restrict,
  sub_recipe_id uuid references recipes(id) on delete restrict,
  qty numeric,
  uom text not null references units(code),
  note text,
  check ((ingredient_id is null) <> (sub_recipe_id is null)),
  check (sub_recipe_id is distinct from recipe_id)
);
create index on recipe_lines (recipe_id, seq);

create table equipment (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs(id) on delete cascade,
  code text not null,
  description text not null,
  category text,
  location text,
  stock numeric,
  minimum numeric,
  status text not null default 'active',
  notes text,
  unique (org_id, code)
);

create table recipe_equipment (
  org_id uuid not null references orgs(id) on delete cascade,
  recipe_id uuid not null references recipes(id) on delete cascade,
  equipment_id uuid not null references equipment(id) on delete restrict,
  qty numeric not null default 1,
  note text,
  primary key (recipe_id, equipment_id)
);

create table plan_lines (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs(id) on delete cascade,
  prep_date date not null,
  recipe_id uuid references recipes(id) on delete set null,
  qty numeric,
  basis text not null default 'portions' check (basis in ('portions', 'batches', 'yield')),
  event text,
  source text not null default 'manual', -- manual | momentus
  wo_line_id uuid,
  created_at timestamptz not null default now()
);
create index on plan_lines (org_id, prep_date);

-- Momentus work order imports
create table wo_settings (
  org_id uuid primary key references orgs(id) on delete cascade,
  unwanted text[] not null default '{}',
  exact_exclusions text[] not null default '{}',
  partial_exclusions text[] not null default '{nespresso,"barista external supply charge","food external supply charge","stand alone barista"}',
  order_form_exclusions text[] not null default '{"setups - foc"}',
  sections jsonb not null default '{"sections":[{"section":"Larder","prepAreas":["larder"]},{"section":"Sauce","prepAreas":["sauce","sause"]},{"section":"Plated","prepAreas":["plated"]}],"everySection":["other","combo"],"everySectionExcept":["Plated"]}'
);

create table wo_imports (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs(id) on delete cascade,
  filename text,
  uploaded_by uuid references auth.users(id),
  uploaded_at timestamptz not null default now(),
  first_date date,
  last_date date,
  summary jsonb not null default '{}'
);

create table wo_lines (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs(id) on delete cascade,
  import_id uuid not null references wo_imports(id) on delete cascade,
  row_no int not null,
  prep_date date,
  event_id text,
  event_name text,
  service_time text,
  space text,
  units numeric,
  prep_area text,
  description text,
  notes text,
  status text,
  order_form text,
  charge numeric,
  end_time text,
  is_package boolean not null default false,
  package_row int,
  qty numeric,
  sections text[] not null default '{}',
  removed_reason text
);
create index on wo_lines (import_id, row_no);

-- Which recipe a Momentus menu item makes (matched on the cleaned description).
create table momentus_dish_links (
  org_id uuid not null references orgs(id) on delete cascade,
  description_key text not null,
  recipe_id uuid not null references recipes(id) on delete cascade,
  primary key (org_id, description_key)
);

-- Row level security: members read, owners and editors write.
do $$
declare t text;
begin
  foreach t in array array['catalogue_items','ingredients','recipes','recipe_lines','equipment','recipe_equipment','plan_lines','wo_settings','wo_imports','wo_lines','momentus_dish_links'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for select using (is_member(org_id))', t || '_read', t);
    execute format('create policy %I on %I for all using (can_edit(org_id)) with check (can_edit(org_id))', t || '_write', t);
  end loop;
end $$;

alter table orgs enable row level security;
create policy orgs_read on orgs for select using (is_member(id));
alter table org_members enable row level security;
create policy members_read on org_members for select using (user_id = auth.uid() or is_member(org_id));
alter table units enable row level security;
create policy units_read on units for select using (true);
