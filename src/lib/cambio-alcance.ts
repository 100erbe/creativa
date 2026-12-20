export type AlcanceLinea = "fabricacion" | "instalacion" | "fabricacion_instalacion";

export const ALCANCES_LINEA: AlcanceLinea[] = ["fabricacion_instalacion", "fabricacion", "instalacion"];

/** Tipos que admite un artículo según permita fabricación, instalación o ambas. */
export function alcancesDeProducto(fabricacion: boolean, instalacion: boolean): AlcanceLinea[] {
  if (fabricacion && instalacion) return ALCANCES_LINEA;
  if (fabricacion) return ["fabricacion"];
  if (instalacion) return ["instalacion"];
  return ["fabricacion_instalacion"];
}

export type LineaAlcance = {
  alcance: AlcanceLinea;
  precio_unitario: number;
  precio_fabricacion: number | null;
  precio_instalacion: number | null;
  coste_unitario: number | null;
  coste_fabricacion: number | null;
  coste_instalacion: number | null;
};

/** Precio y coste de catálogo de cada parte (null = no hay tarifa, p. ej. una línea libre). */
export type TarifaPartes = {
  precioFabricacion: number | null;
  precioInstalacion: number | null;
  costeFabricacion: number | null;
  costeInstalacion: number | null;
};

export type CambioAlcance = Pick<
  LineaAlcance,
  | "alcance"
  | "precio_unitario"
  | "precio_fabricacion"
  | "precio_instalacion"
  | "coste_unitario"
  | "coste_fabricacion"
  | "coste_instalacion"
>;

const r4 = (n: number) => Math.round(n * 10000) / 10000;

/**
 * Precio y coste actuales de cada parte de la línea. En una línea de una sola parte
 * el precio unitario es el de esa parte; en una «Fabr. & Instal.» sin desglose guardado
 * todo el precio cuenta como fabricación.
 */
function partesActuales(l: LineaAlcance) {
  if (l.alcance === "fabricacion") {
    return { pFab: l.precio_unitario, pInst: null, cFab: l.coste_unitario, cInst: null };
  }
  if (l.alcance === "instalacion") {
    return { pFab: null, pInst: l.precio_unitario, cFab: null, cInst: l.coste_unitario };
  }
  const sinDesglose = l.precio_fabricacion == null && l.precio_instalacion == null;
  const costeSinDesglose = l.coste_fabricacion == null && l.coste_instalacion == null;
  return {
    pFab: sinDesglose ? l.precio_unitario : l.precio_fabricacion,
    pInst: sinDesglose ? null : l.precio_instalacion,
    cFab: costeSinDesglose ? l.coste_unitario : l.coste_fabricacion,
    cInst: costeSinDesglose ? null : l.coste_instalacion,
  };
}

/**
 * Nuevos precios y costes de una línea al cambiar su alcance:
 * - «Fabr. & Instal.» → una parte: se queda solo el precio (y coste) de esa parte.
 * - Una parte → «Fabr. & Instal.»: se mantiene la parte que había y la otra sale de la tarifa (0 si no hay).
 * - Fabricación ↔ Instalación: la nueva parte sale de la tarifa; sin tarifa se mantiene el precio escrito.
 */
export function calcularCambioAlcance(
  linea: LineaAlcance,
  destino: AlcanceLinea,
  tarifa: TarifaPartes,
): CambioAlcance {
  const a = partesActuales(linea);

  if (destino === "fabricacion_instalacion") {
    const pFab = a.pFab ?? tarifa.precioFabricacion ?? 0;
    const pInst = a.pInst ?? tarifa.precioInstalacion ?? 0;
    const cFab = a.pFab != null ? a.cFab : tarifa.costeFabricacion;
    const cInst = a.pInst != null ? a.cInst : tarifa.costeInstalacion;
    return {
      alcance: destino,
      precio_unitario: r4(pFab + pInst),
      precio_fabricacion: pFab,
      precio_instalacion: pInst,
      coste_unitario: cFab == null && cInst == null ? null : r4((cFab ?? 0) + (cInst ?? 0)),
      coste_fabricacion: cFab,
      coste_instalacion: cInst,
    };
  }

  const esFab = destino === "fabricacion";
  const precioActual = esFab ? a.pFab : a.pInst;
  const costeActual = esFab ? a.cFab : a.cInst;
  const precioTarifa = esFab ? tarifa.precioFabricacion : tarifa.precioInstalacion;
  const costeTarifa = esFab ? tarifa.costeFabricacion : tarifa.costeInstalacion;

  const precio = precioActual ?? precioTarifa ?? linea.precio_unitario;
  const coste = precioActual != null ? costeActual : precioTarifa != null ? costeTarifa : linea.coste_unitario;

  return {
    alcance: destino,
    precio_unitario: precio,
    precio_fabricacion: esFab ? precio : null,
    precio_instalacion: esFab ? null : precio,
    coste_unitario: coste,
    coste_fabricacion: esFab ? coste : null,
    coste_instalacion: esFab ? null : coste,
  };
}
