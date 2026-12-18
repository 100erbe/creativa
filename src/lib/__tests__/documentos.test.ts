import { describe, expect, it } from "vitest";
import {
  admiteCuentaCobro,
  cuentaCobroPorDefecto,
  esDocumentoEditable,
  etiquetaCuentaCobro,
  faltaFormaPagoDocumento,
  formaPagoPorDefecto,
  formatearIban,
  requiereFormaPago,
  resolverCuentaCobro,
  type CuentaBancaria,
} from "@/lib/documentos";

describe("forma de pago obligatoria en facturas", () => {
  it("solo las facturas exigen forma de pago", () => {
    expect(requiereFormaPago("factura")).toBe(true);
    expect(requiereFormaPago("presupuesto")).toBe(false);
    expect(requiereFormaPago("albaran")).toBe(false);
    expect(requiereFormaPago("rectificativa")).toBe(false);
  });

  it("detecta cuando a una factura le falta la forma de pago", () => {
    expect(faltaFormaPagoDocumento("factura", null)).toBe(true);
    expect(faltaFormaPagoDocumento("factura", undefined)).toBe(true);
    expect(faltaFormaPagoDocumento("factura", "")).toBe(true);
    expect(faltaFormaPagoDocumento("factura", "0")).toBe(true);
    expect(faltaFormaPagoDocumento("factura", 0)).toBe(true);
    expect(faltaFormaPagoDocumento("factura", -1)).toBe(true);
    expect(faltaFormaPagoDocumento("factura", 1)).toBe(false);
    expect(faltaFormaPagoDocumento("factura", "2")).toBe(false);
  });

  it("no marca falta de forma de pago en otros tipos de documento", () => {
    expect(faltaFormaPagoDocumento("presupuesto", null)).toBe(false);
    expect(faltaFormaPagoDocumento("albaran", "")).toBe(false);
    expect(faltaFormaPagoDocumento("rectificativa", undefined)).toBe(false);
  });
});

const CUENTAS: CuentaBancaria[] = [
  { id: 1, banco: "Santander", iban: "ES1234567890123456789012", por_defecto: false, activa: true },
  { id: 2, banco: "Cajamar", iban: "ES9876543210987654321098", por_defecto: true, activa: true },
  { id: 3, banco: "Antigua", iban: "ES1111222233334444555566", por_defecto: false, activa: false },
];

describe("cuenta bancaria de cobro", () => {
  it("admite cuenta de cobro en facturas y presupuestos", () => {
    expect(admiteCuentaCobro("factura")).toBe(true);
    expect(admiteCuentaCobro("presupuesto")).toBe(true);
    expect(admiteCuentaCobro("albaran")).toBe(false);
    expect(admiteCuentaCobro("rectificativa")).toBe(false);
    expect(admiteCuentaCobro("recibo")).toBe(false);
  });

  it("formatea el IBAN en bloques de 4 caracteres y construye la etiqueta", () => {
    expect(formatearIban("es12 34567890 123456789012")).toBe("ES12 3456 7890 1234 5678 9012");
    expect(formatearIban("   ")).toBe("");
    expect(etiquetaCuentaCobro(CUENTAS[1]!)).toBe("Cajamar · …1098 (por defecto)");
    expect(etiquetaCuentaCobro(CUENTAS[2]!)).toBe("Antigua · …5566 (inactiva)");
  });

  it("prioriza cuenta activa del cliente > por defecto > primera activa", () => {
    expect(cuentaCobroPorDefecto(CUENTAS, 1)?.id).toBe(1);
    expect(cuentaCobroPorDefecto(CUENTAS, 3)?.id).toBe(2); // cliente con cuenta inactiva -> por defecto
    expect(cuentaCobroPorDefecto(CUENTAS, null)?.id).toBe(2);
    const sinDefecto = CUENTAS.map((c) => ({ ...c, por_defecto: false }));
    expect(cuentaCobroPorDefecto(sinDefecto, null)?.id).toBe(1);
    expect(cuentaCobroPorDefecto([CUENTAS[2]!], 3)).toBeNull();
  });

  it("en un borrador sin IBAN congelado resuelve la cuenta del documento o el fallback", () => {
    expect(
      resolverCuentaCobro({
        documentoCuentaId: 1,
        documentoIban: null,
        clienteCuentaId: 2,
        cuentas: CUENTAS,
      }),
    ).toEqual({ id: 1, banco: "Santander", iban: "ES1234567890123456789012" });

    // Mantiene una cuenta histórica inactiva si ya está asignada al documento
    expect(
      resolverCuentaCobro({
        documentoCuentaId: 3,
        documentoIban: null,
        clienteCuentaId: 2,
        cuentas: CUENTAS,
      }),
    ).toEqual({ id: 3, banco: "Antigua", iban: "ES1111222233334444555566" });

    // Sin cuenta en documento ni en cliente -> usa la marcada por defecto
    expect(
      resolverCuentaCobro({
        documentoCuentaId: null,
        documentoIban: null,
        clienteCuentaId: null,
        cuentas: CUENTAS,
      }),
    ).toEqual({ id: 2, banco: "Cajamar", iban: "ES9876543210987654321098" });
  });

  it("respeta siempre el IBAN congelado de un documento emitido", () => {
    expect(
      resolverCuentaCobro({
        documentoCuentaId: null,
        documentoIban: "ES11 1122 2233 3344 4455 5566",
        clienteCuentaId: 1,
        cuentas: CUENTAS,
      }),
    ).toEqual({ id: 3, banco: "Antigua", iban: "ES11 1122 2233 3344 4455 5566" });

    expect(
      resolverCuentaCobro({
        documentoCuentaId: null,
        documentoIban: "ES0099998888777766665555",
        clienteCuentaId: 1,
        cuentas: CUENTAS,
      }),
    ).toEqual({ id: null, banco: null, iban: "ES0099998888777766665555" });
  });

  it("devuelve valores vacíos si no hay ninguna cuenta ni IBAN", () => {
    expect(
      resolverCuentaCobro({
        documentoCuentaId: null,
        documentoIban: null,
        clienteCuentaId: null,
        cuentas: [],
      }),
    ).toEqual({ id: null, banco: null, iban: null });
  });
});

describe("edición in-place de documentos", () => {
  it("permite editar cualquier borrador y presupuestos abiertos, bloquea cerrados y facturas emitidas", () => {
    expect(esDocumentoEditable("factura", "borrador")).toBe(true);
    expect(esDocumentoEditable("presupuesto", "borrador")).toBe(true);
    expect(esDocumentoEditable("presupuesto", "emitido")).toBe(true);
    expect(esDocumentoEditable("presupuesto", "enviado")).toBe(true);
    expect(esDocumentoEditable("presupuesto", "aceptado")).toBe(true);
    expect(esDocumentoEditable("presupuesto", "rechazado")).toBe(true);
    expect(esDocumentoEditable("presupuesto", "caducado")).toBe(true);

    expect(esDocumentoEditable("presupuesto", "facturado")).toBe(false);
    expect(esDocumentoEditable("presupuesto", "anulado")).toBe(false);
    expect(esDocumentoEditable("presupuesto", "sustituido")).toBe(false);
    expect(esDocumentoEditable("factura", "emitida")).toBe(false);
    expect(esDocumentoEditable("factura", "cobrada")).toBe(false);
    expect(esDocumentoEditable("albaran", "emitido")).toBe(false);
    expect(esDocumentoEditable("rectificativa", "emitida")).toBe(false);
  });
});

describe("formaPagoPorDefecto", () => {
  const formas = [
    { id: 1, por_defecto: false },
    { id: 2, por_defecto: false },
    { id: 5, por_defecto: true },
  ];
  it("usa la forma de pago de la ficha del cliente", () => {
    expect(formaPagoPorDefecto(formas, 2)).toBe(2);
  });
  it("sin forma en la ficha, usa la marcada por defecto", () => {
    expect(formaPagoPorDefecto(formas, null)).toBe(5);
    expect(formaPagoPorDefecto(formas, undefined)).toBe(5);
  });
  it("ignora una forma del cliente que ya no existe", () => {
    expect(formaPagoPorDefecto(formas, 99)).toBe(5);
  });
  it("sin forma por defecto ni del cliente, devuelve null", () => {
    expect(formaPagoPorDefecto([{ id: 1 }], null)).toBeNull();
  });
});
