import { describe, expect, it } from "vitest";
import { construirAvisoLluvia, filasInstalacionDeFecha, sumarDiasIso, type FilaParaLluvia } from "@/lib/lluvia-manana";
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
    ...parcial,
  };
}

function fila(parcial: Partial<FilaParaLluvia>): FilaParaLluvia {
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

const lluviosa: PrevisionZona = { actual: null, dias: [dia({ codigoWmo: 61, icono: "lluvia", probLluvia: 80, mmLluvia: 4.2 })] };
const seca: PrevisionZona = { actual: null, dias: [dia({ probLluvia: 10 })] };

describe("aviso de lluvia para mañana", () => {
  it("suma días en formato ISO", () => {
    expect(sumarDiasIso("2026-12-31", 1)).toBe("2027-01-01");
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

  it("devuelve los puntos con lluvia ordenados por probabilidad y null si no llueve", () => {
    const previsiones = new Map<string, PrevisionZona>([
      [claveCoordenadas(40.41, -3.7), lluviosa],
      [claveCoordenadas(41.39, 2.17), seca],
    ]);
    const filas = [fila({ punto_id: 1 }), fila({ punto_id: 2, latitud: 41.39, longitud: 2.17 }), fila({ punto_id: 1, asignacion_id: 9 })];
    const aviso = construirAvisoLluvia(filas, MANANA, previsiones);
    expect(aviso?.puntos.map((p) => p.puntoId)).toEqual([1]);
    expect(aviso?.maxProbLluvia).toBe(80);
    expect(aviso?.maxMmLluvia).toBe(4.2);

    expect(construirAvisoLluvia([fila({ latitud: 41.39, longitud: 2.17 })], MANANA, previsiones)).toBeNull();
  });
});
