-- Grocery-list rows are shared through the Java API, which checks household membership.
create table public.shopping_items (
    household_id uuid not null references public.households(id) on delete cascade,
    id uuid not null,
    name varchar(100) not null check (char_length(btrim(name)) > 0),
    category varchar(60),
    added_by_user_id uuid references auth.users(id) on delete set null,
    checked boolean not null default false,
    created_at timestamptz not null default now(),
    primary key (household_id, id)
);

create index shopping_items_household_list_idx
    on public.shopping_items (household_id, checked, created_at desc, id desc);
create index shopping_items_added_by_idx on public.shopping_items (added_by_user_id);

alter table public.shopping_items enable row level security;
revoke all on public.shopping_items from public, anon, authenticated;
