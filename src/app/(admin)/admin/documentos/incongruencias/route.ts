import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { obtenerUsuarioActual } from "@/lib/supabase/usuario";
import { aCsv } from "@/lib/csv";
import { ETIQUETA_ESTADO_DOC, ETIQUETA_TIPO } from "@/lib/documentos";

export const dynamic = "force-dynamic";

/** Documentos con incongruencia conocida en CSV, para el gestor (solo admin). */
export async function GET() {
  const usuario = await obtenerUsuarioActual();
  if (!usuario || usuario.rol !== "admin") return new NextResponse("No autorizado", { status: 403 });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("documentos")
    .select(
      "numero_completo, tipo, estado, fecha, cliente_razon_social, cliente_documento, base_imponible, cuota_iva, total, incongruencia_nota",
    )
    .eq("incongruencia_conocida", true)
    .order("fecha")
    .order("id")
    .limit(5000);
  if (error) return new NextResponse(error.message, { status: 500 });

  const csv = aCsv(
    ["Número", "Tipo", "Estado", "Fecha", "Cliente", "NIF", "Base imponible", "Cuota IVA", "Total", "Incongruencia"],
    (data ?? []).map((d) => [
      d.numero_completo,
      ETIQUETA_TIPO[d.tipo] ?? d.tipo,
      ETIQUETA_ESTADO_DOC[d.estado] ?? d.estado,
      d.fecha,
      d.cliente_razon_social,
      d.cliente_documento,
      Number(d.base_imponible),
      Number(d.cuota_iva),
      Number(d.total),
      d.incongruencia_nota,
    ]),
  );

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="incongruencias-conocidas.csv"',
      "Cache-Control": "no-store",
    },
  });
}
