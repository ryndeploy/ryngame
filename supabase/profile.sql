-- 계정 프로필: 생년월일(한 번만 정함), 닉네임·연락 이메일(수정 가능)
-- Supabase SQL Editor에서 한 번 실행합니다. 이미 있으면 건너뜁니다.

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  birth_date date check (birth_date is null or (birth_date >= date '1900-01-01' and birth_date <= current_date)),
  nickname text check (nickname is null or char_length(nickname) between 1 and 20),
  contact_email text check (contact_email is null or char_length(contact_email) <= 254),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profile_select_own" on public.profiles;
create policy "profile_select_own" on public.profiles
  for select using (auth.uid() = user_id);

drop policy if exists "profile_insert_own" on public.profiles;
create policy "profile_insert_own" on public.profiles
  for insert with check (auth.uid() = user_id);

drop policy if exists "profile_update_own" on public.profiles;
create policy "profile_update_own" on public.profiles
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 생년월일은 한 번 저장되면 바꿀 수 없습니다 (화면이 아니라 DB에서 막습니다)
create or replace function public.profiles_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.birth_date is not null and new.birth_date is distinct from old.birth_date then
    raise exception 'birth_date_locked' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard
  before update on public.profiles
  for each row execute function public.profiles_guard();
