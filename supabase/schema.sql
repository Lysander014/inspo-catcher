-- ============================================================
-- 灵感捕手 InspoCatcher · Supabase 建表脚本
-- 用法：Supabase 控制台 → 左侧 SQL Editor → New query → 粘贴全部 → Run
-- 可重复执行，不会因为"表已存在"报错。
-- ============================================================

create table if not exists public.inspirations (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  content     text not null,
  ai_result   jsonb not null default '{}'::jsonb,
  tags        text[] not null default '{}'::text[],
  scene       text,
  created_at  timestamptz not null default now()
);

create index if not exists inspirations_user_created_idx
  on public.inspirations (user_id, created_at desc);

-- ---------- 行级安全：每个人只能看/改自己的数据 ----------
alter table public.inspirations enable row level security;

drop policy if exists "own_select" on public.inspirations;
drop policy if exists "own_insert" on public.inspirations;
drop policy if exists "own_update" on public.inspirations;
drop policy if exists "own_delete" on public.inspirations;

create policy "own_select" on public.inspirations
  for select using (auth.uid() = user_id);

create policy "own_insert" on public.inspirations
  for insert with check (auth.uid() = user_id);

create policy "own_update" on public.inspirations
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "own_delete" on public.inspirations
  for delete using (auth.uid() = user_id);

-- ---------- 权限（新版 Supabase 必需）----------
-- 2025 之后新建的项目不再自动把新表授权给 anon / authenticated，
-- 不跑这几行，前端会报 42501 permission denied for table inspirations。
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.inspirations to authenticated;
grant select on public.inspirations to anon;
grant usage, select on all sequences in schema public to authenticated;

-- ---------- 自检：跑完应该看到 4 条 policy ----------
-- select policyname, cmd from pg_policies where tablename = 'inspirations';
