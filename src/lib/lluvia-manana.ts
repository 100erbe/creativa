import {
  claveCoordenadas,
  hayRiesgoLluvia,
  obtenerPrevisionesPorZona,
  previsionParaFecha,
  type PrevisionDia,
  type PrevisionZona,
} from "@/lib/meteo";

/** Lo mínimo de una fila de agenda que hace falta para cruzarla con la previsión. */
export type FilaParaLluvia = {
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

export type PuntoLluviaManana = {
  asignacionId: number | null;
  puntoId: number;
  punto: string;
  campana: string | null;
  direccion: string | null;
  dia: PrevisionDia;
};

export type AvisoLluviaManana = {
  /** AAAA-MM-DD (Europe/Madrid) */
  fecha: string;
  puntos: PuntoLluviaManana[];
  maxProbLluvia: number;
  maxMmLluvia: number;
};

export function sumarDiasIso(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Instalaciones de la fecha dada que se hacen en la calle (las retiradas se excluyen, como en la alerta push). */
export function filasInstalacionDeFecha<T extends FilaParaLluvia>(filas: T[], fecha: string): T[] {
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

/**
 * Cruza las instalaciones de `fecha` con la previsión por zona y devuelve el aviso
 * (o null si ningún punto tiene riesgo de lluvia). Función pura: no hace llamadas de red.
 */
export function construirAvisoLluvia(
  filas: FilaParaLluvia[],
  fecha: string,
  previsiones: Map<string, PrevisionZona>,
): AvisoLluviaManana | null {
  const puntos: PuntoLluviaManana[] = [];
  const vistos = new Set<number>();
  for (const f of filasInstalacionDeFecha(filas, fecha)) {
    const puntoId = f.punto_id as number;
    if (vistos.has(puntoId)) continue;
    const dia = previsionParaFecha(previsiones.get(claveCoordenadas(Number(f.latitud), Number(f.longitud))), fecha);
    if (!dia || !hayRiesgoLluvia(dia)) continue;
    vistos.add(puntoId);
    puntos.push({
      asignacionId: f.asignacion_id,
      puntoId,
      punto: f.punto ?? "Punto",
      campana: f.campana,
      direccion: f.direccion,
      dia,
    });
  }
  if (puntos.length === 0) return null;
  puntos.sort((a, b) => b.dia.probLluvia - a.dia.probLluvia || b.dia.mmLluvia - a.dia.mmLluvia);
  return {
    fecha,
    puntos,
    maxProbLluvia: Math.max(...puntos.map((p) => p.dia.probLluvia)),
    maxMmLluvia: Math.max(...puntos.map((p) => p.dia.mmLluvia)),
  };
}

/** Aviso de lluvia para las instalaciones de mañana del empleado. Ante cualquier fallo devuelve null. */
export async function cargarAvisoLluviaManana(
  filas: FilaParaLluvia[],
  hoy: string,
): Promise<AvisoLluviaManana | null> {
  const manana = sumarDiasIso(hoy, 1);
  const candidatas = filasInstalacionDeFecha(filas, manana);
  if (candidatas.length === 0) return null;
  try {
    const previsiones = await obtenerPrevisionesPorZona(
      candidatas.map((f) => ({ latitud: Number(f.latitud), longitud: Number(f.longitud) })),
    );
    return construirAvisoLluvia(candidatas, manana, previsiones);
  } catch {
    return null;
  }
}
