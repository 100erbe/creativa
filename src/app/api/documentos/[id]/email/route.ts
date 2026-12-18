import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { obtenerUsuarioActual } from "@/lib/supabase/usuario";
import { createClient } from "@/lib/supabase/server";
import { generarPdf } from "@/lib/pdf";
import { enviarMensaje } from "@/lib/gmail";
import { construirMensaje } from "@/lib/mime";
import { nombreArchivoDocumento } from "@/lib/nombre-documento";
import { emailValido } from "@/lib/reclamacion";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Envía un documento emitido (presupuesto, albarán, factura…) por email desde la cuenta de Gmail
 * conectada: genera su PDF (el mismo de «Imprimir / PDF»), lo adjunta, lo envía y lo anota en
 * envios_email. Es una ruta y no una acción porque el PDF necesita la petición (cookies de sesión).
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const usuario = await obtenerUsuarioActual();
  if (!usuario || usuario.rol !== "admin") return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const documentoId = Number((await params).id);
  if (!Number.isInteger(documentoId) || documentoId <= 0) {
    return NextResponse.json({ error: "Documento no válido" }, { status: 400 });
  }

  const datos = (await request.json().catch(() => null)) as {
    para?: unknown;
    asunto?: unknown;
    cuerpo?: unknown;
    pagada?: unknown;
  } | null;
  const para = Array.isArray(datos?.para)
    ? [...new Set(datos.para.filter((e): e is string => typeof e === "string").map((e) => e.trim().toLowerCase()).filter(Boolean))]
    : [];
  const asunto = typeof datos?.asunto === "string" ? datos.asunto.trim() : "";
  const cuerpo = typeof datos?.cuerpo === "string" ? datos.cuerpo : "";
  const pagada = datos?.pagada === true;
  if (para.length === 0) return NextResponse.json({ error: "Pon al menos un destinatario." }, { status: 400 });
  const malos = para.filter((e) => !emailValido(e));
  if (malos.length) return NextResponse.json({ error: `Dirección de email no válida: ${malos.join(", ")}` }, { status: 400 });
  if (!asunto) return NextResponse.json({ error: "Pon un asunto." }, { status: 400 });

  const supabase = await createClient();
  const { data: doc } = await supabase
    .from("documentos")
    .select("id, cliente_id, estado")
    .eq("id", documentoId)
    .maybeSingle();
  if (!doc) return NextResponse.json({ error: "El documento no existe." }, { status: 404 });
  if (doc.estado === "borrador") {
    return NextResponse.json({ error: "Emite el documento antes de enviarlo." }, { status: 400 });
  }

  let pdf: Buffer;
  try {
    pdf = await generarPdf(request, `/admin/documentos/${documentoId}/imprimir${pagada ? "?pagada=1" : ""}`);
  } catch (e) {
    console.error("Envío por email · PDF:", e);
    return NextResponse.json({ error: "No se ha podido generar el PDF." }, { status: 502 });
  }
  const nombre = `${(await nombreArchivoDocumento(supabase, documentoId, pagada)) ?? `Documento ${documentoId}`}.pdf`;

  let envio: Awaited<ReturnType<typeof enviarMensaje>>;
  try {
    const mime = construirMensaje({
      para,
      asunto,
      cuerpo,
      adjuntos: [{ nombre, tipo: "application/pdf", contenido: new Uint8Array(pdf) }],
    });
    envio = await enviarMensaje(mime);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "No se ha podido enviar el email." }, { status: 502 });
  }

  const { error } = await supabase.from("envios_email").insert({
    documento_id: documentoId,
    cliente_id: doc.cliente_id,
    remitente: envio.remitente,
    destinatarios: para,
    asunto,
    adjuntos: [nombre],
    gmail_mensaje_id: envio.mensajeId,
  });
  // El email ya ha salido: si falla el registro, se avisa en el log pero no se da por fallido.
  if (error) console.error("Envío por email · historial:", error.message);

  revalidatePath(`/admin/documentos/${documentoId}`);
  if (doc.cliente_id) revalidatePath(`/admin/clientes/${doc.cliente_id}`);
  return NextResponse.json({ ok: true, remitente: envio.remitente, url: envio.url });
}
