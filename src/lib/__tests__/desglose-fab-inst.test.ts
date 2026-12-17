import { describe, expect, it } from "vitest";
import {
  esLineaDesglosable,
  expandirLineasDesglose,
  resumirMargenDesglosado,
  type LineaDesglosable,
} from "@/lib/desglose-fab-inst";

const LINEA_COMBO: LineaDesglosable = {
  id: 10,
  descripcion: "Lona gran formato",
  alcance: "fabricacion_instalacion",
  unidad: "m2",
  cantidad: 3,
  precio_unitario: 33.33,
  precio_fabricacion: 22.22,
  precio_instalacion: 11.11,
  recargo_acabados: 1.5,
  descuento_pct: 10,
  importe: 94.04,
  coste_unitario: 15,
  coste_fabricacion: 10,
  coste_instalacion: 5,
};

const LINEA_SOLO_FAB: LineaDesglosable = {
  id: 11,
  descripcion: "Vinilo sin montaje",
  alcance: "fabricacion",
  unidad: "m2",
  cantidad: 2,
  precio_unitario: 25,
  descuento_pct: 0,
  importe: 50,
  coste_unitario: 10,
};

describe("desglose fabricación e instalación", () => {
  it("detecta correctamente las líneas desglosables", () => {
    expect(esLineaDesglosable(LINEA_COMBO)).toBe(true);
    expect(esLineaDesglosable(LINEA_SOLO_FAB)).toBe(false);
    expect(
      esLineaDesglosable({
        alcance: "fabricacion_instalacion",
        precio_fabricacion: null,
        precio_instalacion: null,
      }),
    ).toBe(false);
  });

  it("no modifica las líneas cuando desglosar es false", () => {
    const res = expandirLineasDesglose([LINEA_COMBO, LINEA_SOLO_FAB], false);
    expect(res).toHaveLength(2);
    expect(res[0]?.claveVisual).toBe("10");
    expect(res[0]?.parteDesglose).toBeUndefined();
    expect(res[1]?.claveVisual).toBe("11");
  });

  it("desdobla fabricacion_instalacion en 2 filas conservando el importe exacto al céntimo", () => {
    const res = expandirLineasDesglose([LINEA_COMBO, LINEA_SOLO_FAB], true);
    expect(res).toHaveLength(3);

    const [fab, inst, soloFab] = res;
    expect(fab?.claveVisual).toBe("10-fab");
    expect(fab?.alcance).toBe("fabricacion");
    expect(fab?.parteDesglose).toBe("fabricacion");
    expect(fab?.precio_unitario).toBe(22.22);
    expect(fab?.recargo_acabados).toBe(1.5);
    expect(fab?.coste_unitario).toBe(10);

    expect(inst?.claveVisual).toBe("10-inst");
    expect(inst?.alcance).toBe("instalacion");
    expect(inst?.parteDesglose).toBe("instalacion");
    expect(inst?.precio_unitario).toBe(11.11);
    expect(inst?.recargo_acabados).toBe(0);
    expect(inst?.coste_unitario).toBe(5);

    const suma = Math.round((Number(fab!.importe) + Number(inst!.importe)) * 100) / 100;
    expect(suma).toBe(LINEA_COMBO.importe);

    expect(soloFab?.claveVisual).toBe("11");
    expect(soloFab?.parteDesglose).toBeUndefined();
  });

  it("calcula el margen desglosado sumando cada bloque por separado", () => {
    const margen = resumirMargenDesglosado([LINEA_COMBO, LINEA_SOLO_FAB], 0);
    // Fab: 64.04 (combo) + 50 (soloFab) = 114.04; costes: 3*10 + 2*10 = 50 -> beneficio 64.04
    expect(margen.fabricacion.baseConCoste).toBe(114.04);
    expect(margen.fabricacion.coste).toBe(50);
    expect(margen.fabricacion.beneficio).toBe(64.04);

    // Inst: 30 (combo); coste: 3*5 = 15 -> beneficio 15 (50%)
    expect(margen.instalacion.baseConCoste).toBe(30);
    expect(margen.instalacion.coste).toBe(15);
    expect(margen.instalacion.beneficio).toBe(15);
    expect(margen.instalacion.pct).toBe(50);
  });
});
