import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { articulosDeDocumento } from "@/lib/campanas/articulos";
import { resumirCobrosPendientes } from "@/lib/cobros-pendientes";
import { hoyEnEspana } from "@/lib/estado-cuenta";
import { PasoCliente } from "./paso-cliente";
import { PasoLineas, type ProductoCatalogo, type SituacionCliente } from "./paso-lineas";
import { PasoCampana } from "./paso-campana";
import type { TipoNuevoDocumento } from "./acciones";
import { esDocumentoEditable } from "@/lib/documentos";
import { ALCANCES_LINEA, alcancesDeProducto, type AlcanceLinea } from "@/lib/cambio-alcance";
import { esGeometriaZona, esTipoUbicacion, type TipoUbicacion } from "@/lib/mapa/zonas";

export const dynamic = "force-dynamic";

export default async function PaginaNuevoDocumento({
  searchParams,
}: {
  searchParams: Promise<{ documento?: string; paso?: string; tipo?: string; cliente?: string }>;
}) {
  const { documento, paso, tipo, cliente: clienteParam } = await searchParams;
  const supabase = await createClient();

  const cargarClientes = async () =>
    (
      await supabase
        .from("clientes")
        .select("id, razon_social, nombre_comercial, numero_documento, forma_pago_id, cuenta_cobro_id")
        .eq("activo", true)
        .order("razon_social")
    ).data ?? [];

  const cargarFormasPago = async () =>
    (
      await supabase
        .from("formas_pago")
        .select("id, nombre, por_defecto")
        .order("nombre")
    ).data ?? [];

  const cargarCuentas = async () =>
    (
      await supabase
        .from("cuentas_bancarias")
        .select("id, banco, iban, por_defecto, activa")
        .order("por_defecto", { ascending: false })
        .order("id")
    ).data ?? [];

  // Sin documento todavía → Paso 1: tipo + cliente.
  if (!documento) {
    const tipoInicial = (["presupuesto", "albaran", "factura"] as const).find((t) => t === tipo);
    const [clientes, formasPago, todasCuentas] = await Promise.all([
      cargarClientes(),
      cargarFormasPago(),
      cargarCuentas(),
    ]);
    return (
      <PasoCliente
        clientes={clientes}
        formasPago={formasPago}
        cuentas={todasCuentas.filter((c) => c.activa)}
        tipoInicial={tipoInicial as TipoNuevoDocumento}
        clienteInicialId={Number(clienteParam) || undefined}
      />
    );
  }

  const documentoId = Number(documento);
  const { data: doc } = await supabase
    .from("documentos")
    .select(
      "id, tipo, estado, numero_completo, desglosar_fab_inst, cliente_id, documento_origen_id, forma_pago_id, cuenta_cobro_id, suma_lineas, descuento_global_pct, descuento_global_importe, descuento_global_texto, importe_descuento, base_imponible, cuota_iva, total, campana_id, clientes(razon_social, nombre_comercial, descuento_habitual)",
    )
    .eq("id", documentoId)
    .maybeSingle();

  if (!doc) {
    return <p className="text-sm text-texto-peligro">No se ha encontrado el documento #{documentoId}.</p>;
  }
  if (!esDocumentoEditable(doc.tipo, doc.estado)) {
    return (
      <p className="text-sm text-texto-secundario">
        Este documento ya está emitido y no se puede editar.{" "}
        <a href={`/admin/documentos/${doc.id}`} className="font-medium text-texto-marca">
          Ver documento
        </a>
      </p>
    );
  }

  // Rectificativa: cliente y campaña son los de la factura rectificada, solo se editan las líneas.
  if (doc.tipo === "rectificativa" && (paso === "cliente" || paso === "campana")) {
    redirect(`/admin/documentos/nuevo?documento=${doc.id}`);
  }

  const cliente = Array.isArray(doc.clientes) ? doc.clientes[0] : doc.clientes;
  const cabecera = {
    id: doc.id,
    tipo: doc.tipo,
    estado: doc.estado,
    numero_completo: doc.numero_completo,
    desglosar_fab_inst: doc.desglosar_fab_inst,
    cliente_id: doc.cliente_id,
    cliente: cliente?.nombre_comercial || cliente?.razon_social || "Cliente",
    descuento_habitual: Number(cliente?.descuento_habitual ?? 0),
    suma_lineas: Number(doc.suma_lineas),
    descuento_global_pct: Number(doc.descuento_global_pct ?? 0),
    descuento_global_importe: doc.descuento_global_importe == null ? null : Number(doc.descuento_global_importe),
    descuento_global_texto: doc.descuento_global_texto,
    importe_descuento: Number(doc.importe_descuento ?? 0),
    base_imponible: Number(doc.base_imponible),
    cuota_iva: Number(doc.cuota_iva),
    total: Number(doc.total),
    campana_id: doc.campana_id,
  };

  // Paso 1 de nuevo: cambiar el cliente del borrador o presupuesto abierto.
  if (paso === "cliente") {
    const [clientes, formasPago, todasCuentas] = await Promise.all([
      cargarClientes(),
      cargarFormasPago(),
      cargarCuentas(),
    ]);
    const cuentasDisponibles = todasCuentas.filter((c) => c.activa || c.id === doc.cuenta_cobro_id);
    return (
      <PasoCliente
        clientes={clientes}
        formasPago={formasPago}
        cuentas={cuentasDisponibles}
        documento={{
          id: doc.id,
          tipo: doc.tipo,
          cliente_id: doc.cliente_id,
          forma_pago_id: doc.forma_pago_id,
          cuenta_cobro_id: doc.cuenta_cobro_id,
          // Un presupuesto ya emitido, una factura convertida o una versión conservan su tipo.
          tipoFijo:
            doc.estado !== "borrador" ||
            doc.documento_origen_id != null ||
            !["presupuesto", "albaran", "factura"].includes(doc.tipo),
        }}
      />
    );
  }

  // Paso 3: campaña (dónde y cómo se instala).
  if (paso === "campana") {
    const [{ data: campanas }, { data: puntos }, articulos] = await Promise.all([
      supabase
        .from("campanas")
        .select("id, nombre, fecha_inicio, fecha_fin, estado")
        .eq("cliente_id", doc.cliente_id)
        .neq("estado", "cancelada")
        .order("creado_en", { ascending: false }),
      doc.campana_id
        ? supabase
            .from("puntos_campana")
            .select(
              "id, nombre, tipo_soporte, linea_id, piezas, direccion, latitud, longitud, tipo_ubicacion, radio_metros, geometria, fecha_colocacion_prevista, fecha_retirada_prevista, estado, notas",
            )
            .eq("campana_id", doc.campana_id)
            .order("id")
        : Promise.resolve({ data: [] }),
      articulosDeDocumento(supabase, documentoId),
    ]);
    return (
      <PasoCampana
        documento={cabecera}
        campanas={campanas ?? []}
        articulos={articulos.map((a) => ({
          id: a.id,
          descripcion: a.descripcion,
          nombre: a.nombre,
          artista: a.artista,
          piezas: a.piezas,
          unidad: a.unidad,
        }))}
        puntos={(puntos ?? []).map((p) => ({
          ...p,
          piezas: p.piezas == null ? null : Number(p.piezas),
          latitud: Number(p.latitud),
          longitud: Number(p.longitud),
          tipo_ubicacion: esTipoUbicacion(p.tipo_ubicacion) ? p.tipo_ubicacion : ("punto" as TipoUbicacion),
          radio_metros: p.radio_metros == null ? null : Number(p.radio_metros),
          geometria: esGeometriaZona(p.geometria) ? p.geometria : null,
        }))}
      />
    );
  }

  // Paso 2: artículos.
  const [
    { data: lineas },
    { data: productos },
    { data: recientes },
    { data: categorias },
    { data: cobrosCliente },
    { data: metaDocsCliente },
  ] = await Promise.all([
    supabase
      .from("lineas_documento")
      .select(
        "id, producto_id, descripcion, artista, alcance, piezas, cantidad, unidad, precio_unitario, precio_fabricacion, precio_instalacion, recargo_acabados, descuento_pct, importe, coste_unitario, coste_fabricacion, coste_instalacion",
      )
      .eq("documento_id", documentoId)
      .order("orden"),
    supabase
      .from("productos")
      .select(
        "id, codigo, nombre, descripcion_factura, unidad_venta, admite_medida_libre, permite_fabricacion, permite_instalacion, precio_fabricacion, precio_instalacion, coste_fabricacion, coste_instalacion, pedido_minimo, iva_pct, categorias(id, nombre, orden), formatos(id, codigo, nombre, ancho_cm, alto_cm, precio_fabricacion, precio_instalacion, coste_fabricacion, alias, activo)",
      )
      .eq("activo", true)
      .order("nombre"),
    supabase
      .from("v_lineas_recientes_cliente")
      .select("producto_id, formato_id, alcance, ultimo_precio, ultimo_descuento, usado_en")
      .eq("cliente_id", doc.cliente_id)
      .order("usado_en", { ascending: false })
      .limit(6),
    supabase
      .from("categorias")
      .select("id, nombre, orden")
      .order("orden")
      .order("nombre"),
    supabase
      .from("v_estado_cobro")
      .select("id, tipo, fecha, fecha_vencimiento, total, cobrado, pendiente, estado_cobro")
      .eq("cliente_id", doc.cliente_id),
    supabase
      .from("documentos")
      .select("id, estado, documento_origen_id")
      .eq("cliente_id", doc.cliente_id)
      .in("tipo", ["factura", "rectificativa"])
      .neq("estado", "borrador"),
  ]);

  const hoy = new Date();
  const anioActual = Number(hoyEnEspana(hoy).slice(0, 4));
  const prefijoAnio = `${anioActual}-`;
  const resumenCobros = resumirCobrosPendientes(cobrosCliente ?? [], metaDocsCliente ?? [], hoy);
  const delAnio = resumenCobros.vigentes.filter((d) => d.fecha?.startsWith(prefijoAnio));
  const situacionCliente: SituacionCliente = {
    anio: anioActual,
    facturadoAnio: Math.round(delAnio.reduce((s, d) => s + Number(d.total ?? 0), 0) * 100) / 100,
    cobradoAnio: Math.round(delAnio.reduce((s, d) => s + Number(d.cobrado ?? 0), 0) * 100) / 100,
    pendiente: resumenCobros.totalPendiente,
    vencido: resumenCobros.sumaSaldo(resumenCobros.vencidas),
    facturasVencidas: resumenCobros.vencidas.length,
    maxDiasVencido: resumenCobros.vencidas.reduce((m, d) => Math.max(m, d.aging.diasVencido), 0),
    tieneCriticas90: resumenCobros.criticas90.length > 0,
  };

  const catalogo: ProductoCatalogo[] = (productos ?? [])
    .map((p) => {
      const cat = Array.isArray(p.categorias) ? p.categorias[0] : p.categorias;
      return {
        id: p.id,
        codigo: p.codigo,
        nombre: p.nombre,
        descripcionFactura: p.descripcion_factura,
        unidad: p.unidad_venta,
        medidaLibre: p.admite_medida_libre,
        fabricacion: p.permite_fabricacion,
        instalacion: p.permite_instalacion,
        precioFabricacion: p.precio_fabricacion == null ? null : Number(p.precio_fabricacion),
        precioInstalacion: p.precio_instalacion == null ? null : Number(p.precio_instalacion),
        costeFabricacion: p.coste_fabricacion == null ? null : Number(p.coste_fabricacion),
        costeInstalacion: p.coste_instalacion == null ? null : Number(p.coste_instalacion),
        pedidoMinimo: p.pedido_minimo == null ? null : Number(p.pedido_minimo),
        ivaPct: Number(p.iva_pct),
        categoriaId: cat?.id ?? null,
        categoria: cat?.nombre ?? "Otros",
        ordenCategoria: cat?.orden ?? 99,
        formatos: (p.formatos ?? [])
          .filter((f) => f.activo)
          .map((f) => ({
            id: f.id,
            codigo: f.codigo,
            nombre: f.nombre,
            ancho: f.ancho_cm == null ? null : Number(f.ancho_cm),
            alto: f.alto_cm == null ? null : Number(f.alto_cm),
            precioFabricacion: f.precio_fabricacion == null ? null : Number(f.precio_fabricacion),
            precioInstalacion: f.precio_instalacion == null ? null : Number(f.precio_instalacion),
            costeFabricacion: f.coste_fabricacion == null ? null : Number(f.coste_fabricacion),
            alias: f.alias ?? [],
          }))
          .sort((a, b) => (a.ancho ?? 99999) - (b.ancho ?? 99999) || a.nombre.localeCompare(b.nombre)),
      };
    })
    .sort((a, b) => a.ordenCategoria - b.ordenCategoria || a.nombre.localeCompare(b.nombre));

  // Tipos que admite cada línea: los del artículo del catálogo; una línea libre (o de un artículo inactivo) admite los tres.
  const porProducto = new Map(catalogo.map((p) => [p.id, p]));
  const alcancesLinea = (productoId: number | null): AlcanceLinea[] => {
    const p = productoId == null ? undefined : porProducto.get(productoId);
    return p ? alcancesDeProducto(p.fabricacion, p.instalacion) : ALCANCES_LINEA;
  };

  return (
    <PasoLineas
      documento={cabecera}
      situacionCliente={situacionCliente}
      lineas={(lineas ?? []).map((l) => ({
        id: l.id,
        alcances: alcancesLinea(l.producto_id),
        descripcion: l.descripcion,
        artista: l.artista,
        alcance: l.alcance,
        piezas: Number(l.piezas),
        cantidad: Number(l.cantidad),
        unidad: l.unidad,
        precio_unitario: Number(l.precio_unitario),
        precio_fabricacion: l.precio_fabricacion == null ? null : Number(l.precio_fabricacion),
        precio_instalacion: l.precio_instalacion == null ? null : Number(l.precio_instalacion),
        recargo_acabados: Number(l.recargo_acabados),
        descuento_pct: Number(l.descuento_pct),
        importe: Number(l.importe),
        coste_unitario: l.coste_unitario == null ? null : Number(l.coste_unitario),
        coste_fabricacion: l.coste_fabricacion == null ? null : Number(l.coste_fabricacion),
        coste_instalacion: l.coste_instalacion == null ? null : Number(l.coste_instalacion),
      }))}
      catalogo={catalogo}
      categorias={categorias ?? []}
      recientes={(recientes ?? []).flatMap((r) =>
        r.producto_id != null && r.alcance != null
          ? [
              {
                producto_id: r.producto_id,
                formato_id: r.formato_id,
                alcance: r.alcance,
                ultimo_precio: Number(r.ultimo_precio ?? 0),
                ultimo_descuento: Number(r.ultimo_descuento ?? 0),
              },
            ]
          : [],
      )}
    />
  );
}
