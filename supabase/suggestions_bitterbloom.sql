-- 건의함에 BITTERBLOOM 항목 추가. suggestions_game.sql을 이미 실행했다면 이것만 한 번 실행하세요.
alter table public.suggestions drop constraint if exists suggestions_game_check;
alter table public.suggestions
  add constraint suggestions_game_check
  check (game in ('site','bookwarden','rotwake','code-incomplete','undelivered','bitterbloom'));
