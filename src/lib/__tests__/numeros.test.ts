import { describe, expect, it } from "vitest";
import { leerNumero } from "@/lib/numeros";

describe("leerNumero", () => {
  it.each([
    ["1.500", 1500],
    ["-1.500", -1500],
    ["12.345.678", 12345678],
    ["1.234,50", 1234.5],
    ["1.500 €", 1500],
    ["12,5", 12.5],
    ["12.5", 12.5],
    ["12.50", 12.5],
    ["1234.50", 1234.5],
    ["0.125", 0.125],
    ["1500", 1500],
    ["0", 0],
  ])("%s → %d", (texto, esperado) => {
    expect(leerNumero(texto)).toBe(esperado);
  });

  it.each(["", "   ", "abc", "1,2,3", "1.2.3"])("«%s» no es un número", (texto) => {
    expect(leerNumero(texto)).toBeNaN();
  });
});
