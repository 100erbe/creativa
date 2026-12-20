import { describe, expect, it } from "vitest";
import { alcancesDeProducto, calcularCambioAlcance, type LineaAlcance, type TarifaPartes } from "@/lib/cambio-alcance";

const COMBO: LineaAlcance = {
  alcance: "fabricacion_instalacion",
  precio_unitario: 30,
  precio_fabricacion: 20,
  precio_instalacion: 10,
  coste_unitario: 12,
  coste_fabricacion: 8,
  coste_instalacion: 4,
};

const TARIFA: TarifaPartes = { precioFabricacion: 22, precioInstalacion: 11, costeFabricacion: 9, costeInstalacion: 5 };
const SIN_TARIFA: TarifaPartes = { precioFabricacion: null, precioInstalacion: null, costeFabricacion: null, costeInstalacion: null };

describe("cambio de alcance de una línea", () => {
  it("de Fabr. & Instal. a una parte se queda solo con esa parte", () => {
    expect(calcularCambioAlcance(COMBO, "fabricacion", TARIFA)).toEqual({
      alcance: "fabricacion",
      precio_unitario: 20,
      precio_fabricacion: 20,
      precio_instalacion: null,
      coste_unitario: 8,
      coste_fabricacion: 8,
      coste_instalacion: null,
    });
    expect(calcularCambioAlcance(COMBO, "instalacion", TARIFA)).toMatchObject({
      precio_unitario: 10,
      precio_instalacion: 10,
      precio_fabricacion: null,
      coste_unitario: 4,
    });
  });

  it("de una parte a Fabr. & Instal. añade la otra parte de la tarifa", () => {
    const soloFab: LineaAlcance = { ...COMBO, alcance: "fabricacion", precio_unitario: 25, precio_instalacion: null, coste_unitario: 7 };
    expect(calcularCambioAlcance(soloFab, "fabricacion_instalacion", TARIFA)).toEqual({
      alcance: "fabricacion_instalacion",
      precio_unitario: 36,
      precio_fabricacion: 25,
      precio_instalacion: 11,
      coste_unitario: 12,
      coste_fabricacion: 7,
      coste_instalacion: 5,
    });
  });

  it("sin tarifa (línea libre) la parte nueva vale 0", () => {
    const libre: LineaAlcance = {
      alcance: "instalacion",
      precio_unitario: 40,
      precio_fabricacion: null,
      precio_instalacion: null,
      coste_unitario: null,
      coste_fabricacion: null,
      coste_instalacion: null,
    };
    expect(calcularCambioAlcance(libre, "fabricacion_instalacion", SIN_TARIFA)).toMatchObject({
      precio_unitario: 40,
      precio_fabricacion: 0,
      precio_instalacion: 40,
      coste_unitario: null,
    });
  });

  it("de Fabricación a Instalación usa la tarifa, o el precio escrito si no la hay", () => {
    const soloFab: LineaAlcance = { ...COMBO, alcance: "fabricacion", precio_unitario: 25, precio_instalacion: null, coste_unitario: 7 };
    expect(calcularCambioAlcance(soloFab, "instalacion", TARIFA)).toMatchObject({ precio_unitario: 11, coste_unitario: 5 });
    expect(calcularCambioAlcance(soloFab, "instalacion", SIN_TARIFA)).toMatchObject({ precio_unitario: 25, coste_unitario: 7 });
  });

  it("una Fabr. & Instal. sin desglose guardado pasa todo el precio a fabricación", () => {
    const sinDesglose: LineaAlcance = { ...COMBO, precio_fabricacion: null, precio_instalacion: null, coste_fabricacion: null, coste_instalacion: null };
    expect(calcularCambioAlcance(sinDesglose, "fabricacion", TARIFA)).toMatchObject({ precio_unitario: 30, coste_unitario: 12 });
  });

  it("los tipos que admite un artículo", () => {
    expect(alcancesDeProducto(true, true)).toEqual(["fabricacion_instalacion", "fabricacion", "instalacion"]);
    expect(alcancesDeProducto(false, true)).toEqual(["instalacion"]);
  });
});
