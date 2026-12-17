import { describe, expect, it } from "vitest";
import {
  mensajeReclamacionWhatsapp,
  normalizarTelefonoWhatsapp,
  urlWhatsapp,
} from "@/lib/whatsapp";

describe("normalización de teléfonos para WhatsApp", () => {
  it("normaliza móviles y fijos españoles de 9 dígitos anteponiendo 34", () => {
    expect(normalizarTelefonoWhatsapp("612 345 678")).toBe("34612345678");
    expect(normalizarTelefonoWhatsapp("722-11-22-33")).toBe("34722112233");
    expect(normalizarTelefonoWhatsapp("954 00 11 22")).toBe("34954001122");
  });

  it("respeta prefijos internacionales con + o 00", () => {
    expect(normalizarTelefonoWhatsapp("+34 612 345 678")).toBe("34612345678");
    expect(normalizarTelefonoWhatsapp("0034 612345678")).toBe("34612345678");
    expect(normalizarTelefonoWhatsapp("+39 333 123 4567")).toBe("393331234567");
  });

  it("devuelve null ante valores vacíos o demasiado cortos/largos", () => {
    expect(normalizarTelefonoWhatsapp("")).toBeNull();
    expect(normalizarTelefonoWhatsapp("12345")).toBeNull();
    expect(normalizarTelefonoWhatsapp("+12345678901234567")).toBeNull();
  });

  it("genera URLs wa.me con y sin número válido", () => {
    expect(urlWhatsapp("612345678", "Hola mundo")).toBe("https://wa.me/34612345678?text=Hola%20mundo");
    expect(urlWhatsapp("", "Hola")).toBe("https://wa.me/?text=Hola");
  });
});

describe("mensaje de reclamación por WhatsApp", () => {
  it("incluye facturas, total, enlace de descarga e IBAN", () => {
    const texto = mensajeReclamacionWhatsapp({
      razonSocial: "Eventos Sur SL",
      empresa: "Creativa",
      insolutas: [
        { numero: "F-2026-0042", fecha: "2026-03-01", saldo: 1210, vencimiento: "2026-03-31" },
      ],
      abonosPendientes: 0,
      totalAReclamar: 1210,
      cuenta: { banco: "Santander", iban: "ES12 3456 7890 1234 5678 9012" },
      urlDocumentos: "https://app.creativa.es/r/abc123",
    });

    expect(texto).toContain("*Creativa*");
    expect(texto).toContain("*Eventos Sur SL*");
    expect(texto).toContain("*F-2026-0042*");
    expect(texto).toContain("https://app.creativa.es/r/abc123");
    expect(texto).toContain("ES12 3456 7890 1234 5678 9012");
    expect(texto).toContain("la siguiente factura pendiente");
  });

  it("usa plural y muestra abonos pendientes cuando corresponde", () => {
    const texto = mensajeReclamacionWhatsapp({
      razonSocial: "Cliente Test",
      empresa: "Creativa",
      insolutas: [
        { numero: "F-1", fecha: "2026-01-01", saldo: 500, vencimiento: "2026-02-01" },
        { numero: "F-2", fecha: "2026-01-15", saldo: 300, vencimiento: "2026-02-15" },
      ],
      abonosPendientes: -100,
      totalAReclamar: 700,
      cuenta: null,
    });

    expect(texto).toContain("las siguientes facturas pendientes");
    expect(texto).toContain("Abonos pendientes de aplicar");
    expect(texto).toContain("Importe neto a abonar");
    expect(texto).toContain("Pago por el medio habitual");
  });
});
