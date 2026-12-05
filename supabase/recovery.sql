-- RYN GAME 복구 코드: 비밀번호를 잊었을 때 아이디 + 복구 코드로 새 비밀번호를 정한다.
-- 코드 원본은 저장하지 않고 bcrypt 해시만 둔다. 틀린 시도 5번이면 15분 잠금.

create table if not exists public.recovery (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  code_hash    text not null,
  fails        int not null default 0,
  locked_until timestamptz,
  updated_at   timestamptz not null default now()
);
alter table public.recovery enable row level security;   -- 정책 없음: 표를 직접 읽거나 쓸 수 없음
revoke all on public.recovery from anon, authenticated;

-- 16자리 코드 (헷갈리는 0/O/1/I 제외), XXXX-XXXX-XXXX-XXXX
create or replace function public.ryn_new_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  b bytea := extensions.gen_random_bytes(16);
  s text := '';
begin
  for i in 0..15 loop
    s := s || substr(a, (get_byte(b, i) % 32) + 1, 1);
    if i in (3, 7, 11) then s := s || '-'; end if;
  end loop;
  return s;
end $$;

-- 로그인한 사람이 새 복구 코드를 받는다 (예전 코드는 못 쓰게 됨)
create or replace function public.set_recovery_code() returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  c text;
begin
  if uid is null then raise exception 'RYN_NOT_LOGGED_IN'; end if;
  c := public.ryn_new_code();
  insert into public.recovery (user_id, code_hash, fails, locked_until, updated_at)
  values (uid, extensions.crypt(c, extensions.gen_salt('bf')), 0, null, now())
  on conflict (user_id) do update
    set code_hash = excluded.code_hash, fails = 0, locked_until = null, updated_at = now();
  return c;
end $$;

-- 아이디 + 복구 코드로 비밀번호 바꾸기. 성공하면 새 복구 코드를 돌려준다.
create or replace function public.reset_password_with_code(p_username text, p_code text, p_new_password text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid;
  r public.recovery%rowtype;
  norm text;
  c text;
begin
  if length(coalesce(p_new_password, '')) < 6 then
    return jsonb_build_object('ok', false, 'error', 'weak_password');
  end if;
  select id into uid from auth.users where email = lower(trim(coalesce(p_username, ''))) || '@id.ryngame.com';
  if uid is null then return jsonb_build_object('ok', false, 'error', 'bad_code'); end if;
  select * into r from public.recovery where user_id = uid for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'bad_code'); end if;
  if r.locked_until is not null and r.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'locked');
  end if;

  norm := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  norm := substr(norm, 1, 4) || '-' || substr(norm, 5, 4) || '-' || substr(norm, 9, 4) || '-' || substr(norm, 13, 4);
  if extensions.crypt(norm, r.code_hash) <> r.code_hash then
    update public.recovery
       set fails = fails + 1,
           locked_until = case when fails + 1 >= 5 then now() + interval '15 minutes' else null end
     where user_id = uid;
    return jsonb_build_object('ok', false, 'error', case when r.fails + 1 >= 5 then 'locked' else 'bad_code' end);
  end if;

  update auth.users
     set encrypted_password = extensions.crypt(p_new_password, extensions.gen_salt('bf')), updated_at = now()
   where id = uid;
  begin
    delete from auth.sessions where user_id = uid;   -- 다른 기기의 로그인은 끊는다
  exception when others then null;
  end;

  c := public.ryn_new_code();
  update public.recovery
     set code_hash = extensions.crypt(c, extensions.gen_salt('bf')), fails = 0, locked_until = null, updated_at = now()
   where user_id = uid;
  return jsonb_build_object('ok', true, 'code', c);
end $$;

revoke all on function public.ryn_new_code() from public, anon, authenticated;
revoke all on function public.set_recovery_code() from public, anon;
grant execute on function public.set_recovery_code() to authenticated;
revoke all on function public.reset_password_with_code(text, text, text) from public;
grant execute on function public.reset_password_with_code(text, text, text) to anon, authenticated;
