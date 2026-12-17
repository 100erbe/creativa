-- =====================================================================
-- CREATIVA — Alerta de lluvia a las 19:00 del día anterior (Europe/Madrid)
--   1. alertas_lluvia_enviadas: idempotencia por usuario y día objetivo.
--   2. pg_cron llama a /api/cron/alerta-lluvia a las 17:00 y 18:00 UTC
--      todos los días; el endpoint comprueba que sean las 19:xx en Madrid.
-- =====================================================================

create table if not exists public.alertas_lluvia_enviadas (
  id             bigint generated always as identity primary key,
  usuario_id     uuid not null references public.usuarios(id) on delete cascade,
  fecha_objetivo date not null,
  puntos         integer not null,
  enviado_en     timestamptz not null default now(),
  unique (usuario_id, fecha_objetivo)
);

alter table public.alertas_lluvia_enviadas enable row level security;
revoke all on public.alertas_lluvia_enviadas from anon, authenticated;

create or replace function public.llamar_alerta_lluvia()
returns void
language plpgsql
security definer
set search_path = public, extensions, vault
as $$
declare
  v_secreto text;
begin
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret' limit 1;
  perform net.http_post(
    url     := public.url_app() || '/api/cron/alerta-lluvia',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || coalesce(v_secreto, '')),
    body    := '{}'::jsonb,
    timeout_milliseconds := 25000
  );
end;
$$;

revoke all on function public.llamar_alerta_lluvia() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'alerta-lluvia-17utc') then
    perform cron.unschedule('alerta-lluvia-17utc');
  end if;
  if exists (select 1 from cron.job where jobname = 'alerta-lluvia-18utc') then
    perform cron.unschedule('alerta-lluvia-18utc');
  end if;
end;
$$;

select cron.schedule('alerta-lluvia-17utc', '0 17 * * *', $$select public.llamar_alerta_lluvia()$$);
select cron.schedule('alerta-lluvia-18utc', '0 18 * * *', $$select public.llamar_alerta_lluvia()$$);
