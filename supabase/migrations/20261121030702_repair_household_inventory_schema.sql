-- Bring older inventory tables in line with the household API.
alter table public.inventory_items
    add column if not exists household_id uuid references public.households(id) on delete cascade,
    add column if not exists icon varchar(16) not null default '📦';

-- Preserve existing unassigned rows while requiring a household for future writes.
do $$
begin
    if exists (
        select 1 from pg_attribute
        where attrelid = 'public.inventory_items'::regclass
          and attname = 'household_id' and not attnotnull
    ) and not exists (
        select 1 from pg_constraint
        where conrelid = 'public.inventory_items'::regclass
          and conname = 'inventory_items_household_required'
    ) then
        alter table public.inventory_items
            add constraint inventory_items_household_required
            check (household_id is not null) not valid;
    end if;
end;
$$;

create index if not exists inventory_items_household_name_idx
    on public.inventory_items (household_id, (lower(name)));

alter table public.inventory_items enable row level security;
revoke all on public.inventory_items from public, anon, authenticated;
