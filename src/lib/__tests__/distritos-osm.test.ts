import { describe, expect, it } from "vitest";
import {
  ajustarBBoxACuadricula,
  claveBBox,
  distritosDeRespuestaOverpass,
  vistaDemasiadoGrande,
} from "@/lib/mapa/zonas";

describe("ajustarBBoxACuadricula", () => {
  it("amplía la vista hasta la cuadrícula de 0,05°", () => {
    const caja = ajustarBBoxACuadricula({ sur: 36.6612, oeste: -4.5321, norte: 36.7788, este: -4.3104 });
    expect(caja).toEqual({ sur: 36.65, oeste: -4.55, norte: 36.8, este: -4.3 });
  });

  it("vistas cercanas comparten la misma clave de caché", () => {
    const a = claveBBox(ajustarBBoxACuadricula({ sur: 36.661, oeste: -4.531, norte: 36.771, este: -4.311 }));
    const b = claveBBox(ajustarBBoxACuadricula({ sur: 36.668, oeste: -4.526, norte: 36.779, este: -4.304 }));
    expect(a).toBe(b);
  });

  it("detecta vistas demasiado grandes", () => {
    expect(vistaDemasiadoGrande({ sur: 36.5, oeste: -4.8, norte: 36.9, este: -4.2 })).toBe(true);
    expect(vistaDemasiadoGrande({ sur: 36.66, oeste: -4.53, norte: 36.78, este: -4.31 })).toBe(false);
  });
});

describe("distritosDeRespuestaOverpass", () => {
  it("une los tramos exteriores en un polígono cerrado y omite duplicados por nombre", () => {
    const tramo1 = [
      { lat: 36.7, lon: -4.4 },
      { lat: 36.7, lon: -4.39 },
      { lat: 36.71, lon: -4.39 },
    ];
    const tramo2 = [
      { lat: 36.71, lon: -4.39 },
      { lat: 36.71, lon: -4.4 },
      { lat: 36.7, lon: -4.4 },
    ];
    const lista = distritosDeRespuestaOverpass({
      elements: [
        {
          id: 1,
          tags: { name: "Centro" },
          members: [
            { type: "way", role: "outer", geometry: tramo1 },
            { type: "way", role: "outer", geometry: tramo2 },
          ],
        },
        { id: 2, tags: { name: "centro" }, members: [{ type: "way", role: "outer", geometry: tramo1 }] },
        { id: 3, tags: {}, members: [{ type: "way", role: "outer", geometry: tramo1 }] },
      ],
    });
    expect(lista).toHaveLength(1);
    expect(lista[0]!.id).toBe("R1");
    expect(lista[0]!.geometria.type).toBe("Polygon");
    const anillo = (lista[0]!.geometria as { coordinates: number[][][] }).coordinates[0]!;
    expect(anillo[0]).toEqual(anillo[anillo.length - 1]);
    expect(anillo.length).toBeGreaterThanOrEqual(5);
  });
});
