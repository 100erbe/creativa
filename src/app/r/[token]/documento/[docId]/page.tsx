import { notFound } from "next/navigation";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { HojaDocumento, type DatosHoja } from "@/components/admin/hoja-documento";
import { componerDireccionEnLineas } from "@/lib/direccion";
import { esAbono, esLiquidacionAbono, resolverCuentaCobro, textoLiquidacionAbono } from "@/lib/documentos";
import { etiquetaDocumentoIdentidad, LOGO_IMPRESION_PRINCIPAL, LOGO_IMPRESION_SECUNDARIO } from "@/lib/documento-impresion";

export const dynamic = "force-dynamic";

const TOKEN_HEX = /^[0-9a-f]{32}$/;

/**
 * Vista imprimible de una factura concreta accesible únicamente mediante un token válido
 * de `enlaces_reclamacion` que incluya dicho documento. Usada también por `/r/[token]/pdf`.
 */
export default async function PaginaDocumentoReclamacionPublica({
  params,
}: {
  params: Promise<{ token: string; docId: string }>;
}) {
  const { token, docId } = await params;
  const documentoId = Number(docId);
  if (!TOKEN_HEX.test(token) || !Number.isInteger(documentoId)) notFound();

  const admin = crearClienteAdmin();
  if (!admin) notFound();

  const { data: enlace } = await admin
    .from("enlaces_reclamacion")
    .select("cliente_id, documentos, activo, expira_en")
    .eq("token", token)
    .maybeSingle();

  if (
    !enlace ||
    !enlace.activo ||
    new Date(enlace.expira_en).getTime() < Date.now() ||
    !(enlace.documentos ?? []).includes(documentoId)
  ) {
    notFound();
  }

  const [{ data: doc }, { data: lineas }, { data: empresa }, { data: cuentasBancarias }] = await Promise.all([
    admin
      .from("documentos")
      .select(
        "*, clientes(razon_social, numero_documento, tipo_documento, direccion, codigo_postal, municipio, provincia, cuenta_cobro_id)",
      )
      .eq("id", documentoId)
      .eq("cliente_id", enlace.cliente_id)
      .maybeSingle(),
    admin
      .from("lineas_documento")
      .select(
        "id, descripcion, artista, alcance, unidad, piezas, cantidad, ancho_cm, alto_cm, precio_unitario, precio_fabricacion, precio_instalacion, recargo_acabados, descuento_pct, iva_pct, importe",
      )
      .eq("documento_id", documentoId)
      .order("orden"),
    admin.from("empresa").select("*").limit(1).maybeSingle(),
    admin
      .from("cuentas_bancarias")
      .select("id, banco, iban, por_defecto, activa")
      .order("por_defecto", { ascending: false })
      .order("id"),
  ]);

  if (!doc || doc.estado === "borrador") notFound();

  const origen = doc.documento_origen_id
    ? (
        await admin
          .from("documentos")
          .select("numero_completo, fecha")
          .eq("id", doc.documento_origen_id)
          .maybeSingle()
      ).data
    : null;

  const cliente = Array.isArray(doc.clientes) ? doc.clientes[0] : doc.clientes;
  const cuentaPago = resolverCuentaCobro({
    documentoCuentaId: doc.cuenta_cobro_id,
    documentoIban: doc.iban_cobro,
    clienteCuentaId: cliente?.cuenta_cobro_id,
    cuentas: cuentasBancarias ?? [],
  });
  const numeroDocumentoCliente = doc.cliente_documento ?? cliente?.numero_documento ?? null;

  const datos: DatosHoja = {
    tipo: doc.tipo,
    estado: doc.estado,
    numero: doc.numero_completo,
    fecha: doc.fecha,
    fechaOperacion: doc.fecha_operacion,
    fechaVencimiento: doc.fecha_vencimiento,
    validoHasta: doc.valido_hasta,
    desglosarFabInst: doc.desglosar_fab_inst,
    empresa: {
      nombreComercial: empresa?.nombre_comercial ?? null,
      razonSocial: empresa?.razon_social ?? null,
      nif: empresa?.nif ?? null,
      direccion: empresa
        ? componerDireccionEnLineas({
            direccion: empresa.direccion,
            codigoPostal: empresa.codigo_postal,
            municipio: empresa.municipio,
            provincia: empresa.provincia,
          })
        : "",
      telefonos: [
        empresa?.telefono ? `Tlf. ${empresa.telefono}` : null,
        empresa?.movil ? `Móvil ${empresa.movil}` : null,
      ]
        .filter(Boolean)
        .join(" · "),
      email: empresa?.email ?? null,
      lema: empresa?.lema ?? null,
      logoPrincipal: empresa?.logo_url || LOGO_IMPRESION_PRINCIPAL,
      logoSecundario: LOGO_IMPRESION_SECUNDARIO,
    },
    cliente: {
      razonSocial: doc.cliente_razon_social ?? cliente?.razon_social ?? "",
      documento: numeroDocumentoCliente
        ? etiquetaDocumentoIdentidad(cliente?.tipo_documento, numeroDocumentoCliente)
        : null,
      direccion: componerDireccionEnLineas({
        direccion: doc.cliente_direccion ?? cliente?.direccion,
        codigoPostal: doc.cliente_cp ?? cliente?.codigo_postal,
        municipio: doc.cliente_municipio ?? cliente?.municipio,
        provincia: doc.cliente_provincia ?? cliente?.provincia,
      }),
    },
    campana: doc.campana,
    descripcion: doc.descripcion,
    rectifica: origen ? { numero: origen.numero_completo, fecha: origen.fecha } : null,
    motivoRectificacion: doc.motivo_rectificacion,
    causaRectificacion: doc.causa_rectificacion,
    lineas: lineas ?? [],
    totales: {
      suma: Number(doc.suma_lineas),
      descuentoPct: Number(doc.descuento_global_pct),
      descuentoImporte: Number(doc.importe_descuento),
      descuentoTexto: doc.descuento_global_texto,
      descuentoFijo: doc.descuento_global_importe != null,
      base: Number(doc.base_imponible),
      cuota: Number(doc.cuota_iva),
      retencionPct: Number(doc.retencion_pct),
      retencionImporte: Number(doc.importe_retencion),
      total: Number(doc.total),
    },
    regimenIva: doc.regimen_iva,
    motivoExencion: doc.motivo_exencion,
    pago: { texto: doc.texto_forma_pago, banco: cuentaPago.banco, iban: cuentaPago.iban },
    liquidacion:
      esLiquidacionAbono(doc.liquidacion_abono) && esAbono(doc.tipo, doc.total)
        ? textoLiquidacionAbono(
            doc.liquidacion_abono,
            origen?.numero_completo,
            doc.liquidacion_abono === "reembolso" ? doc.fecha_vencimiento : null,
          )
        : null,
    notasCliente: doc.notas_cliente,
    pagada: null,
  };

  return (
    <div className="bg-documento-papel">
      <HojaDocumento d={datos} />
    </div>
  );
}
