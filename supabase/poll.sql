-- RYN GAME 투표: 로그인한 사람이 한 번씩 투표하고, 득표 수만 누구나 봅니다.
-- 이 파일은 한 번만 실행하세요. 아래 seed 부분을 두 번 실행하면 선택지가 두 번 들어갑니다.

create table if not exists public.polls (
  id         bigserial primary key,
  question   text not null,
  active     boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.poll_options (
  id      bigserial primary key,
  poll_id bigint not null references public.polls(id) on delete cascade,
  label   text not null,
  sort    int not null default 0
);

create table if not exists public.poll_votes (
  poll_id    bigint not null references public.polls(id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  option_id  bigint not null references public.poll_options(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);

alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;

drop policy if exists "polls_read" on public.polls;
create policy "polls_read" on public.polls for select to anon, authenticated using (true);
drop policy if exists "poll_options_read" on public.poll_options;
create policy "poll_options_read" on public.poll_options for select to anon, authenticated using (true);
-- poll_votes는 정책을 두지 않습니다. 아래 함수로만 읽고 씁니다.

revoke all on public.polls, public.poll_options, public.poll_votes from anon, authenticated;
grant select on public.polls, public.poll_options to anon, authenticated;

-- 선택지별 득표 수 (누구나)
create or replace function public.poll_results(p_poll bigint)
returns table(option_id bigint, votes bigint)
language sql stable security definer set search_path = '' as $$
  select o.id, count(v.user_id)
  from public.poll_options o
  left join public.poll_votes v on v.option_id = o.id
  where o.poll_id = p_poll
  group by o.id, o.sort
  order by o.sort
$$;

-- 내가 고른 선택지 (로그인한 본인만)
create or replace function public.my_vote(p_poll bigint)
returns bigint
language sql stable security definer set search_path = '' as $$
  select v.option_id from public.poll_votes v
  where v.poll_id = p_poll and v.user_id = auth.uid()
$$;

-- 투표하기: 로그인 필요, 한 번만 가능
create or replace function public.cast_vote(p_poll bigint, p_option bigint)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'RYN_NOT_LOGGED_IN'; end if;
  if not exists (select 1 from public.polls where id = p_poll and active) then return false; end if;
  if not exists (select 1 from public.poll_options where id = p_option and poll_id = p_poll) then return false; end if;
  insert into public.poll_votes (poll_id, user_id, option_id) values (p_poll, uid, p_option)
  on conflict do nothing;
  return true;
end $$;

revoke all on function public.poll_results(bigint) from public;
grant execute on function public.poll_results(bigint) to anon, authenticated;
revoke all on function public.my_vote(bigint) from public, anon;
grant execute on function public.my_vote(bigint) to authenticated;
revoke all on function public.cast_vote(bigint, bigint) from public, anon;
grant execute on function public.cast_vote(bigint, bigint) to authenticated;

-- seed: 첫 투표 (한 번만 실행)
insert into public.polls (question, active)
values ('다음에 만들고 싶은 게임 장르는 무엇인가요?', true);

insert into public.poll_options (poll_id, label, sort)
select p.id, x.label, x.sort
from public.polls p,
     (values ('스토리 선택지', 1), ('탐색 퍼즐', 2), ('생존 호러', 3), ('액션', 4),
             ('로그라이크', 5), ('시뮬레이션·경영', 6), ('리듬·음악', 7), ('기타 (건의함에 적어 주세요)', 8)) as x(label, sort)
where p.question = '다음에 만들고 싶은 게임 장르는 무엇인가요?';
