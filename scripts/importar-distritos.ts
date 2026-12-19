/**
 * Descarga de OpenStreetMap los distritos y barrios con límites de las ciudades indicadas y,
 * con --subir, los guarda en Supabase (tablas distritos_osm y zonas_distritos_precargadas).
 * El mapa de campañas los sirve desde ahí sin depender de los servidores públicos de Overpass.
 *
 *   npm run importar-distritos                     → solo descarga y mide (no escribe nada)
 *   npm run importar-distritos -- --subir          → descarga y guarda en Supabase
 *   npm run importar-distritos -- --solo=Ronda,Nerja
 *
 * --subir necesita NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en el entorno.
 */
import { writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { boundsDeGeometria, distritosDeRespuestaOverpass, type DistritoOSM, type OverpassElement } from "../src/lib/mapa/zonas";

/** Municipios (nombre oficial en OSM, admin_level 8) dentro de Andalucía. */
export const CIUDADES_ANDALUCIA = [
  // Provincia de Málaga
  "Málaga", "Marbella", "Mijas", "Vélez-Málaga", "Fuengirola", "Torremolinos", "Benalmádena", "Estepona",
  "Rincón de la Victoria", "Alhaurín de la Torre", "Antequera", "Ronda", "Alhaurín el Grande", "Nerja",
  // Resto de Andalucía
  "Sevilla", "Córdoba", "Granada", "Almería", "Jerez de la Frontera", "Huelva", "Cádiz", "Algeciras", "Jaén",
  "Dos Hermanas", "Roquetas de Mar", "El Ejido", "San Fernando",
];

const SERVIDORES = [
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];
const UA = "Creativa/1.0 (CRM interno; importación de distritos)";

function consulta(ciudad: string): string {
  const nombre = ciudad.replace(/"/g, '\\"');
  return `[out:json][timeout:120];
area["name"="Andalucía"]["admin_level"="4"]->.region;
rel["name"="${nombre}"]["boundary"="administrative"]["admin_level"="8"](area.region)->.municipio;
.municipio map_to_area->.a;
(relation["boundary"="administrative"]["admin_level"~"^(9|10)$"](area.a);relation["place"~"^(suburb|quarter|district)$"](area.a););
out geom;`;
}

async function descargar(ciudad: string): Promise<DistritoOSM[]> {
  const errores: string[] = [];
  for (const url of SERVIDORES) {
    try {
      const resp = await fetch(url, {
        method: "POST",
        headers: { "User-Agent": UA, Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" },
        body: `data=${encodeURIComponent(consulta(ciudad))}`,
        signal: AbortSignal.timeout(130_000),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const datos = (await resp.json()) as { elements?: OverpassElement[]; remark?: string };
      if (datos.remark && /error|timed out|memory/i.test(datos.remark)) throw new Error(datos.remark);
      return distritosDeRespuestaOverpass(datos).map((d) => ({ ...d, detalle: d.detalle ?? ciudad }));
    } catch (e) {
      errores.push(`${new URL(url).host}: ${(e as Error).message}`);
    }
  }
  throw new Error(errores.join("; "));
}

async function main() {
  const args = process.argv.slice(2);
  const subir = args.includes("--subir");
  const solo = args.find((a) => a.startsWith("--solo="))?.slice(7).split(",").map((s) => s.trim());
  const ciudades = solo?.length ? solo : CIUDADES_ANDALUCIA;

  const admin = subir
    ? createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "", {
        auth: { persistSession: false },
      })
    : null;
  if (subir && (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY)) {
    throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.");
  }

  const salida = args.find((a) => a.startsWith("--json="))?.slice(7);
  const resumen: { ciudad: string; distritos: number; kb: number }[] = [];
  const todo: Record<string, DistritoOSM[]> = {};
  for (const ciudad of ciudades) {
    try {
      const distritos = await descargar(ciudad);
      todo[ciudad] = distritos;
      const kb = Buffer.byteLength(JSON.stringify(distritos)) / 1024;
      resumen.push({ ciudad, distritos: distritos.length, kb: Math.round(kb) });
      console.log(`${ciudad}: ${distritos.length} distritos/barrios, ${kb.toFixed(0)} KB`);

      if (admin && distritos.length > 0) {
        const filas = distritos.map((d) => {
          const b = boundsDeGeometria(d.geometria)!;
          return {
            id: d.id,
            ciudad,
            nombre: d.nombre,
            detalle: d.detalle ?? null,
            centro_lat: d.centro.latitud,
            centro_lng: d.centro.longitud,
            sur: b[0][0],
            oeste: b[0][1],
            norte: b[1][0],
            este: b[1][1],
            geometria: d.geometria,
            actualizado_en: new Date().toISOString(),
          };
        });
        const { error } = await admin.from("distritos_osm").upsert(filas);
        if (error) throw new Error(error.message);
        const zona = {
          ciudad,
          sur: Math.min(...filas.map((f) => f.sur)),
          oeste: Math.min(...filas.map((f) => f.oeste)),
          norte: Math.max(...filas.map((f) => f.norte)),
          este: Math.max(...filas.map((f) => f.este)),
          distritos: filas.length,
          actualizado_en: new Date().toISOString(),
        };
        const { error: e2 } = await admin.from("zonas_distritos_precargadas").upsert(zona);
        if (e2) throw new Error(e2.message);
      }
    } catch (e) {
      console.error(`${ciudad}: ERROR ${(e as Error).message}`);
      resumen.push({ ciudad, distritos: -1, kb: 0 });
    }
    if (salida) writeFileSync(salida, JSON.stringify({ resumen, distritos: todo }));
    await new Promise((r) => setTimeout(r, 3000)); // respeto a los servidores públicos
  }

  const total = resumen.reduce((s, r) => s + r.kb, 0);
  console.log(`\nTotal: ${resumen.reduce((s, r) => s + Math.max(0, r.distritos), 0)} distritos/barrios, ${(total / 1024).toFixed(2)} MB (JSON sin comprimir)`);
}

void main().catch((e) => {
  console.error(e);
  process.exit(1);
});
