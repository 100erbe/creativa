import { describe, expect, it } from "vitest";
import {
  claveCoordenadas,
  hayRiesgoCalor,
  hayRiesgoLluvia,
  hayRiesgoUv,
  hayRiesgoViento,
  interpretarCodigoWmo,
  previsionParaFecha,
  type PrevisionZona,
} from "@/lib/meteo";

describe("utilidades meteorológicas", () => {
  it("interpreta códigos WMO a iconos y descripciones", () => {
    expect(interpretarCodigoWmo(0)).toEqual({ icono: "sol", descripcion: "Despejado" });
    expect(interpretarCodigoWmo(2)).toEqual({ icono: "parcial", descripcion: "Poco nuboso" });
    expect(interpretarCodigoWmo(3)).toEqual({ icono: "nublado", descripcion: "Nublado" });
    expect(interpretarCodigoWmo(45)).toEqual({ icono: "niebla", descripcion: "Niebla" });
    expect(interpretarCodigoWmo(53)).toEqual({ icono: "llovizna", descripcion: "Llovizna" });
    expect(interpretarCodigoWmo(61)).toEqual({ icono: "lluvia", descripcion: "Lluvia" });
    expect(interpretarCodigoWmo(65)).toEqual({ icono: "lluvia", descripcion: "Lluvia intensa" });
    expect(interpretarCodigoWmo(73)).toEqual({ icono: "nieve", descripcion: "Nieve" });
    expect(interpretarCodigoWmo(95)).toEqual({ icono: "tormenta", descripcion: "Tormenta" });
  });

  it("detecta riesgo de lluvia y viento según los umbrales", () => {
    expect(hayRiesgoLluvia({ probLluvia: 10, mmLluvia: 0, codigoWmo: 0 })).toBe(false);
    expect(hayRiesgoLluvia({ probLluvia: 40, mmLluvia: 0, codigoWmo: 3 })).toBe(true);
    expect(hayRiesgoLluvia({ probLluvia: 20, mmLluvia: 1.2, codigoWmo: 3 })).toBe(true);
    expect(hayRiesgoLluvia({ probLluvia: 30, mmLluvia: 0.4, codigoWmo: 61 })).toBe(true);
    expect(hayRiesgoLluvia({ probLluvia: 20, mmLluvia: 0.2, codigoWmo: 61 })).toBe(false);

    expect(hayRiesgoViento({ vientoMax: 44 })).toBe(false);
    expect(hayRiesgoViento({ vientoMax: 45 })).toBe(true);
  });

  it("redondea coordenadas para deduplicar puntos cercanos y encuentra fechas concretas", () => {
    expect(claveCoordenadas(37.3886, -5.9823)).toBe("37.39,-5.98");

    const zona: PrevisionZona = {
      actual: null,
      dias: [
        {
          fecha: "2026-05-10",
          codigoWmo: 61,
          icono: "lluvia",
          descripcion: "Lluvia",
          tempMax: 21,
          tempMin: 13,
          probLluvia: 75,
          mmLluvia: 6.4,
          vientoMax: 28,
          uvMax: 3,
        },
      ],
    };

    expect(previsionParaFecha(zona, "2026-05-10")?.probLluvia).toBe(75);
    expect(previsionParaFecha(zona, "2026-05-25")).toBeNull();
    expect(previsionParaFecha(null, "2026-05-10")).toBeNull();
  });

  it("detecta calor y UV alto con los umbrales de trabajo al aire libre", () => {
    expect(hayRiesgoCalor({ tempMax: 31 })).toBe(false);
    expect(hayRiesgoCalor({ tempMax: 32 })).toBe(true);
    expect(hayRiesgoUv({ uvMax: 7.9 })).toBe(false);
    expect(hayRiesgoUv({ uvMax: 8 })).toBe(true);
  });
});
