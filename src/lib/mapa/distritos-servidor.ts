import "server-only";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";
import { cabecerasOSM } from "@/lib/mapa/osm";
import {
  claveBBox,
  consultaOverpassDistritos,
  distritosDeRespuestaOverpass,
  type BBox,
  type DistritoOSM,
  type OverpassElement,
} from "@/lib/mapa/zonas";

/**
 * Servidores públicos de Overpass (OpenStreetMap), en orden. El principal (overpass-api.de)
 * está saturado a menudo y responde 406/429/502/504 o no responde: se prueba el siguiente.
 * Lista oficial: https://wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances
 */
const SERVIDORES_OVERPASS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];

/** Los límites de distritos casi nunca cambian: una zona guardada vale 90 días. */
const VIGENCIA_CACHE_MS = 90 * 24 * 60 * 60 * 1000;
/** Tiempo por servidor; el total queda por debajo del maxDuration de la ruta. */
const TIEMPO_POR_SERVIDOR_MS = 12_000;
const TIEMPO_TOTAL_MS = 26_000;

async function consultarServidor(url: string, consulta: string, ms: number): Promise<DistritoOSM[]> {
  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), ms);
  try {
    const resp = await fetch(url, {
      method: "POST",
      headers: {
        ...cabecerasOSM(),
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      },
      body: `data=${encodeURIComponent(consulta)}`,
      signal: control.signal,
      cache: "no-store",
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const datos = (await resp.json()) as { elements?: OverpassElement[]; remark?: string };
    // Overpass responde 200 con `remark` cuando la consulta se corta por tiempo o memoria:
    // ese resultado está incompleto y no se debe guardar.
    if (datos.remark && /runtime error|timed out|out of memory/i.test(datos.remark)) {
      throw new Error(datos.remark);
    }
    return distritosDeRespuestaOverpass(datos);
  } finally {
    clearTimeout(temporizador);
  }
}

/** Pide los distritos a los servidores de Overpass, uno tras otro, hasta que uno responda bien. */
async function consultarOverpass(caja: BBox): Promise<DistritoOSM[]> {
  const inicio = Date.now();
  const errores: string[] = [];
  for (const url of SERVIDORES_OVERPASS) {
    const restante = TIEMPO_TOTAL_MS - (Date.now() - inicio);
    if (restante < 3000) break;
    const consulta = consultaOverpassDistritos(caja, Math.floor(Math.min(TIEMPO_POR_SERVIDOR_MS, restante) / 1000));
    try {
      return await consultarServidor(url, consulta, Math.min(TIEMPO_POR_SERVIDOR_MS, restante));
    } catch (e) {
      const motivo = (e as Error).name === "AbortError" ? "sin respuesta" : (e as Error).message;
      errores.push(`${new URL(url).host}: ${motivo}`);
    }
  }
  throw new Error(`Overpass no disponible (${errores.join("; ")})`);
}

type FilaCache = { distritos: DistritoOSM[]; actualizado_en: string };

/** La tabla de caché es opcional: si no existe o falla, se sigue sin ella. */
async function leerCache(clave: string): Promise<FilaCache | null> {
  const admin = crearClienteAdmin();
  if (!admin) return null;
  const { data, error } = await admin
    .from("cache_distritos_osm")
    .select("distritos, actualizado_en")
    .eq("clave", clave)
    .maybeSingle();
  if (error || !data) return null;
  return { distritos: data.distritos as unknown as DistritoOSM[], actualizado_en: data.actualizado_en };
}

async function guardarCache(clave: string, distritos: DistritoOSM[]): Promise<void> {
  const admin = crearClienteAdmin();
  if (!admin) return;
  await admin
    .from("cache_distritos_osm")
    .upsert({ clave, distritos: distritos as unknown as Json, actualizado_en: new Date().toISOString() });
}

/**
 * Distritos de una caja ya ajustada a la cuadrícula: primero la caché, luego Overpass.
 * Si Overpass falla y hay una copia caducada, se devuelve esa antes que un error.
 */
export async function distritosDeCaja(caja: BBox): Promise<{ distritos: DistritoOSM[]; origen: "cache" | "osm" | "cache-caducada" }> {
  const clave = claveBBox(caja);
  const enCache = await leerCache(clave);
  if (enCache && Date.now() - new Date(enCache.actualizado_en).getTime() < VIGENCIA_CACHE_MS) {
    return { distritos: enCache.distritos, origen: "cache" };
  }
  try {
    const distritos = await consultarOverpass(caja);
    await guardarCache(clave, distritos).catch(() => undefined);
    return { distritos, origen: "osm" };
  } catch (e) {
    if (enCache) return { distritos: enCache.distritos, origen: "cache-caducada" };
    throw e;
  }
}
