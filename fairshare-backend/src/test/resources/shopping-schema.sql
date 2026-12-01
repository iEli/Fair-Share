create table if not exists public.shopping_items (
    household_id uuid not null references public.households(id) on delete cascade,
    id uuid not null,
    name varchar(100) not null check (char_length(trim(name)) > 0),
    category varchar(60),
    added_by_user_id uuid references auth.users(id) on delete set null,
    checked boolean not null default false,
    created_at timestamp with time zone not null default current_timestamp,
    primary key (household_id, id)
);
