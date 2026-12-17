-- =====================================================================
-- CREATIVA — Reclamación de impagadas vía WhatsApp + enlace seguro temporal
--   1. enlaces_reclamacion: enlace público con token aleatorio (30 días)
--      para que el cliente vea su estado de cuenta y descargue los PDF.
--   2. reclamaciones.canal ('email' | 'whatsapp') y enlace_id.
-- =====================================================================

create table if not exists public.enlaces_reclamacion (
  id              bigint generated always as identity primary key,
  cliente_id      integer not null references public.clientes(id) on delete cascade,
  token           text not null unique default encode(extensions.gen_random_bytes(16), 'hex'),
  documentos      integer[] not null default '{}',
  creado_por      uuid references public.usuarios(id) on delete set null default auth.uid(),
  creado_en       timestamptz not null default now(),
  expira_en       timestamptz not null default (now() + interval '30 days'),
  activo          boolean not null default true,
  vistas          integer not null default 0,
  ultima_vista_en timestamptz
);

create index if not exists enlaces_reclamacion_cliente_idx
  on public.enlaces_reclamacion (cliente_id, creado_en desc);

alter table public.enlaces_reclamacion enable row level security;

revoke all on public.enlaces_reclamacion from anon;
grant select, insert, update, delete on public.enlaces_reclamacion to authenticated;

drop policy if exists enlaces_reclamacion_admin_todo on public.enlaces_reclamacion;
create policy enlaces_reclamacion_admin_todo on public.enlaces_reclamacion
  for all to authenticated
  using (es_admin())
  with check (es_admin());

alter table public.reclamaciones
  add column if not exists canal text not null default 'email' check (canal in ('email', 'whatsapp')),
  add column if not exists enlace_id bigint references public.enlaces_reclamacion(id) on delete set null;

create index if not exists reclamaciones_enlace_idx
  on public.reclamaciones (enlace_id)
  where enlace_id is not null;
