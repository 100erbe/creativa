import { formatoEuros } from "./documento-impresion";
import { fechaNumerica } from "./formato";

/**
 * Normaliza un número de teléfono para enlaces `https://wa.me/<digitos>`.
 * - Quita espacios, guiones, paréntesis y prefijo `+` o `00`.
 * - Si tiene 9 dígitos y empieza por 6/7/8/9 (teléfono español), antepone `34`.
 * Devuelve `null` si no resulta en un número plausible (9–15 dígitos).
 */
export function normalizarTelefonoWhatsapp(telefono: string): string | null {
  const limpio = telefono.trim().replace(/^00/, "").replace(/[^\d]/g, "");
  if (!limpio) return null;
  const conPrefijo = limpio.length === 9 && /^[6789]/.test(limpio) ? `34${limpio}` : limpio;
  if (conPrefijo.length < 9 || conPrefijo.length > 15) return null;
  return conPrefijo;
}

/** Construye una URL `https://wa.me/` con el mensaje codificado. */
export function urlWhatsapp(telefono: string, texto: string): string {
  const num = normalizarTelefonoWhatsapp(telefono);
  const query = `text=${encodeURIComponent(texto)}`;
  return num ? `https://wa.me/${num}?${query}` : `https://wa.me/?${query}`;
}

export type FacturaWhatsapp = {
  numero: string;
  fecha: string;
  saldo: number;
  vencimiento: string;
};

/** Mensaje propuesto para reclamar facturas impagadas por WhatsApp (editable por el admin). */
export function mensajeReclamacionWhatsapp(datos: {
  razonSocial: string;
  empresa: string;
  insolutas: FacturaWhatsapp[];
  abonosPendientes: number;
  totalAReclamar: number;
  cuenta: { banco: string; iban: string } | null;
  urlDocumentos?: string | null;
}): string {
  const lista = datos.insolutas
    .map(
      (l) =>
        `• *${l.numero}* (${fechaNumerica(l.fecha)}) — *${formatoEuros(l.saldo)}* (vencida el ${fechaNumerica(l.vencimiento)})`,
    )
    .join("\n");

  const bloqueAbonos =
    datos.abonosPendientes < 0
      ? `\nAbonos pendientes de aplicar: ${formatoEuros(datos.abonosPendientes)}\n*Importe neto a abonar: ${formatoEuros(datos.totalAReclamar)}*\n`
      : `\n*Total pendiente: ${formatoEuros(datos.totalAReclamar)}*\n`;

  const pago = datos.cuenta
    ? `Transferencia a *${datos.cuenta.iban}* (${datos.cuenta.banco})`
    : "Pago por el medio habitual";

  const bloqueEnlace = datos.urlDocumentos
    ? `\nAquí puedes ver el estado de cuenta y descargar las facturas en PDF:\n${datos.urlDocumentos}\n`
    : "";

  return (
    `Hola, somos de *${datos.empresa || "Creativa"}*.\n\n` +
    `Te escribimos en relación con ${datos.insolutas.length === 1 ? "la siguiente factura pendiente" : "las siguientes facturas pendientes"} de *${datos.razonSocial}*:\n\n` +
    `${lista}\n` +
    `${bloqueAbonos}` +
    `${bloqueEnlace}\n` +
    `${pago}.\n\n` +
    `Si ya se ha realizado el pago, por favor envíanos el justificante. ¡Gracias!`
  );
}
