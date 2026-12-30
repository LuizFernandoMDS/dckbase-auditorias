create table if not exists public.dck_auditorias (
  id text primary key,
  receipt text not null,
  details jsonb not null,
  pdf text not null,
  audio text,
  audio_type text,
  audio_expires_at timestamptz,
  expires_at timestamptz,
  revision integer not null default 0
);
alter table public.dck_auditorias enable row level security;
revoke all on public.dck_auditorias from anon, authenticated;
grant select, insert, update, delete on public.dck_auditorias to service_role;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('dck-expirar-auditorias', '* * * * *', $$
  delete from public.dck_auditorias where expires_at <= now();
  update public.dck_auditorias
    set audio = null, audio_type = null, audio_expires_at = null, revision = revision + 1
    where audio_expires_at <= now();
$$);
