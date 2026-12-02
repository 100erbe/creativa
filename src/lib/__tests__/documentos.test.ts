import { describe, expect, it } from "vitest";
import { faltaFormaPagoDocumento, requiereFormaPago } from "@/lib/documentos";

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
