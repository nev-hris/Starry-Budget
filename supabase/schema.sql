-- =========================================================
-- STARRY BUDGET — database for optional accounts + cloud sync
-- ---------------------------------------------------------
-- what it made last time, and it never deletes saved budgets.
-- =========================================================


-- 1. THE TABLE -------------------------------------------------
-- One row per user. "data" holds the whole budget as JSON, in
-- exactly the same shape the app keeps in localStorage.
create table if not exists public.budgets (
  -- Which user the row belongs to. If the user is deleted
  -- (Authentication → Users), their row is deleted too.
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb not null,
  -- Goes up by 1 on every save. The app uses it to notice when
  -- another device saved in between, instead of overwriting it.
  version    integer not null default 1,
  updated_at timestamptz not null default now()
);


-- 2. ROW LEVEL SECURITY (RLS) ----------------------------------
-- With RLS on, nobody can see or change ANY row unless a policy
-- below allows it. This is what keeps each budget private.
alter table public.budgets enable row level security;


-- 3. WHO MAY USE THE TABLE -------------------------------------
-- "anon" = visitors who are not signed in (guests): no access at all.
-- "authenticated" = signed-in users: may use the table, but the
-- policies below still limit them to their OWN row.
revoke all on table public.budgets from anon;
grant select, insert, update, delete on table public.budgets to authenticated;


-- 4. POLICIES: each user may only touch their own row ---------
-- auth.uid() is the id of the signed-in user, taken from their
-- login token (which Supabase signs, so it can't be faked).
-- "drop policy if exists" makes this part safe to run again.

drop policy if exists "Users can read their own budget" on public.budgets;
create policy "Users can read their own budget"
  on public.budgets for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own budget" on public.budgets;
create policy "Users can create their own budget"
  on public.budgets for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own budget" on public.budgets;
create policy "Users can update their own budget"
  on public.budgets for update
  to authenticated
  using ((select auth.uid()) = user_id)        -- which rows they may change
  with check ((select auth.uid()) = user_id);  -- and they can't give a row away

drop policy if exists "Users can delete their own budget" on public.budgets;
create policy "Users can delete their own budget"
  on public.budgets for delete
  to authenticated
  using ((select auth.uid()) = user_id);
