-- =====================================================================
-- 0067 · Caché de distritos/barrios de OpenStreetMap para la capa del mapa
-- ---------------------------------------------------------------------
-- La capa «Distritos» del mapa de campañas pedía los límites directamente al servidor
-- público de Overpass (overpass-api.de), que está saturado y falla casi siempre
-- (406/502/sin respuesta). Ahora los pide /api/mapa/distritos, que guarda aquí cada
-- zona (caja de la cuadrícula de 0,05°) para no volver a pedirla en 90 días.
--
-- Solo la usa el servidor con la service_role key: RLS activada y sin políticas, y
-- sin permisos para anon/authenticated. Si esta tabla no existe, la ruta funciona igual
-- (sin caché).
-- =====================================================================

create table if not exists cache_distritos_osm (
  clave          text primary key,              -- "sur,oeste,norte,este" con 2 decimales
  distritos      jsonb not null default '[]'::jsonb,
  actualizado_en timestamptz not null default now()
);

alter table cache_distritos_osm enable row level security;
revoke all on table cache_distritos_osm from anon, authenticated;

comment on table cache_distritos_osm is
  'Caché de límites de distritos/barrios de OpenStreetMap por zona del mapa (solo servidor).';
