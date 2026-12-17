import { agregarMargen, baseNetaLinea, type ResumenMargen } from "./margen";

export type LineaDesglosable = {
  id: number | string;
  descripcion: string;
  artista?: string | null;
  alcance?: string | null;
  unidad: string;
  piezas?: number | string;
  cantidad: number | string;
  ancho_cm?: number | string | null;
  alto_cm?: number | string | null;
  precio_unitario: number | string;
  precio_fabricacion?: number | string | null;
  precio_instalacion?: number | string | null;
  recargo_acabados?: number | string | null;
  descuento_pct: number | string;
  iva_pct?: number | string;
  importe: number | string;
  coste_unitario?: number | string | null;
  coste_fabricacion?: number | string | null;
  coste_instalacion?: number | string | null;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** True si la línea es fabricacion_instalacion y tiene al menos un precio parcial para desglosar. */
export function esLineaDesglosable(l: Pick<LineaDesglosable, "alcance" | "precio_fabricacion" | "precio_instalacion">): boolean {
  return (
    l.alcance === "fabricacion_instalacion" &&
    (l.precio_fabricacion != null || l.precio_instalacion != null)
  );
}

/**
 * Expande las líneas `fabricacion_instalacion` en dos filas visibles (Fabricación e Instalación)
 * cuando `desglosar` es true. Garantiza que `importeFab + importeInst === importe` al céntimo.
 */
export function expandirLineasDesglose<T extends LineaDesglosable>(
  lineas: T[],
  desglosar: boolean,
): (T & { claveVisual: string; parteDesglose?: "fabricacion" | "instalacion" })[] {
  if (!desglosar) {
    return lineas.map((l) => ({ ...l, claveVisual: String(l.id) }));
  }

  const out: (T & { claveVisual: string; parteDesglose?: "fabricacion" | "instalacion" })[] = [];
  for (const l of lineas) {
    if (!esLineaDesglosable(l)) {
      out.push({ ...l, claveVisual: String(l.id) });
      continue;
    }

    const cantidad = Number(l.cantidad);
    const pFab = Number(l.precio_fabricacion ?? 0);
    const pInst = Number(l.precio_instalacion ?? 0);
    const recargo = Number(l.recargo_acabados ?? 0);
    const dto = Number(l.descuento_pct ?? 0);
    const importeTotal = Number(l.importe);

    const importeFab = r2(cantidad * (pFab + recargo) * (1 - dto / 100));
    const importeInst = r2(importeTotal - importeFab);

    out.push({
      ...l,
      claveVisual: `${l.id}-fab`,
      parteDesglose: "fabricacion",
      alcance: "fabricacion",
      precio_unitario: pFab,
      recargo_acabados: recargo,
      importe: importeFab,
      coste_unitario: l.coste_fabricacion ?? null,
    });
    out.push({
      ...l,
      claveVisual: `${l.id}-inst`,
      parteDesglose: "instalacion",
      alcance: "instalacion",
      precio_unitario: pInst,
      recargo_acabados: 0,
      importe: importeInst,
      coste_unitario: l.coste_instalacion ?? null,
    });
  }
  return out;
}

export type DesgloseMargenFabInst = {
  fabricacion: ResumenMargen;
  instalacion: ResumenMargen;
};

/**
 * Calcula el margen separado de Fabricación e Instalación para un documento con desglose activo.
 * - Líneas `fabricacion_instalacion` con desglose: cada mitad suma en su bloque.
 * - Líneas ya solo `fabricacion` o solo `instalacion`: suman en su bloque correspondiente.
 */
export function resumirMargenDesglosado(
  lineas: LineaDesglosable[],
  descuentoGlobalPct: number,
): DesgloseMargenFabInst {
  const expandidas = expandirLineasDesglose(lineas, true);
  const itemsFab: { base: number; coste: number | null }[] = [];
  const itemsInst: { base: number; coste: number | null }[] = [];

  for (const l of expandidas) {
    const base = baseNetaLinea(Number(l.importe), descuentoGlobalPct);
    const cantidad = Number(l.cantidad);
    const cUnit = l.coste_unitario == null ? null : Number(l.coste_unitario);
    const coste = cUnit == null ? null : r2(cantidad * cUnit);

    if (l.alcance === "fabricacion") {
      itemsFab.push({ base, coste });
    } else if (l.alcance === "instalacion") {
      itemsInst.push({ base, coste });
    }
  }

  return {
    fabricacion: agregarMargen(itemsFab),
    instalacion: agregarMargen(itemsInst),
  };
}
