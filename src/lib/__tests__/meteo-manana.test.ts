import { describe, expect, it } from "vitest";
import { construirAvisoMeteo, fechaObjetivoAviso, filasInstalacionDeFecha, sumarDiasIso, type FilaParaMeteo } from "@/lib/meteo-manana";
import { claveCoordenadas, type PrevisionDia, type PrevisionZona } from "@/lib/meteo";

const MANANA = "2026-12-19";

function dia(parcial: Partial<PrevisionDia>): PrevisionDia {
  return {
    fecha: MANANA,
    codigoWmo: 0,
    icono: "sol",
    descripcion: "Despejado",
    tempMax: 15,
    tempMin: 8,
    probLluvia: 0,
    mmLluvia: 0,
    vientoMax: 10,
    uvMax: 2,
    ...parcial,
  };
}

function fila(parcial: Partial<FilaParaMeteo>): FilaParaMeteo {
  return {
    asignacion_id: 1,
    punto_id: 1,
    punto: "Mupi 1",
    campana: "Campaña",
    direccion: null,
    rol_asignacion: "instalador",
    fecha_programada: MANANA,
    latitud: 40.41,
    longitud: -3.7,
    ...parcial,
  };
}

const MADRID = { latitud: 40.41, longitud: -3.7 };
const BCN = { latitud: 41.39, longitud: 2.17 };
const SEVILLA = { latitud: 37.39, longitud: -5.98 };

const zona = (d: Partial<PrevisionDia>): PrevisionZona => ({ actual: null, dias: [dia(d)] });

const previsiones = new Map<string, PrevisionZona>([
  [claveCoordenadas(MADRID.latitud, MADRID.longitud), zona({ codigoWmo: 61, icono: "lluvia", probLluvia: 80, mmLluvia: 4.2 })],
  [claveCoordenadas(BCN.latitud, BCN.longitud), zona({ probLluvia: 10 })],
  [claveCoordenadas(SEVILLA.latitud, SEVILLA.longitud), zona({ tempMax: 37, uvMax: 9.4 })],
]);

describe("avisos meteorológicos para mañana", () => {
  it("suma días en formato ISO", () => {
    expect(sumarDiasIso("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("hasta las 19:00 (Madrid) avisa de hoy y desde las 19:00 de mañana, también en horario de verano", () => {
    // Invierno: Madrid = UTC+1
    expect(fechaObjetivoAviso(new Date("2026-12-19T17:59:00Z"))).toEqual({ fecha: "2026-12-19", esHoy: true });
    expect(fechaObjetivoAviso(new Date("2026-12-19T18:00:00Z"))).toEqual({ fecha: "2026-12-20", esHoy: false });
    // Pasada la medianoche en Madrid, vuelve a ser «hoy» el nuevo día
    expect(fechaObjetivoAviso(new Date("2026-12-19T23:30:00Z"))).toEqual({ fecha: "2026-12-20", esHoy: true });
    // Verano: Madrid = UTC+2
    expect(fechaObjetivoAviso(new Date("2026-07-10T16:59:00Z"))).toEqual({ fecha: "2026-07-10", esHoy: true });
    expect(fechaObjetivoAviso(new Date("2026-07-10T17:00:00Z"))).toEqual({ fecha: "2026-07-11", esHoy: false });
  });

  it("solo considera instalaciones de esa fecha con coordenadas y sin retiradas", () => {
    const filas = [
      fila({ punto_id: 1 }),
      fila({ punto_id: 2, rol_asignacion: "retirador" }),
      fila({ punto_id: 3, fecha_programada: "2026-12-20" }),
      fila({ punto_id: 4, latitud: null }),
    ];
    expect(filasInstalacionDeFecha(filas, MANANA).map((f) => f.punto_id)).toEqual([1]);
  });

  it("agrupa lluvia, calor y UV por tipo y omite puntos sin aviso", () => {
    const filas = [
      fila({ punto_id: 1, ...MADRID }),
      fila({ punto_id: 2, ...BCN }),
      fila({ punto_id: 3, ...SEVILLA }),
      fila({ punto_id: 1, asignacion_id: 9, ...MADRID }),
    ];
    const aviso = construirAvisoMeteo(filas, MANANA, previsiones);
    expect(aviso?.puntos.map((p) => p.puntoId)).toEqual([3, 1]);
    expect(aviso?.totalAvisos).toBe(3);
    expect(aviso?.esHoy).toBe(false);
    expect(aviso?.lluvia).toMatchObject({ maxProb: 80, maxMm: 4.2 });
    expect(aviso?.calor).toMatchObject({ maxTemp: 37, extremo: true });
    expect(aviso?.uv).toMatchObject({ maxUv: 9.4, extremo: false });
    expect(aviso?.lluvia?.puntos.map((p) => p.puntoId)).toEqual([1]);
  });

  it("devuelve null si ningún punto tiene aviso", () => {
    expect(construirAvisoMeteo([fila(BCN)], MANANA, previsiones)).toBeNull();
  });
});
