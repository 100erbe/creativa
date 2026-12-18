import { NextResponse, type NextRequest } from "next/server";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { generarPdf } from "@/lib/pdf";
import { nombreArchivoEstadoCuenta, nombreArchivoFactura } from "@/lib/estado-cuenta-datos";
import { hoyEnEspana } from "@/lib/estado-cuenta";
import { exigirLimite } from "@/lib/limite-uso";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const TOKEN_HEX = /^[0-9a-f]{32}$/;

/**
 * Descarga en PDF el estado de cuenta (`?archivo=estado`) o una de las facturas incluidas
 * (`?archivo=<id>`) de un enlace público de reclamación válido.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!TOKEN_HEX.test(token)) return NextResponse.json({ error: "Enlace no válido" }, { status: 404 });

  const archivo = request.nextUrl.searchParams.get("archivo") ?? "estado";
  const admin = crearClienteAdmin();
  if (!admin) return NextResponse.json({ error: "Servicio no disponible" }, { status: 500 });

  const { data: enlace } = await admin
    .from("enlaces_reclamacion")
    .select("cliente_id, documentos, activo, expira_en")
    .eq("token", token)
    .maybeSingle();

  if (!enlace || !enlace.activo || new Date(enlace.expira_en).getTime() < Date.now()) {
    return NextResponse.json({ error: "Enlace caducado o no válido" }, { status: 404 });
  }

  // Cada PDF arranca un Chrome en el servidor (cuesta tiempo y dinero en Vercel): límite por enlace
  // para que un enlace filtrado no se pueda usar en bucle. 20 PDF por hora sobran para el cliente.
  try {
    await exigirLimite(`pdf-reclamacion:${token}`, 20, 3600, "Has descargado demasiados PDF seguidos. Espera un rato y vuelve a probar.");
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Demasiadas descargas." }, { status: 429 });
  }

  let ruta: string;
  let nombreArchivo: string;

  if (archivo === "estado") {
    const { data: cliente } = await admin
      .from("clientes")
      .select("razon_social")
      .eq("id", enlace.cliente_id)
      .maybeSingle();
    ruta = `/r/${token}?imprimir=1`;
    nombreArchivo = nombreArchivoEstadoCuenta(cliente?.razon_social ?? "Cliente", hoyEnEspana());
  } else {
    const docId = Number(archivo);
    if (!Number.isInteger(docId) || !(enlace.documentos ?? []).includes(docId)) {
      return NextResponse.json({ error: "Documento no incluido en este enlace" }, { status: 404 });
    }
    const { data: doc } = await admin
      .from("documentos")
      .select("tipo, numero_completo, cliente_razon_social, descripcion, campana, clientes(razon_social)")
      .eq("id", docId)
      .eq("cliente_id", enlace.cliente_id)
      .maybeSingle();
    if (!doc) return NextResponse.json({ error: "Documento no encontrado" }, { status: 404 });
    const cl = Array.isArray(doc.clientes) ? doc.clientes[0] : doc.clientes;
    ruta = `/r/${token}/documento/${docId}`;
    nombreArchivo = nombreArchivoFactura(
      doc.tipo,
      doc.numero_completo ?? String(docId),
      doc.cliente_razon_social ?? cl?.razon_social ?? "Cliente",
      [doc.campana, doc.descripcion].filter(Boolean).join(" · ") || null,
    );
  }

  try {
    const pdf = await generarPdf(request, ruta);
    const limpio = nombreArchivo.replace(/[\/:*?"<>|\r\n]+/g, "-");
    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`${limpio}.pdf`)}`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    console.error("Reclamación pública · PDF:", e);
    return NextResponse.json({ error: "No se ha podido generar el PDF" }, { status: 502 });
  }
}
