/**
 * Lee un número escrito a mano con formato español: vacío o inválido → NaN.
 *
 * - «1.234,50» → 1234.5 (con coma, los puntos son de miles)
 * - «1.500» y «12.345.678» → 1500 y 12345678 (grupos exactos de tres cifras: son miles)
 * - «12.5», «12.50» y «0.125» → 12.5, 12.5 y 0.125 (cualquier otro punto es decimal)
 */
export function leerNumero(valor: string): number {
  const t = valor.trim().replace(/\s|€|%/g, "").replace(/^−/, "-");
  if (t === "") return NaN;
  if (t.includes(",")) return Number(t.replace(/\./g, "").replace(",", "."));
  if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(t)) return Number(t.replace(/\./g, ""));
  return Number(t);
}
