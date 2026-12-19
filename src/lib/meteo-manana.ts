import {
  claveCoordenadas,
  hayRiesgoCalor,
  hayRiesgoLluvia,
  hayRiesgoUv,
  obtenerPrevisionesPorZona,
  previsionParaFecha,
  UMBRAL_CALOR_EXTREMO_C,
  UMBRAL_UV_EXTREMO,
  type PrevisionDia,
  type PrevisionZona,
} from "@/lib/meteo";

/** Lo mínimo de una fila de agenda que hace falta para cruzarla con la previsión. */
export type FilaParaMeteo = {
  asignacion_id: number | null;
  punto_id: number | null;
  punto: string | null;
  campana: string | null;
  direccion: string | null;
  rol_asignacion: string | null;
  fecha_programada: string | null;
  latitud: number | null;
  longitud: number | null;
};

export type PuntoMeteoManana = {
  asignacionId: number | null;
  puntoId: number;
  punto: string;
  campana: string | null;
  direccion: string | null;
  dia: PrevisionDia;
  lluvia: boolean;
  calor: boolean;
  uv: boolean;
};

export type AvisoMeteoManana = {
  /** AAAA-MM-DD (Europe/Madrid) */
  fecha: string;
  /** true si `fecha` es hoy (antes de las 19:00), false si es mañana. */
  esHoy: boolean;
  /** Puntos con al menos un aviso, el más afectado primero. */
  puntos: PuntoMeteoManana[];
  lluvia: { puntos: PuntoMeteoManana[]; maxProb: number; maxMm: number } | null;
  calor: { puntos: PuntoMeteoManana[]; maxTemp: number; extremo: boolean } | null;
  uv: { puntos: PuntoMeteoManana[]; maxUv: number; extremo: boolean } | null;
  /** Número de tipos de aviso activos (1 a 3). */
  totalAvisos: number;
};

/** Hora (Madrid) a partir de la cual el aviso pasa al día siguiente; coincide con la alerta push de lluvia. */
export const HORA_CAMBIO_AVISO = 19;

/**
 * Día al que se refiere el aviso: hasta las 19:00 (Madrid) el de hoy, desde las 19:00 el de mañana.
 * Así cada jornada tiene su aviso desde las 19:00 de la víspera hasta las 19:00 del propio día.
 */
export function fechaObjetivoAviso(ahora = new Date()): { fecha: string; esHoy: boolean } {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Madrid",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hour12: false,
    })
      .formatToParts(ahora)
      .map((p) => [p.type, p.value]),
  );
  const hoy = `${partes.year}-${partes.month}-${partes.day}`;
  const hora = Number(partes.hour) % 24;
  return hora < HORA_CAMBIO_AVISO ? { fecha: hoy, esHoy: true } : { fecha: sumarDiasIso(hoy, 1), esHoy: false };
}

export function sumarDiasIso(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Instalaciones de la fecha dada que se hacen en la calle (las retiradas se excluyen, como en la alerta push). */
export function filasInstalacionDeFecha<T extends FilaParaMeteo>(filas: T[], fecha: string): T[] {
  return filas.filter(
    (f) =>
      f.fecha_programada === fecha &&
      f.rol_asignacion !== "retirador" &&
      f.punto_id != null &&
      f.latitud != null &&
      f.longitud != null &&
      Number.isFinite(Number(f.latitud)) &&
      Number.isFinite(Number(f.longitud)),
  );
}

function peso(p: PuntoMeteoManana): number {
  return Number(p.lluvia) + Number(p.calor) + Number(p.uv);
}

/**
 * Cruza las instalaciones de `fecha` con la previsión por zona y devuelve los avisos de lluvia,
 * calor y UV (o null si no hay ninguno). Función pura: no hace llamadas de red.
 */
export function construirAvisoMeteo(
  filas: FilaParaMeteo[],
  fecha: string,
  previsiones: Map<string, PrevisionZona>,
  esHoy = false,
): AvisoMeteoManana | null {
  const puntos: PuntoMeteoManana[] = [];
  const vistos = new Set<number>();
  for (const f of filasInstalacionDeFecha(filas, fecha)) {
    const puntoId = f.punto_id as number;
    if (vistos.has(puntoId)) continue;
    const dia = previsionParaFecha(previsiones.get(claveCoordenadas(Number(f.latitud), Number(f.longitud))), fecha);
    if (!dia) continue;
    const lluvia = hayRiesgoLluvia(dia);
    const calor = hayRiesgoCalor(dia);
    const uv = hayRiesgoUv(dia);
    if (!lluvia && !calor && !uv) continue;
    vistos.add(puntoId);
    puntos.push({
      asignacionId: f.asignacion_id,
      puntoId,
      punto: f.punto ?? "Punto",
      campana: f.campana,
      direccion: f.direccion,
      dia,
      lluvia,
      calor,
      uv,
    });
  }
  if (puntos.length === 0) return null;
  puntos.sort((a, b) => peso(b) - peso(a) || b.dia.probLluvia - a.dia.probLluvia || b.dia.tempMax - a.dia.tempMax);

  const conLluvia = puntos.filter((p) => p.lluvia);
  const conCalor = puntos.filter((p) => p.calor);
  const conUv = puntos.filter((p) => p.uv);
  const maxTemp = Math.max(...conCalor.map((p) => p.dia.tempMax), -Infinity);
  const maxUv = Math.max(...conUv.map((p) => p.dia.uvMax), -Infinity);

  const lluvia =
    conLluvia.length > 0
      ? {
          puntos: [...conLluvia].sort((a, b) => b.dia.probLluvia - a.dia.probLluvia || b.dia.mmLluvia - a.dia.mmLluvia),
          maxProb: Math.max(...conLluvia.map((p) => p.dia.probLluvia)),
          maxMm: Math.max(...conLluvia.map((p) => p.dia.mmLluvia)),
        }
      : null;
  const calor =
    conCalor.length > 0
      ? {
          puntos: [...conCalor].sort((a, b) => b.dia.tempMax - a.dia.tempMax),
          maxTemp,
          extremo: maxTemp >= UMBRAL_CALOR_EXTREMO_C,
        }
      : null;
  const uv =
    conUv.length > 0
      ? { puntos: [...conUv].sort((a, b) => b.dia.uvMax - a.dia.uvMax), maxUv, extremo: maxUv >= UMBRAL_UV_EXTREMO }
      : null;

  return { fecha, esHoy, puntos, lluvia, calor, uv, totalAvisos: Number(!!lluvia) + Number(!!calor) + Number(!!uv) };
}

/**
 * Avisos meteorológicos para las instalaciones pendientes del empleado en el día objetivo
 * (hoy hasta las 19:00, mañana desde las 19:00). Sin instalaciones ese día, o ante cualquier fallo, null.
 */
export async function cargarAvisoMeteoManana(
  filas: FilaParaMeteo[],
  ahora = new Date(),
): Promise<AvisoMeteoManana | null> {
  const { fecha, esHoy } = fechaObjetivoAviso(ahora);
  const candidatas = filasInstalacionDeFecha(filas, fecha);
  if (candidatas.length === 0) return null;
  try {
    const previsiones = await obtenerPrevisionesPorZona(
      candidatas.map((f) => ({ latitud: Number(f.latitud), longitud: Number(f.longitud) })),
    );
    return construirAvisoMeteo(candidatas, fecha, previsiones, esHoy);
  } catch {
    return null;
  }
}
