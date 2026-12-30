-- CQConnect: tabel baru saja, tabel CQlass tidak diubah
create table if not exists public.parent_credentials(student_id uuid primary key references public.students(id) on delete cascade, salt text not null, hash text not null);
create table if not exists public.parent_attempts(nis text primary key, fails int not null default 0, locked_until timestamptz);
create table if not exists public.parent_sessions(token_hash text primary key, student_ids uuid[] not null, must_change boolean not null, expires_at timestamptz not null);
create table if not exists public.parent_home_reports(student_id uuid references public.students(id) on delete cascade, report_date date, data jsonb not null, updated_at timestamptz default now(), primary key(student_id,report_date));
create table if not exists public.parent_messages(id bigint generated always as identity primary key, student_id uuid not null references public.students(id) on delete cascade, kind text not null, data jsonb not null, status text not null default 'Baru', created_at timestamptz default now());
create table if not exists public.parent_links(student_id uuid references public.students(id) on delete cascade, linked_id uuid references public.students(id) on delete cascade, primary key(student_id,linked_id));
-- batas percobaan login, dihitung sekaligus agar tidak bisa diakali
create or replace function public.parent_try(p text) returns boolean language sql set search_path=public as $f$
 insert into parent_attempts as a(nis,fails,locked_until) values(p,1,now()+interval '15 minutes')
 on conflict(nis) do update set fails=case when a.locked_until<now() then 1 else a.fails+1 end,
 locked_until=case when a.locked_until<now() then now()+interval '15 minutes' else a.locked_until end
 returning fails<=5 $f$;
revoke execute on function public.parent_try(text) from public, anon, authenticated;
grant execute on function public.parent_try(text) to service_role;
-- PIN awal acak 6 angka (pengganti tanggal lahir)
create table if not exists public.parent_pins(student_id uuid primary key references public.students(id) on delete cascade, pin text not null);
alter table public.parent_pins enable row level security;
revoke all on public.parent_pins from anon, authenticated;
create or replace function public.parent_buat_pin() returns bigint language sql set search_path=public as $f$
 with x as (insert into parent_pins(student_id,pin)
  select id, lpad((('x'||substr(md5(gen_random_uuid()::text),1,8))::bit(32)::bigint % 1000000)::text,6,'0') from students s
  where not exists(select 1 from parent_credentials c where c.student_id=s.id)
  on conflict do nothing returning 1) select count(*) from x $f$;
revoke execute on function public.parent_buat_pin() from public, anon, authenticated;
select public.parent_buat_pin();
do $$ declare t text; begin foreach t in array array['parent_credentials','parent_attempts','parent_sessions','parent_home_reports','parent_messages','parent_links'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon, authenticated',t);
end loop; end $$;
-- Reset oleh admin (buat PIN baru setelah reset, semua perangkat keluar). Ganti NIS_ANAK:
-- with x as (select id from students where nis='NIS_ANAK'),
--  a as (delete from parent_credentials where student_id in (select id from x)),
--  b as (delete from parent_links where student_id in (select id from x) or linked_id in (select id from x))
-- delete from parent_sessions where student_ids && array(select id from x);
-- sesudah reset (atau ada siswa baru), buat PIN lagi: select parent_buat_pin();
-- Daftar PIN untuk dibagikan walas (RAHASIA, jangan diunggah ke mana pun):
-- select c.name kelas, s.nis, s.full_name, p.pin from parent_pins p join students s on s.id=p.student_id
--  join student_enrollments e on e.student_id=s.id and e.is_active join classes c on c.id=e.class_id order by 1,3;
