-- =====================================================================
-- CREATIVA — Incongruencias conocidas en documentos ya emitidos (18/12/2026)
-- =====================================================================
-- Los tres primeros trimestres de 2026 ya están declarados y pagados: las
-- facturas emitidas con errores de la importación NO se corrigen. En lugar del
-- aviso «Hay datos pendientes de revisar» en cada apertura, cada documento lleva
-- una marca fija «Incongruencia conocida» con la explicación del error.
--
-- · Solo se añaden dos columnas internas. No se toca ningún importe, fecha,
--   número ni dato fiscal (proteger_documento sigue bloqueándolos).
-- · Los documentos emitidos marcados «Por revisar» pasan a «Incongruencia
--   conocida»; la nota es el motivo de la importación (motivo_revision, que se
--   conserva tal cual). Deshacer: revisar = incongruencia_conocida.
-- =====================================================================

alter table public.documentos
  add column if not exists incongruencia_conocida boolean not null default false,
  add column if not exists incongruencia_nota text;

comment on column public.documentos.incongruencia_conocida is
  'Documento emitido con un error conocido que no se corrige (ya declarado). Solo interno: no sale en el PDF.';
comment on column public.documentos.incongruencia_nota is
  'Explicación del error conocido, para el gestor.';

update public.documentos
   set incongruencia_conocida = true,
       incongruencia_nota = coalesce(nullif(trim(motivo_revision), ''), 'Marcado en la importación sin motivo.'),
       revisar = false
 where revisar
   and estado <> 'borrador';

create index if not exists documentos_incongruencia_idx
  on public.documentos (fecha)
  where incongruencia_conocida;
