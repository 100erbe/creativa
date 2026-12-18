// Previsión meteorológica para los puntos de instalación usando Open-Meteo (gratuito, sin API key).
// Se redondean las coordenadas a 2 decimales (~1 km) para compartir llamadas entre puntos cercanos.

export type TipoIconoMeteo =
  | "sol"
  | "parcial"
  | "nublado"
  | "niebla"
  | "llovizna"
  | "lluvia"
  | "tormenta"
  | "nieve"
  /** Solo para avisos de calor (no lo devuelve `interpretarCodigoWmo`). */
  | "calor";

export type PrevisionDia = {
  /** AAAA-MM-DD en Europe/Madrid */
  fecha: string;
  codigoWmo: number;
  icono: TipoIconoMeteo;
  descripcion: string;
  tempMax: number;
  tempMin: number;
  probLluvia: number;
  mmLluvia: number;
  vientoMax: number;
  /** Índice UV máximo del día (0 si Open-Meteo no lo da). */
  uvMax: number;
};

export type PrevisionZona = {
  actual: {
    temperatura: number;
    codigoWmo: number;
    icono: TipoIconoMeteo;
    descripcion: string;
    viento: number;
  } | null;
  dias: PrevisionDia[];
};

/** Umbral práctico para avisar de lluvia en trabajos de calle (carteles, vinilos, lonas). */
export const UMBRAL_LLUVIA_PROB = 40;
export const UMBRAL_LLUVIA_MM = 1;
/** Umbral de viento fuerte relevante para lonas y vallas (km/h). */
export const UMBRAL_VIENTO_KMH = 45;
/** Calor relevante para trabajo al aire libre (máxima del día, °C) y nivel «extremo». */
export const UMBRAL_CALOR_C = 32;
export const UMBRAL_CALOR_EXTREMO_C = 36;
/** Índice UV «muy alto» (OMS) y «extremo». */
export const UMBRAL_UV = 8;
export const UMBRAL_UV_EXTREMO = 11;

const CODIGOS_LLUVIA = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]);

export function interpretarCodigoWmo(codigo: number): { icono: TipoIconoMeteo; descripcion: string } {
  if (codigo === 0) return { icono: "sol", descripcion: "Despejado" };
  if (codigo === 1 || codigo === 2) return { icono: "parcial", descripcion: "Poco nuboso" };
  if (codigo === 3) return { icono: "nublado", descripcion: "Nublado" };
  if (codigo === 45 || codigo === 48) return { icono: "niebla", descripcion: "Niebla" };
  if ([51, 53, 55, 56, 57].includes(codigo)) return { icono: "llovizna", descripcion: "Llovizna" };
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(codigo)) {
    return { icono: "lluvia", descripcion: codigo >= 65 || codigo >= 81 ? "Lluvia intensa" : "Lluvia" };
  }
  if ([71, 73, 75, 77, 85, 86].includes(codigo)) return { icono: "nieve", descripcion: "Nieve" };
  if ([95, 96, 99].includes(codigo)) return { icono: "tormenta", descripcion: "Tormenta" };
  return { icono: "parcial", descripcion: "Variable" };
}

export function hayRiesgoLluvia(d: Pick<PrevisionDia, "probLluvia" | "mmLluvia" | "codigoWmo">): boolean {
  return (
    d.probLluvia >= UMBRAL_LLUVIA_PROB ||
    d.mmLluvia >= UMBRAL_LLUVIA_MM ||
    (CODIGOS_LLUVIA.has(d.codigoWmo) && d.probLluvia >= 30)
  );
}

export function hayRiesgoViento(d: Pick<PrevisionDia, "vientoMax">): boolean {
  return d.vientoMax >= UMBRAL_VIENTO_KMH;
}

export function hayRiesgoCalor(d: Pick<PrevisionDia, "tempMax">): boolean {
  return d.tempMax >= UMBRAL_CALOR_C;
}

export function hayRiesgoUv(d: Pick<PrevisionDia, "uvMax">): boolean {
  return d.uvMax >= UMBRAL_UV;
}

/** Clave de caché redondeada a ~1 km para agrupar puntos en la misma zona. */
export function claveCoordenadas(lat: number, lon: number): string {
  return `${lat.toFixed(2)},${lon.toFixed(2)}`;
}

type RespuestaOpenMeteo = {
  current?: {
    temperature_2m?: number;
    weather_code?: number;
    wind_speed_10m?: number;
  };
  daily?: {
    time?: string[];
    weather_code?: number[];
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    precipitation_probability_max?: (number | null)[];
    precipitation_sum?: (number | null)[];
    wind_speed_10m_max?: (number | null)[];
    uv_index_max?: (number | null)[];
  };
};

/** Consulta Open-Meteo para unas coordenadas concretas. Devuelve null ante cualquier fallo de red/timeout. */
export async function obtenerPrevisionZona(lat: number, lon: number): Promise<PrevisionZona | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const latR = Number(lat.toFixed(2));
  const lonR = Number(lon.toFixed(2));
  const url =
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${latR}&longitude=${lonR}` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,uv_index_max` +
    `&current=temperature_2m,weather_code,wind_speed_10m` +
    `&timezone=Europe%2FMadrid&forecast_days=16`;

  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(4500),
      next: { revalidate: 1800 },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as RespuestaOpenMeteo;

    const times = json.daily?.time ?? [];
    const dias: PrevisionDia[] = times.map((fecha, i) => {
      const codigoWmo = Number(json.daily?.weather_code?.[i] ?? 0);
      const { icono, descripcion } = interpretarCodigoWmo(codigoWmo);
      return {
        fecha,
        codigoWmo,
        icono,
        descripcion,
        tempMax: Math.round(Number(json.daily?.temperature_2m_max?.[i] ?? 0)),
        tempMin: Math.round(Number(json.daily?.temperature_2m_min?.[i] ?? 0)),
        probLluvia: Math.round(Number(json.daily?.precipitation_probability_max?.[i] ?? 0)),
        mmLluvia: Math.round(Number(json.daily?.precipitation_sum?.[i] ?? 0) * 10) / 10,
        vientoMax: Math.round(Number(json.daily?.wind_speed_10m_max?.[i] ?? 0)),
        uvMax: Math.round(Number(json.daily?.uv_index_max?.[i] ?? 0) * 10) / 10,
      };
    });

    const cur = json.current;
    const actual =
      cur && typeof cur.temperature_2m === "number"
        ? {
            temperatura: Math.round(cur.temperature_2m),
            codigoWmo: Number(cur.weather_code ?? 0),
            ...interpretarCodigoWmo(Number(cur.weather_code ?? 0)),
            viento: Math.round(Number(cur.wind_speed_10m ?? 0)),
          }
        : null;

    return { actual, dias };
  } catch {
    return null;
  }
}

/** Obtiene previsiones deduplicadas por zona (~1 km) para una lista de puntos. */
export async function obtenerPrevisionesPorZona(
  puntos: { latitud: number; longitud: number }[],
): Promise<Map<string, PrevisionZona>> {
  const unicas = new Map<string, { lat: number; lon: number }>();
  for (const p of puntos) {
    if (!Number.isFinite(p.latitud) || !Number.isFinite(p.longitud)) continue;
    const k = claveCoordenadas(p.latitud, p.longitud);
    if (!unicas.has(k)) unicas.set(k, { lat: p.latitud, lon: p.longitud });
  }

  const resultado = new Map<string, PrevisionZona>();
  const entradas = [...unicas.entries()].slice(0, 12);
  const respuestas = await Promise.all(
    entradas.map(async ([k, { lat, lon }]) => [k, await obtenerPrevisionZona(lat, lon)] as const),
  );
  for (const [k, prev] of respuestas) {
    if (prev) resultado.set(k, prev);
  }
  return resultado;
}

/** Busca el día concreto en una previsión (o null si la fecha está fuera del horizonte de 16 días). */
export function previsionParaFecha(zona: PrevisionZona | null | undefined, fecha: string | null | undefined): PrevisionDia | null {
  if (!zona || !fecha) return null;
  return zona.dias.find((d) => d.fecha === fecha) ?? null;
}
