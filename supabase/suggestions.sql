-- RYN GAME 건의함: 로그인한 사람이 건의를 보내고, 본인 건의와 답을 봅니다.
-- 답(reply)은 Supabase 대시보드(Table Editor)에서 직접 적습니다. 대시보드는 권한 제한을 받지 않습니다.

create table if not exists public.suggestions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 1000),
  reply      text,
  replied_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.suggestions enable row level security;

-- 보내기: 본인 이름으로만, 하루 5건까지
drop policy if exists "suggest_insert_own" on public.suggestions;
create policy "suggest_insert_own" on public.suggestions
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and (select count(*) from public.suggestions s
         where s.user_id = auth.uid() and s.created_at > now() - interval '1 day') < 5
  );

-- 보기: 본인 건의만 (답 포함)
drop policy if exists "suggest_select_own" on public.suggestions;
create policy "suggest_select_own" on public.suggestions
  for select to authenticated
  using (user_id = auth.uid());

revoke all on public.suggestions from anon, authenticated;
grant insert (body) on public.suggestions to authenticated;
grant select (id, body, reply, replied_at, created_at) on public.suggestions to authenticated;
