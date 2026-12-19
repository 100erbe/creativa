// Etiquetas en castellano para los enums de documentos y cobros.

import { DIAS_RIESGO_CRITICO, diasEntre, hoyEnEspana, vencimientoEfectivo } from "./estado-cuenta";

/** Suma días a una fecha AAAA-MM-DD. */
export function sumarDias(fecha: string, dias: number) {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Opciones rápidas de vencimiento en días para la ficha del cliente. */
export const PLAZOS_VENCIMIENTO_PRESET = [0, 15, 30, 60, 90] as const;

/** Día del mes siguiente que se ofrece como vencimiento («día 30 del mes siguiente»). */
export const DIA_MES_SIGUIENTE_PRESET = 30;

export type OrigenVencimiento = "cliente" | "forma_pago" | "general";

/**
 * Regla de vencimiento por defecto: N días desde la fecha de la factura, o el día N del mes
 * siguiente (`diaMes`, que manda si está puesto).
 */
export type ReglaVencimiento = { dias: number; diaMes?: null } | { diaMes: number; dias?: null };

/** Regla a partir de las columnas (días / día del mes); null si no hay ninguna. */
export function reglaVencimiento(
  dias: number | null | undefined,
  diaMes: number | null | undefined,
): ReglaVencimiento | null {
  if (diaMes != null) return { diaMes };
  if (dias != null) return { dias };
  return null;
}

/** Día N del mes siguiente a una fecha AAAA-MM-DD; si ese mes no tiene el día, el último (igual que en SQL). */
export function diaDelMesSiguiente(fecha: string, dia: number): string {
  const [a, m] = fecha.slice(0, 10).split("-").map(Number) as [number, number];
  const ultimo = new Date(Date.UTC(a, m + 1, 0)).getUTCDate(); // último día del mes siguiente
  const d = new Date(Date.UTC(a, m, Math.min(dia, ultimo)));
  return d.toISOString().slice(0, 10);
}

/** Fecha de vencimiento que da una regla para una factura de fecha `fecha`. */
export function aplicarReglaVencimiento(fecha: string, regla: ReglaVencimiento): string {
  return regla.diaMes != null ? diaDelMesSiguiente(fecha, regla.diaMes) : sumarDias(fecha, regla.dias);
}

/**
 * Resuelve el vencimiento por defecto cuando el borrador no fija plazo ni fecha manual.
 * Misma prioridad que `vencimiento_automatico` en SQL: ficha del cliente > forma de pago > ajuste general.
 */
export function resolverVencimientoDefecto(args: {
  cliente: ReglaVencimiento | null | undefined;
  diasFormaPago: number | null | undefined;
  /** «Día N del mes siguiente» de la forma de pago: si está puesto, manda sobre sus días. */
  diaMesFormaPago?: number | null;
  general: ReglaVencimiento;
}): { regla: ReglaVencimiento; origen: OrigenVencimiento } {
  if (args.cliente) return { regla: args.cliente, origen: "cliente" };
  if (args.diaMesFormaPago != null) return { regla: { diaMes: args.diaMesFormaPago }, origen: "forma_pago" };
  if (args.diasFormaPago != null) return { regla: { dias: args.diasFormaPago }, origen: "forma_pago" };
  return { regla: args.general, origen: "general" };
}

export function etiquetaDiasVencimiento(dias: number): string {
  if (dias === 0) return "Al contado (0 días)";
  return `${dias} ${dias === 1 ? "día" : "días"}`;
}

/** «30 días», «Al contado (0 días)» o «Día 30 del mes siguiente». */
export function etiquetaReglaVencimiento(regla: ReglaVencimiento): string {
  return regla.diaMes != null ? `Día ${regla.diaMes} del mes siguiente` : etiquetaDiasVencimiento(regla.dias);
}

/**
 * Texto de pago de un documento: la plantilla de la forma de pago, con «{plazo}» sustituido por
 * «a N días fecha factura» (plazo elegido) o «antes del dd/mm/aaaa» (fecha puesta a mano).
 * Es el mismo cálculo que hace la base de datos al emitir; aquí sirve para ver cómo quedará en el borrador.
 */
export function textoFormaPago(plantilla: string, plazoDias: number | null, vencimiento: string) {
  const [a, m, d] = vencimiento.split("-");
  return plantilla.replace("{plazo}", plazoDias ? `a ${plazoDias} días fecha factura` : `antes del ${d}/${m}/${a}`);
}

const ESTADOS_PRESUPUESTO_EDITABLES = ["emitido", "enviado", "aceptado", "rechazado", "caducado"];

/**
 * Un documento es editable si está en borrador o si es un presupuesto emitido
 * todavía abierto (no facturado, sustituido ni anulado).
 */
export function esDocumentoEditable(tipo: string, estado: string): boolean {
  if (estado === "borrador") return true;
  return tipo === "presupuesto" && ESTADOS_PRESUPUESTO_EDITABLES.includes(estado);
}

/** Las facturas exigen una forma de pago antes de crearse/emitirse. */
export function requiereFormaPago(tipo: string): boolean {
  return tipo === "factura";
}

/** True si el documento exige forma de pago y todavía no tiene una elegida. */
export function faltaFormaPagoDocumento(tipo: string, formaPagoId: number | string | null | undefined): boolean {
  if (!requiereFormaPago(tipo)) return false;
  if (typeof formaPagoId === "number") return !Number.isInteger(formaPagoId) || formaPagoId <= 0;
  if (typeof formaPagoId === "string") {
    const n = Number(formaPagoId);
    return !formaPagoId.trim() || !Number.isInteger(n) || n <= 0;
  }
  return true;
}

export type CuentaBancaria = {
  id: number;
  banco: string;
  iban: string;
  por_defecto: boolean;
  activa: boolean;
};

/** Tipos de documento que muestran los datos bancarios para cobrar (facturas y presupuestos). */
export function admiteCuentaCobro(tipo: string): boolean {
  return tipo === "factura" || tipo === "presupuesto";
}

function normalizarIban(iban: string): string {
  return iban.replace(/\s+/g, "").toUpperCase();
}

/** Agrupa un IBAN en bloques de 4 caracteres («ES12 3456 7890 …») para leerlo bien en pantalla y PDF. */
export function formatearIban(iban: string): string {
  const limpio = normalizarIban(iban);
  if (!limpio) return "";
  return limpio.replace(/(.{4})(?=.)/g, "$1 ");
}

/** Etiqueta corta de una cuenta en selectores («Santander · …9012»). */
export function etiquetaCuentaCobro(
  c: Pick<CuentaBancaria, "banco" | "iban"> & { por_defecto?: boolean; activa?: boolean },
): string {
  const limpio = normalizarIban(c.iban);
  const sufijo = limpio.length >= 4 ? `…${limpio.slice(-4)}` : limpio;
  const base = sufijo ? `${c.banco} · ${sufijo}` : c.banco;
  const notas = [c.por_defecto ? "por defecto" : null, c.activa === false ? "inactiva" : null].filter(Boolean);
  return notas.length > 0 ? `${base} (${notas.join(", ")})` : base;
}

/**
 * Cuenta bancaria por defecto entre las activas:
 * ficha del cliente (si está activa) > cuenta marcada por defecto > primera cuenta activa.
 */
export function cuentaCobroPorDefecto(
  cuentas: readonly CuentaBancaria[],
  clienteCuentaId?: number | null,
): CuentaBancaria | null {
  const activas = cuentas.filter((c) => c.activa);
  if (activas.length === 0) return null;
  if (clienteCuentaId != null) {
    const delCliente = activas.find((c) => c.id === clienteCuentaId);
    if (delCliente) return delCliente;
  }
  return activas.find((c) => c.por_defecto) ?? activas[0] ?? null;
}

/**
 * Forma de pago que hereda un documento nuevo: la de la ficha del cliente si existe;
 * si no, la marcada «por defecto» en Ajustes. Así el documento coincide con la ficha.
 */
export function formaPagoPorDefecto(
  formas: readonly { id: number; por_defecto?: boolean | null }[],
  clienteFormaId?: number | null,
): number | null {
  if (clienteFormaId != null && formas.some((f) => f.id === clienteFormaId)) return clienteFormaId;
  return formas.find((f) => f.por_defecto)?.id ?? null;
}

/**
 * Resuelve banco e IBAN de un documento (borrador o emitido):
 * 1. Si el documento ya tiene `iban_cobro` congelado, lo respeta siempre.
 * 2. Si tiene `cuenta_cobro_id`, usa esa cuenta aunque hoy esté inactiva (conserva históricos).
 * 3. Si no tiene ni IBAN ni cuenta propia, aplica el fallback activo (cliente > por defecto > primera activa).
 */
export function resolverCuentaCobro(args: {
  documentoCuentaId?: number | null;
  documentoIban?: string | null;
  clienteCuentaId?: number | null;
  cuentas: readonly CuentaBancaria[];
}): { id: number | null; banco: string | null; iban: string | null } {
  const cuentaDoc =
    args.documentoCuentaId != null ? (args.cuentas.find((c) => c.id === args.documentoCuentaId) ?? null) : null;
  const ibanGuardado = args.documentoIban?.trim() || null;

  if (ibanGuardado) {
    const ibanNormalizado = normalizarIban(ibanGuardado);
    const coincidente = cuentaDoc ?? args.cuentas.find((c) => normalizarIban(c.iban) === ibanNormalizado) ?? null;
    return {
      id: coincidente?.id ?? null,
      banco: coincidente?.banco ?? null,
      iban: ibanGuardado,
    };
  }

  if (cuentaDoc) {
    return {
      id: cuentaDoc.id,
      banco: cuentaDoc.banco,
      iban: cuentaDoc.iban,
    };
  }

  const defecto = cuentaCobroPorDefecto(args.cuentas, args.clienteCuentaId);
  if (!defecto) return { id: null, banco: null, iban: null };
  return {
    id: defecto.id,
    banco: defecto.banco,
    iban: defecto.iban,
  };
}

export const ETIQUETA_TIPO: Record<string, string> = {
  presupuesto: "Presupuesto",
  albaran: "Albarán",
  factura: "Factura",
  rectificativa: "Rectificativa",
  recibo: "Recibo",
};

/** Título del documento impreso: la ley pide que conste que es una factura rectificativa (art. 15 RD 1619/2012). */
export const TITULO_HOJA: Record<string, string> = {
  rectificativa: "Factura rectificativa",
};

/** Causa de la rectificación = tipo de factura del libro registro AEAT y de VeriFactu. */
export type CausaRectificacion = "R1" | "R2" | "R3" | "R4" | "R5";

export const ETIQUETA_CAUSA_RECTIFICACION: Record<CausaRectificacion, string> = {
  R1: "Art. 80 Uno, Dos y Seis LIVA",
  R2: "Art. 80 Tres LIVA (concurso)",
  R3: "Art. 80 Cuatro LIVA (crédito incobrable)",
  R4: "Resto de causas",
  R5: "Factura simplificada",
};

/**
 * Cómo se precompila el borrador de una rectificativa (columna modo_rectificacion):
 * · total: todas las líneas de la factura en negativo, la factura queda a cero.
 * · diferencias (abono parcial): las mismas líneas en negativo, para dejar solo lo que se abona.
 * · datos: las mismas líneas con precio 0 (importe 0), solo se corrigen datos no económicos.
 */
export type ModoRectificacion = "total" | "diferencias" | "datos";

export const MODOS_RECTIFICACION: { clave: ModoRectificacion; corto: string; texto: string; ayuda: string }[] = [
  {
    clave: "total",
    corto: "Abono total",
    texto: "Abono total: anula toda la factura",
    ayuda: "Copia todas las líneas de la factura en negativo, con sus cantidades: la factura queda a cero.",
  },
  {
    clave: "diferencias",
    corto: "Abono parcial",
    texto: "Abono parcial: solo algunas líneas o importes",
    ayuda:
      "Copia las líneas en negativo, con sus cantidades: borra las que no se abonan (p. ej. lo entregado) y ajusta cantidad o precio en las demás. Se abre directamente en «Editar líneas».",
  },
  {
    clave: "datos",
    corto: "Solo datos",
    texto: "Solo corregir datos, sin importe",
    ayuda:
      "Copia las líneas con precio 0 (importe 0). Corrige antes la ficha del cliente: sus datos se toman al emitir.",
  },
];

export function esModoRectificacion(v: unknown): v is ModoRectificacion {
  return v === "total" || v === "diferencias" || v === "datos";
}

/**
 * Motivos habituales de una rectificativa, la causa AEAT que les corresponde y cómo se precompila.
 * El texto se guarda como motivo (más el detalle, si se escribe) y sale en el PDF.
 */
export const MOTIVOS_RECTIFICACION: {
  clave: string;
  texto: string;
  causa: CausaRectificacion;
  modo: ModoRectificacion;
  detalleObligatorio?: boolean;
}[] = [
  { clave: "devolucion", texto: "Devolución o servicio no prestado", causa: "R1", modo: "total" },
  { clave: "descuento", texto: "Descuento o bonificación posterior a la factura", causa: "R1", modo: "diferencias" },
  { clave: "anulacion", texto: "Anulación de la operación", causa: "R1", modo: "total" },
  { clave: "error_importe", texto: "Error en precios, cantidades o tipo de IVA", causa: "R4", modo: "diferencias" },
  { clave: "error_datos", texto: "Error en los datos de la factura", causa: "R4", modo: "datos", detalleObligatorio: true },
  { clave: "otro", texto: "Otro motivo", causa: "R4", modo: "diferencias", detalleObligatorio: true },
];

/**
 * Abono (rectificativa en negativo): en vez de forma de pago, cómo se devuelve el importe al cliente.
 * · compensacion: se descuenta de la factura rectificada (si está pendiente) o de las próximas.
 * · reembolso: se devuelve por transferencia; la fecha de vencimiento es la fecha prevista.
 */
export type LiquidacionAbono = "compensacion" | "reembolso";

export const LIQUIDACIONES_ABONO: { clave: LiquidacionAbono; texto: string; ayuda: string }[] = [
  {
    clave: "compensacion",
    texto: "Compensación",
    ayuda: "Se descuenta de la factura rectificada, si está pendiente, o de las próximas facturas.",
  },
  {
    clave: "reembolso",
    texto: "Reembolso por transferencia",
    ayuda: "Se devuelve el importe al cliente. Indica la fecha prevista del reembolso.",
  },
];

export function esLiquidacionAbono(v: unknown): v is LiquidacionAbono {
  return v === "compensacion" || v === "reembolso";
}

/** Una rectificativa es un abono (a favor del cliente) cuando su total es negativo. */
export function esAbono(tipo: string, total: number | string | null | undefined): boolean {
  return tipo === "rectificativa" && Number(total ?? 0) < -0.005;
}

/** Texto de la liquidación para el documento: «Compensación con la factura FAC-1/26 o con las próximas facturas». */
export function textoLiquidacionAbono(
  liquidacion: LiquidacionAbono,
  facturaRectificada: string | null | undefined,
  fechaReembolso?: string | null,
): string {
  if (liquidacion === "compensacion") {
    return facturaRectificada
      ? `Compensación con la factura ${facturaRectificada} o con las próximas facturas`
      : "Compensación con las próximas facturas";
  }
  const f = fechaReembolso && /^\d{4}-\d{2}-\d{2}/.test(fechaReembolso) ? fechaReembolso.slice(0, 10).split("-") : null;
  return f ? `Reembolso por transferencia antes del ${f[2]}/${f[1]}/${f[0]}` : "Reembolso por transferencia";
}

/**
 * Aviso del borrador de una rectificativa frente a lo que queda por rectificar de la factura.
 * Importes con su signo: total del borrador (negativo si abona) y lo que queda (positivo).
 * Las rectificativas sin modo (anteriores a 18/12/2026) se tratan como abono total.
 */
export function avisoBorradorRectificativa(
  modo: ModoRectificacion | null,
  totalBorrador: number,
  restante: number,
): "no_es_total" | "sigue_siendo_total" | "tiene_importe" | null {
  const abonaTodo = Math.abs(-totalBorrador - restante) <= 0.01;
  if (modo === "datos") return Math.abs(totalBorrador) > 0.005 ? "tiene_importe" : null;
  if (modo === "diferencias") return restante > 0.005 && abonaTodo ? "sigue_siendo_total" : null;
  return abonaTodo ? null : "no_es_total";
}

/** "Devolución…" + detalle → texto del motivo. "Otro motivo" solo deja el detalle. */
export function textoMotivoRectificacion(clave: string, detalle: string): string {
  const m = MOTIVOS_RECTIFICACION.find((x) => x.clave === clave);
  const d = detalle.trim().replace(/\.$/, "");
  if (!m) return d;
  if (m.clave === "otro") return d;
  return d ? `${m.texto}: ${d}` : m.texto;
}

export const ETIQUETA_ESTADO_DOC: Record<string, string> = {
  borrador: "Borrador",
  emitido: "Emitido",
  enviado: "Enviado",
  aceptado: "Aceptado",
  rechazado: "Rechazado",
  caducado: "Caducado",
  facturado: "Facturado",
  sustituido: "Sustituido",
  anulado: "Anulado",
};

/**
 * Presupuesto emitido o enviado cuyo «válido hasta» ya pasó y nadie ha marcado aún como aceptado,
 * rechazado o caducado. Se calcula al vuelo (no cambia el estado guardado).
 */
export function validezVencida(tipo: string, estado: string, validoHasta: string | null, hoy = new Date()) {
  if (tipo !== "presupuesto" || !validoHasta || (estado !== "emitido" && estado !== "enviado")) return false;
  return validoHasta < hoyEnEspana(hoy);
}

export const ETIQUETA_COBRO: Record<string, string> = {
  cobrada: "Cobrada",
  pendiente: "Pendiente de cobro",
  parcial: "Cobro parcial",
  vencida: "Vencida",
  vencida_90: "Vencida 90+ días",
};

export type TramoAging = "al_dia" | "vencida_30" | "vencida_60" | "critica_90";

export type ResultadoAging = {
  tramo: TramoAging;
  diasVencido: number;
  esCritica90: boolean;
};

/** Días transcurridos desde `fechaReferencia` (AAAA-MM-DD) hasta `hoy` en hora de España. Negativo o 0 si no ha llegado. */
export function diasDesdeVencimiento(fechaVencimiento: string | null | undefined, hoy = new Date()): number {
  if (!fechaVencimiento) return 0;
  const iso = fechaVencimiento.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return 0;
  return diasEntre(iso, hoyEnEspana(hoy));
}

/**
 * Clasifica una factura o abono positivo pendiente por los días desde su vencimiento (1–30, 31–90, >90).
 * Sin `fechaVencimiento` se usa la emisión + DIAS_VENCIMIENTO_DEFECTO (misma regla que el estado de cuenta).
 */
export function clasificarAgingCobro(
  estadoCobro: string | null | undefined,
  fechaVencimiento: string | null | undefined,
  hoy = new Date(),
  fechaEmision?: string | null,
): ResultadoAging {
  if (!estadoCobro || estadoCobro === "cobrada") {
    return { tramo: "al_dia", diasVencido: 0, esCritica90: false };
  }
  const vencimiento = fechaVencimiento || (fechaEmision ? vencimientoEfectivo(fechaEmision, null) : null);
  if (vencimiento) {
    const dias = diasDesdeVencimiento(vencimiento, hoy);
    if (dias > DIAS_RIESGO_CRITICO) {
      return { tramo: "critica_90", diasVencido: dias, esCritica90: true };
    }
    if (dias >= 31) {
      return { tramo: "vencida_60", diasVencido: dias, esCritica90: false };
    }
    if (dias >= 1 || estadoCobro === "vencida") {
      return { tramo: "vencida_30", diasVencido: Math.max(1, dias), esCritica90: false };
    }
    return { tramo: "al_dia", diasVencido: 0, esCritica90: false };
  }
  return { tramo: "al_dia", diasVencido: 0, esCritica90: false };
}

export const METODOS_COBRO = [
  { valor: "transferencia", etiqueta: "Transferencia" },
  { valor: "efectivo", etiqueta: "Efectivo" },
  { valor: "tarjeta", etiqueta: "Tarjeta" },
  { valor: "bizum", etiqueta: "Bizum" },
  { valor: "compensacion", etiqueta: "Compensación" },
  { valor: "otro", etiqueta: "Otro" },
] as const;

export type MetodoCobro = (typeof METODOS_COBRO)[number]["valor"];

/** Alcance de una línea, tal como se escribe en las facturas de Creativa. */
export const ETIQUETA_ALCANCE: Record<string, string> = {
  fabricacion: "Fabricación",
  instalacion: "Instalación",
  fabricacion_instalacion: "Fabr. & Instal.",
};

/** Etiqueta corta de unidad de venta para listados y fichas. */
export const ETIQUETA_UNIDAD: Record<string, string> = {
  ud: "ud",
  m2: "m²",
  ml: "ml",
  millar: "millar",
  mes: "mes",
  servicio: "serv.",
  km: "km",
};

/** Prefijo del nombre de archivo al guardar el PDF ("FAC 0139.26 Cliente"). */
export const PREFIJO_ARCHIVO: Record<string, string> = {
  factura: "FAC",
  rectificativa: "ABONO",
  presupuesto: "PRES",
  albaran: "ALB",
  recibo: "REC",
};
