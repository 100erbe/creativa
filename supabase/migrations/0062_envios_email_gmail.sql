-- =====================================================================
-- CREATIVA — Envío directo de emails desde Gmail
--   1. reclamaciones.enviada: la reclamación por email se envió desde la app
--      (false = se dejó como borrador en Gmail para enviarlo desde allí).
--   2. envios_email: registro de cada documento (presupuesto, factura…) enviado por
--      email desde la app con la cuenta de Gmail conectada. Solo admin.
-- =====================================================================

alter table public.reclamaciones
  add column if not exists enviada boolean not null default false;

create table if not exists public.envios_email (
  id                bigserial primary key,
  documento_id      integer references public.documentos(id) on delete set null,
  cliente_id        integer references public.clientes(id) on delete cascade,
  enviado_por       uuid references public.usuarios(id) on delete set null default auth.uid(),
  enviado_en        timestamptz not null default now(),
  remitente         text not null,
  destinatarios     text[] not null default '{}',
  asunto            text not null,
  adjuntos          text[] not null default '{}',
  gmail_mensaje_id  text
);
create index if not exists envios_email_documento_idx on public.envios_email (documento_id, enviado_en desc);
create index if not exists envios_email_cliente_idx on public.envios_email (cliente_id, enviado_en desc);
alter table public.envios_email enable row level security;
revoke all on public.envios_email from anon;
create policy envios_email_admin_todo on public.envios_email
  for all to authenticated using (public.es_admin()) with check (public.es_admin());
