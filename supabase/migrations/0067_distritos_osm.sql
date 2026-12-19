-- =====================================================================
-- 0067 · Distritos/barrios de OpenStreetMap para la capa del mapa (caché y precarga)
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

-- ---------------------------------------------------------------------
-- Distritos precargados de las ciudades principales (scripts/importar-distritos.ts).
-- Si la vista del mapa cae en una de estas ciudades, la ruta los sirve desde aquí sin
-- preguntar a OpenStreetMap. Mismo acceso: solo servidor.
-- ---------------------------------------------------------------------

create table if not exists distritos_osm (
  id             text primary key,             -- "R<id de la relación OSM>"
  ciudad         text not null,
  nombre         text not null,
  detalle        text,
  centro_lat     double precision not null,
  centro_lng     double precision not null,
  sur            double precision not null,    -- caja que contiene el polígono
  oeste          double precision not null,
  norte          double precision not null,
  este           double precision not null,
  geometria      jsonb not null,               -- GeoJSON Polygon/MultiPolygon simplificado
  actualizado_en timestamptz not null default now()
);

create index if not exists distritos_osm_caja_idx on distritos_osm (sur, norte, oeste, este);
create index if not exists distritos_osm_ciudad_idx on distritos_osm (ciudad);

create table if not exists zonas_distritos_precargadas (
  ciudad         text primary key,
  sur            double precision not null,
  oeste          double precision not null,
  norte          double precision not null,
  este           double precision not null,
  distritos      integer not null default 0,
  actualizado_en timestamptz not null default now()
);

alter table distritos_osm enable row level security;
alter table zonas_distritos_precargadas enable row level security;
revoke all on table distritos_osm from anon, authenticated;
revoke all on table zonas_distritos_precargadas from anon, authenticated;
