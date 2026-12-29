-- CQConnect: tabel baru saja, tabel CQlass tidak diubah
create table if not exists public.parent_credentials(student_id uuid primary key references public.students(id) on delete cascade, salt text not null, hash text not null);
create table if not exists public.parent_attempts(nis text primary key, fails int not null default 0, locked_until timestamptz);
create table if not exists public.parent_sessions(token_hash text primary key, student_ids uuid[] not null, must_change boolean not null, expires_at timestamptz not null);
create table if not exists public.parent_home_reports(student_id uuid references public.students(id) on delete cascade, report_date date, data jsonb not null, updated_at timestamptz default now(), primary key(student_id,report_date));
create table if not exists public.parent_messages(id bigint generated always as identity primary key, student_id uuid not null references public.students(id) on delete cascade, kind text not null, data jsonb not null, status text not null default 'Baru', created_at timestamptz default now());
do $$ declare t text; begin foreach t in array array['parent_credentials','parent_attempts','parent_sessions','parent_home_reports','parent_messages'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon, authenticated',t);
end loop; end $$;
-- Reset password oleh admin (kembali ke tanggal lahir):
-- delete from parent_credentials where student_id=(select id from students where nis='NIS_ANAK');
