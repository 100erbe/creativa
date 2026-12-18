import { describe, expect, it } from "vitest";
import {
  MODOS_RECTIFICACION,
  MOTIVOS_RECTIFICACION,
  avisoBorradorRectificativa,
  esModoRectificacion,
} from "@/lib/documentos";

describe("modo de la rectificativa según el motivo", () => {
  const modo = (clave: string) => MOTIVOS_RECTIFICACION.find((m) => m.clave === clave)?.modo;

  it("anulación y devolución abonan la factura entera", () => {
    expect(modo("anulacion")).toBe("total");
    expect(modo("devolucion")).toBe("total");
  });

  it("descuento, error de importe y otro motivo van por diferencias", () => {
    expect(modo("descuento")).toBe("diferencias");
    expect(modo("error_importe")).toBe("diferencias");
    expect(modo("otro")).toBe("diferencias");
  });

  it("un error de datos va sin importe", () => {
    expect(modo("error_datos")).toBe("datos");
  });

  it("cada motivo tiene un modo conocido", () => {
    for (const m of MOTIVOS_RECTIFICACION) expect(esModoRectificacion(m.modo)).toBe(true);
    expect(MODOS_RECTIFICACION.map((m) => m.clave)).toEqual(["total", "diferencias", "datos"]);
    expect(esModoRectificacion(null)).toBe(false);
    expect(esModoRectificacion("sustitucion")).toBe(false);
  });
});

describe("aviso del borrador de una rectificativa", () => {
  it("abono total: avisa si no abona lo que queda", () => {
    expect(avisoBorradorRectificativa("total", -121, 121)).toBeNull();
    expect(avisoBorradorRectificativa("total", -100, 121)).toBe("no_es_total");
  });

  it("sin modo (rectificativas antiguas) se trata como abono total", () => {
    expect(avisoBorradorRectificativa(null, -121, 121)).toBeNull();
    expect(avisoBorradorRectificativa(null, -50, 121)).toBe("no_es_total");
  });

  it("por diferencias: avisa solo si todavía abona la factura entera", () => {
    expect(avisoBorradorRectificativa("diferencias", -121, 121)).toBe("sigue_siendo_total");
    expect(avisoBorradorRectificativa("diferencias", -12.1, 121)).toBeNull();
    expect(avisoBorradorRectificativa("diferencias", 24.2, 121)).toBeNull();
  });

  it("solo datos: avisa si las líneas tienen importe", () => {
    expect(avisoBorradorRectificativa("datos", 0, 121)).toBeNull();
    expect(avisoBorradorRectificativa("datos", -10, 121)).toBe("tiene_importe");
  });
});
