import { NextResponse, type NextRequest } from "next/server";
import { obtenerUsuarioActual } from "@/lib/supabase/usuario";
import { distritosDeCaja } from "@/lib/mapa/distritos-servidor";
import {
  ajustarBBoxACuadricula,
  MAX_LADO_LAT_DISTRITOS,
  MAX_LADO_LNG_DISTRITOS,
  type BBox,
} from "@/lib/mapa/zonas";

export const dynamic = "force-dynamic";
// Hasta tres servidores de Overpass de ~12 s cada uno (con un tope total de 26 s).
export const maxDuration = 30;

/** Distritos y barrios de OpenStreetMap con límites en la caja pedida (para la capa del mapa). */
export async function GET(request: NextRequest) {
  const usuario = await obtenerUsuarioActual();
  if (!usuario) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const p = request.nextUrl.searchParams;
  const valores = ["sur", "oeste", "norte", "este"].map((k) => Number(p.get(k)));
  if (valores.some((v) => !Number.isFinite(v))) {
    return NextResponse.json({ error: "Faltan los límites del mapa." }, { status: 400 });
  }
  const [sur, oeste, norte, este] = valores as [number, number, number, number];
  if (sur < -90 || norte > 90 || oeste < -180 || este > 180 || sur >= norte || oeste >= este) {
    return NextResponse.json({ error: "Límites del mapa no válidos." }, { status: 400 });
  }
  // Se vuelve a ajustar aquí: la caché solo guarda cajas de la cuadrícula, pida lo que pida el cliente.
  const caja: BBox = ajustarBBoxACuadricula({ sur, oeste, norte, este });
  // El cliente mide la vista sin ajustar; al ajustarla crece como mucho una celda (0,05°) por lado.
  if (
    caja.norte - caja.sur > MAX_LADO_LAT_DISTRITOS + 0.1 + 1e-9 ||
    caja.este - caja.oeste > MAX_LADO_LNG_DISTRITOS + 0.1 + 1e-9
  ) {
    return NextResponse.json({ error: "Acerca un poco el mapa para cargar los distritos de esta zona." }, { status: 400 });
  }

  try {
    const { distritos, origen } = await distritosDeCaja(caja);
    return NextResponse.json({ distritos, origen }, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (e) {
    console.error("[distritos] OpenStreetMap no respondió:", (e as Error).message);
    return NextResponse.json(
      { error: "OpenStreetMap no responde ahora mismo. Inténtalo en un momento o busca el barrio arriba." },
      { status: 503 },
    );
  }
}
