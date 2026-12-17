import { notFound } from "next/navigation";
import { lanzarSiError } from "@/lib/supabase/consulta";
import { createClient } from "@/lib/supabase/server";
import { obtenerUsuarioActual } from "@/lib/supabase/usuario";
import { esGeometriaZona, esTipoUbicacion, type TipoUbicacion } from "@/lib/mapa/zonas";
import { PanelPunto } from "./panel-punto";
import { FichaPunto } from "./ficha-punto";
import { obtenerPrevisionZona } from "@/lib/meteo";
import { hoyEnEspana } from "@/lib/redondeo";

export const dynamic = "force-dynamic";

export default async function PaginaPunto({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const puntoId = Number(id);
  const supabase = await createClient();
  const usuario = await obtenerUsuarioActual();

  const resultados = await Promise.all([
    supabase
      .from("puntos_campana")
      .select(
        "id, nombre, tipo_soporte, direccion, latitud, longitud, tipo_ubicacion, radio_metros, geometria, estado, notas, incidencia, piezas, fecha_colocacion_prevista, fecha_retirada_prevista, campana_id, campanas(nombre, descripcion)",
      )
      .eq("id", puntoId)
      .single(),
    supabase
      .from("asignaciones_punto")
      .select("id, estado, rol_asignacion")
      .eq("punto_id", puntoId)
      .eq("usuario_id", usuario?.id ?? "")
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("fotos_punto")
      .select("id, tipo, url_foto, tomada_en, usuario_id, latitud, longitud, origen_foto, origen_ubicacion")
      .eq("punto_id", puntoId)
      .order("tomada_en", { ascending: false }),
    supabase.rpc("obtener_otros_puntos_campanas_empleado"),
  ]);

  // "No se encuentra" (PGRST116) es un 404 normal; cualquier otro fallo es un error de verdad.
  if (resultados[0].error?.code !== "PGRST116") lanzarSiError(...resultados);
  const [{ data: punto }, { data: asignacion }, { data: fotos }, { data: otrosCampana }] = resultados;

  if (!punto) notFound();

  // URLs firmadas (el bucket es privado) + previsión meteorológica en paralelo.
  const listaFotos = fotos ?? [];
  const [{ data: firmadas }, meteoZona] = await Promise.all([
    listaFotos.length
      ? supabase.storage.from("fotos-puntos").createSignedUrls(listaFotos.map((f) => f.url_foto), 60 * 60)
      : Promise.resolve({ data: [] }),
    obtenerPrevisionZona(Number(punto.latitud), Number(punto.longitud)),
  ]);
  const urlPorRuta = new Map((firmadas ?? []).map((s) => [s.path, s.error ? null : s.signedUrl]));
  const fotosConUrl = listaFotos.map((f) => ({ ...f, url: urlPorRuta.get(f.url_foto) ?? null }));

  const otrosPuntosCampana = (otrosCampana ?? [])
    .filter((o) => o.campana_id === punto.campana_id && o.punto_id !== punto.id)
    .map((o) => ({
      id: o.punto_id,
      nombre: o.punto,
      direccion: o.direccion,
      latitud: Number(o.latitud),
      longitud: Number(o.longitud),
      tipo_ubicacion: esTipoUbicacion(o.tipo_ubicacion) ? o.tipo_ubicacion : ("punto" as TipoUbicacion),
      radio_metros: o.radio_metros == null ? null : Number(o.radio_metros),
      geometria: esGeometriaZona(o.geometria) ? o.geometria : null,
    }));

  const puntoFicha = {
    ...punto,
    latitud: Number(punto.latitud),
    longitud: Number(punto.longitud),
    tipo_ubicacion: esTipoUbicacion(punto.tipo_ubicacion) ? punto.tipo_ubicacion : ("punto" as TipoUbicacion),
    radio_metros: punto.radio_metros == null ? null : Number(punto.radio_metros),
    geometria: esGeometriaZona(punto.geometria) ? punto.geometria : null,
  };

  return (
    <div className="flex flex-col gap-esp5 px-esp4 pt-esp5">
      {/* Solo lectura, desde el servidor (no viaja como JS al móvil). */}
      <FichaPunto
        punto={puntoFicha}
        otrosPuntosCampana={otrosPuntosCampana}
        fotos={fotosConUrl}
        meteo={meteoZona}
        hoy={hoyEnEspana()}
      />
      <PanelPunto
        punto={puntoFicha}
        asignacion={asignacion}
        fotos={fotosConUrl}
        usuarioId={usuario?.id ?? null}
        esAdmin={usuario?.rol === "admin"}
      />
    </div>
  );
}
