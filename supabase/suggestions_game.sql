-- 건의함에 게임 항목 추가. suggestions.sql을 이미 실행했다면 이것만 한 번 실행하세요.
alter table public.suggestions
  add column if not exists game text not null default 'site'
  check (game in ('site','bookwarden','rotwake','code-incomplete','undelivered'));

-- 보내기 권한에 game 칸 추가
grant insert (body, game) on public.suggestions to authenticated;
grant select (id, body, game, reply, replied_at, created_at) on public.suggestions to authenticated;
