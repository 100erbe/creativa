"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin } from "@/lib/supabase/exigir-admin";
import type { Database } from "@/lib/supabase/types";
import { soporteDe } from "@/lib/soporte";
import { esLineaInstalableEnCampana } from "@/lib/campanas/articulos";
import { siguienteNombrePunto } from "@/lib/campanas/nombre-punto";
import {
  COLUMNAS_PUNTO_CREADO,
  avisarCambiosPunto,
  cambiosPunto,
  eliminarPuntoSinTrabajar,
  puntoCreado,
  radioActualizable,
  redondearCoordenada,
  sincronizarFechaAgenda,
  ubicacionValidada,
} from "@/lib/campanas/puntos";
import {
  type GeometriaZona,
  type TipoUbicacion,
} from "@/lib/mapa/zonas";
import { accion, desenvolver } from "@/lib/accion";
import { ETIQUETA_ALCANCE, cuentaCobroPorDefecto, esDocumentoEditable, formaPagoPorDefecto } from "@/lib/documentos";
import { ALCANCES_LINEA, calcularCambioAlcance, type TarifaPartes } from "@/lib/cambio-alcance";
import { guardarProducto } from "../../catalogo/acciones";

type Alcance = Database["public"]["Enums"]["alcance_servicio"];
type TipoSoporte = Database["public"]["Enums"]["tipo_soporte"];
export type TipoNuevoDocumento = "presupuesto" | "albaran" | "factura";

const TIPOS_PERMITIDOS: TipoNuevoDocumento[] = ["presupuesto", "albaran", "factura"];
const UNIDADES_LIBRES = ["ud", "m2", "ml", "millar", "mes", "servicio", "km"];
const IVAS_PERMITIDOS = [0, 4, 10, 21];

function refrescar(documentoId?: number) {
  revalidatePath("/admin/documentos/nuevo");
  revalidatePath("/admin/documentos");
  if (documentoId) revalidatePath(`/admin/documentos/${documentoId}`);
}

/**
 * Condiciones del cliente que el documento hereda (IVA, forma de pago y cuenta).
 * Forma de pago: la de la ficha del cliente o, si no tiene, la forma de pago por defecto.
 */
async function condicionesCliente(supabase: Awaited<ReturnType<typeof createClient>>, clienteId: number) {
  const [{ data: c, error }, { data: cuentas }, { data: formas }] = await Promise.all([
    supabase
      .from("clientes")
      .select("regimen_iva, motivo_exencion, forma_pago_id, cuenta_cobro_id")
      .eq("id", clienteId)
      .single(),
    supabase
      .from("cuentas_bancarias")
      .select("id, banco, iban, por_defecto, activa")
      .eq("activa", true)
      .order("por_defecto", { ascending: false })
      .order("id"),
    supabase.from("formas_pago").select("id, por_defecto"),
  ]);
  if (error || !c) throw new Error("No se ha encontrado el cliente.");
  const cuentaDefecto = cuentaCobroPorDefecto(cuentas ?? [], c.cuenta_cobro_id);
  return {
    regimen_iva: c.regimen_iva,
    motivo_exencion: c.motivo_exencion,
    forma_pago_id: formaPagoPorDefecto(formas ?? [], c.forma_pago_id),
    cuenta_cobro_id: cuentaDefecto?.id ?? c.cuenta_cobro_id,
  };
}

/** Comprueba que la forma de pago elegida existe en el catálogo. */
async function validarFormaPago(supabase: Awaited<ReturnType<typeof createClient>>, formaPagoId: number) {
  if (!Number.isInteger(formaPagoId) || formaPagoId <= 0) {
    throw new Error("Forma de pago no válida.");
  }
  const { data } = await supabase.from("formas_pago").select("id").eq("id", formaPagoId).maybeSingle();
  if (!data) throw new Error("La forma de pago elegida no existe.");
  return data.id;
}

/** Comprueba que la cuenta bancaria elegida existe. */
async function validarCuentaCobro(supabase: Awaited<ReturnType<typeof createClient>>, cuentaCobroId: number) {
  if (!Number.isInteger(cuentaCobroId) || cuentaCobroId <= 0) {
    throw new Error("Cuenta bancaria no válida.");
  }
  const { data } = await supabase.from("cuentas_bancarias").select("id").eq("id", cuentaCobroId).maybeSingle();
  if (!data) throw new Error("La cuenta bancaria elegida no existe.");
  return data.id;
}

/** Paso 1 → 2: crea el borrador del tipo elegido con la serie por defecto. */
export const crearBorrador = accion(
  async (
    clienteId: number,
    tipo: TipoNuevoDocumento = "presupuesto",
    formaPagoId?: number | null,
    cuentaCobroId?: number | null,
  ) => {
    await exigirAdmin();
    if (!TIPOS_PERMITIDOS.includes(tipo)) throw new Error("Tipo de documento no válido.");
    const supabase = await createClient();

    const { data: serie, error: errorSerie } = await supabase
      .from("series")
      .select("id")
      .eq("tipo", tipo)
      .eq("por_defecto", true)
      .single();
    if (errorSerie || !serie) {
      throw new Error(`No hay una serie por defecto configurada para ${tipo}.`);
    }

    const condiciones = await condicionesCliente(supabase, clienteId);
    const formaPagoFinal = formaPagoId ?? condiciones.forma_pago_id;
    if (formaPagoFinal != null) {
      await validarFormaPago(supabase, formaPagoFinal);
    }
    const cuentaCobroFinal = cuentaCobroId ?? condiciones.cuenta_cobro_id;
    if (cuentaCobroFinal != null) {
      await validarCuentaCobro(supabase, cuentaCobroFinal);
    }

    const { data, error } = await supabase
      .from("documentos")
      .insert({
        tipo,
        serie_id: serie.id,
        cliente_id: clienteId,
        ...condiciones,
        forma_pago_id: formaPagoFinal,
        cuenta_cobro_id: cuentaCobroFinal,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    refrescar();
    return data.id as number;
  },
);

/**
 * Cambia el tipo de un borrador (presupuesto ↔ albarán ↔ factura) manteniendo líneas y cliente.
 * Es seguro porque el número se asigna al emitir. No vale para documentos que vienen de otro
 * (una factura convertida o una versión de presupuesto), que deben conservar su tipo.
 */
export const cambiarTipo = accion(
  async (
    documentoId: number,
    tipo: TipoNuevoDocumento,
    formaPagoId?: number | null,
    cuentaCobroId?: number | null,
  ) => {
    await exigirAdmin();
    if (!TIPOS_PERMITIDOS.includes(tipo)) throw new Error("Tipo de documento no válido.");
    const supabase = await createClient();

    const { data: doc } = await supabase
      .from("documentos")
      .select("tipo, estado, documento_origen_id, forma_pago_id, cuenta_cobro_id")
      .eq("id", documentoId)
      .maybeSingle();
    if (!doc) throw new Error("No se ha encontrado el documento.");
    if (doc.tipo === tipo) return;
    if (doc.estado !== "borrador") throw new Error("Solo se puede cambiar el tipo de un borrador.");
    if (doc.documento_origen_id) {
      throw new Error("Este documento viene de otro (conversión o versión) y no puede cambiar de tipo.");
    }
    if (!(TIPOS_PERMITIDOS as string[]).includes(doc.tipo)) {
      throw new Error("Este tipo de documento no se puede cambiar.");
    }

    const formaPagoFinal = formaPagoId !== undefined ? formaPagoId : doc.forma_pago_id;
    if (formaPagoFinal != null) {
      await validarFormaPago(supabase, formaPagoFinal);
    }
    const cuentaCobroFinal = cuentaCobroId !== undefined ? cuentaCobroId : doc.cuenta_cobro_id;
    if (cuentaCobroFinal != null) {
      await validarCuentaCobro(supabase, cuentaCobroFinal);
    }

    const { data: serie } = await supabase
      .from("series")
      .select("id")
      .eq("tipo", tipo)
      .eq("por_defecto", true)
      .maybeSingle();
    if (!serie) throw new Error(`No hay una serie por defecto configurada para ${tipo}.`);

    const cambioFormaPago = formaPagoFinal !== doc.forma_pago_id;
    const cambioCuentaCobro = cuentaCobroFinal !== doc.cuenta_cobro_id;
    const { error } = await supabase
      .from("documentos")
      .update({
        tipo,
        serie_id: serie.id,
        ...(cambioFormaPago ? { forma_pago_id: formaPagoFinal, texto_forma_pago: null, plazo_dias: null } : {}),
        ...(cambioCuentaCobro ? { cuenta_cobro_id: cuentaCobroFinal, iban_cobro: null } : {}),
        // Un presupuesto tiene «válido hasta»; los demás, vencimiento: se limpia lo que ya no aplica.
        ...(tipo === "presupuesto" ? { fecha_vencimiento: null, plazo_dias: null } : { valido_hasta: null }),
      })
      .eq("id", documentoId)
      .eq("estado", "borrador");
    if (error) throw new Error(error.message);
    refrescar(documentoId);
  },
);

/** "Cambiar" cliente de un borrador o presupuesto abierto (mantiene las líneas). */
export const cambiarCliente = accion(
  async (
    documentoId: number,
    clienteId: number,
    formaPagoId?: number | null,
    cuentaCobroId?: number | null,
  ) => {
    await exigirAdmin();
    const supabase = await createClient();

    const { data: doc } = await supabase
      .from("documentos")
      .select("tipo, estado, forma_pago_id, cuenta_cobro_id")
      .eq("id", documentoId)
      .maybeSingle();
    if (!doc) throw new Error("No se ha encontrado el documento.");
    if (!esDocumentoEditable(doc.tipo, doc.estado)) {
      throw new Error("Solo se puede cambiar el cliente de un borrador o presupuesto abierto.");
    }

    const condiciones = await condicionesCliente(supabase, clienteId);
    const formaPagoFinal =
      formaPagoId !== undefined
        ? formaPagoId
        : (condiciones.forma_pago_id ?? (doc.tipo === "factura" ? doc.forma_pago_id : null));
    if (formaPagoFinal != null) {
      await validarFormaPago(supabase, formaPagoFinal);
    }
    const cuentaCobroFinal =
      cuentaCobroId !== undefined ? cuentaCobroId : (condiciones.cuenta_cobro_id ?? doc.cuenta_cobro_id);
    if (cuentaCobroFinal != null) {
      await validarCuentaCobro(supabase, cuentaCobroFinal);
    }

    let snapshotCliente: Record<string, string | null> = {};
    if (doc.estado !== "borrador") {
      const { data: c } = await supabase
        .from("clientes")
        .select("razon_social, numero_documento, direccion, codigo_postal, municipio, provincia, pais")
        .eq("id", clienteId)
        .single();
      if (c) {
        snapshotCliente = {
          cliente_razon_social: c.razon_social,
          cliente_documento: c.numero_documento,
          cliente_direccion: c.direccion,
          cliente_cp: c.codigo_postal,
          cliente_municipio: c.municipio,
          cliente_provincia: c.provincia,
          cliente_pais: c.pais,
        };
      }
    }

    const cambioFormaPago = formaPagoFinal !== doc.forma_pago_id;
    const cambioCuentaCobro = cuentaCobroFinal !== doc.cuenta_cobro_id;
    let ibanActualizado: string | null | undefined = cambioCuentaCobro ? null : undefined;
    if (doc.estado !== "borrador" && cambioCuentaCobro && cuentaCobroFinal != null) {
      const { data: cb } = await supabase.from("cuentas_bancarias").select("iban").eq("id", cuentaCobroFinal).maybeSingle();
      ibanActualizado = cb?.iban ?? null;
    }

    const { error } = await supabase
      .from("documentos")
      .update({
        cliente_id: clienteId,
        ...condiciones,
        ...snapshotCliente,
        forma_pago_id: formaPagoFinal,
        cuenta_cobro_id: cuentaCobroFinal,
        ...(cambioFormaPago ? { texto_forma_pago: null, plazo_dias: null } : {}),
        ...(ibanActualizado !== undefined ? { iban_cobro: ibanActualizado } : {}),
      })
      .eq("id", documentoId);
    if (error) throw new Error(error.message);
    refrescar(documentoId);
  },
);

/** Actualiza la forma de pago de un borrador o presupuesto abierto desde el paso 1. */
export const actualizarFormaPagoBorrador = accion(async (documentoId: number, formaPagoId: number | null) => {
  await exigirAdmin();
  const supabase = await createClient();
  const validada = formaPagoId != null ? await validarFormaPago(supabase, formaPagoId) : null;

  const { data: doc } = await supabase
    .from("documentos")
    .select("tipo, estado, forma_pago_id")
    .eq("id", documentoId)
    .maybeSingle();
  if (!doc) throw new Error("No se ha encontrado el documento.");
  if (!esDocumentoEditable(doc.tipo, doc.estado)) throw new Error("Solo se puede editar un borrador o presupuesto abierto.");
  if (doc.forma_pago_id === validada) return;

  const { error } = await supabase
    .from("documentos")
    .update({ forma_pago_id: validada, texto_forma_pago: null, plazo_dias: null })
    .eq("id", documentoId);
  if (error) throw new Error(error.message);
  refrescar(documentoId);
});

/** Actualiza la cuenta bancaria de cobro de un borrador o presupuesto abierto desde el paso 1. */
export const actualizarCuentaCobroBorrador = accion(async (documentoId: number, cuentaCobroId: number | null) => {
  await exigirAdmin();
  const supabase = await createClient();
  const validada = cuentaCobroId != null ? await validarCuentaCobro(supabase, cuentaCobroId) : null;

  const { data: doc } = await supabase
    .from("documentos")
    .select("tipo, estado, cuenta_cobro_id")
    .eq("id", documentoId)
    .maybeSingle();
  if (!doc) throw new Error("No se ha encontrado el documento.");
  if (!esDocumentoEditable(doc.tipo, doc.estado)) throw new Error("Solo se puede editar un borrador o presupuesto abierto.");
  if (doc.cuenta_cobro_id === validada) return;

  let iban: string | null = null;
  if (doc.estado !== "borrador" && validada != null) {
    const { data: cb } = await supabase.from("cuentas_bancarias").select("iban").eq("id", validada).maybeSingle();
    iban = cb?.iban ?? null;
  }

  const { error } = await supabase
    .from("documentos")
    .update({ cuenta_cobro_id: validada, iban_cobro: iban })
    .eq("id", documentoId);
  if (error) throw new Error(error.message);
  refrescar(documentoId);
});

type ArgsLinea = {
  productoId: number;
  formatoId: number | null;
  alcance: Alcance;
  piezas: number;
  anchoCm?: number | null;
  altoCm?: number | null;
};

/** Precio de tarifa (cliente > tipo de cliente > volumen > formato > producto), incluyendo desglose fab/inst. */
export const previsualizarPrecio = accion(async (args: ArgsLinea & { clienteId: number }) => {
  await exigirAdmin();
  const supabase = await createClient();
  const comun = {
    p_producto: args.productoId,
    p_formato: args.formatoId,
    p_cliente: args.clienteId,
    p_piezas: args.piezas,
    p_ancho_cm: args.anchoCm ?? null,
    p_alto_cm: args.altoCm ?? null,
  };
  if (args.alcance === "fabricacion_instalacion") {
    const [resTotal, resFab, resInst] = await Promise.all([
      supabase.rpc("previsualizar_precio", { ...comun, p_alcance: "fabricacion_instalacion" }),
      supabase.rpc("previsualizar_precio", { ...comun, p_alcance: "fabricacion" }),
      supabase.rpc("previsualizar_precio", { ...comun, p_alcance: "instalacion" }),
    ]);
    if (resTotal.error) throw new Error(resTotal.error.message);
    const fila = resTotal.data?.[0];
    return {
      precio: Number(fila?.precio ?? 0),
      cantidad: Number(fila?.cantidad ?? args.piezas),
      precioFabricacion: Number(resFab.data?.[0]?.precio ?? 0),
      precioInstalacion: Number(resInst.data?.[0]?.precio ?? 0),
    };
  }
  const { data, error } = await supabase.rpc("previsualizar_precio", { ...comun, p_alcance: args.alcance });
  if (error) throw new Error(error.message);
  const fila = data?.[0];
  const precio = Number(fila?.precio ?? 0);
  return {
    precio,
    cantidad: Number(fila?.cantidad ?? args.piezas),
    precioFabricacion: args.alcance === "fabricacion" ? precio : null,
    precioInstalacion: args.alcance === "instalacion" ? precio : null,
  };
});

/**
 * Añade una línea del catálogo. Si `precio` es null se usa la tarifa;
 * si el admin lo ha cambiado a mano se guarda el precio escrito (y opcionalmente el desglose fab/inst).
 */
export const anadirLinea = accion(async (
  documentoId: number,
  args: ArgsLinea & {
    precio: number | null;
    precioFabricacion?: number | null;
    precioInstalacion?: number | null;
    descuento: number;
    descripcion?: string;
    artista?: string;
    /** undefined = el coste del catálogo (lo copia la BD); número o null = escrito a mano. */
    coste?: number | null;
    costeFabricacion?: number | null;
    costeInstalacion?: number | null;
  },
) => {
  await exigirAdmin();
  validarNumeros(args.piezas, args.precio, args.descuento);
  validarNumeros(undefined, args.precioFabricacion ?? null, undefined);
  validarNumeros(undefined, args.precioInstalacion ?? null, undefined);
  validarCoste(args.coste);
  validarCoste(args.costeFabricacion);
  validarCoste(args.costeInstalacion);
  const supabase = await createClient();
  const { data: lineaId, error } = await supabase.rpc("anadir_linea", {
    p_documento: documentoId,
    p_producto: args.productoId,
    p_formato: args.formatoId,
    p_alcance: args.alcance,
    p_piezas: args.piezas,
    p_ancho_cm: args.anchoCm ?? null,
    p_alto_cm: args.altoCm ?? null,
    p_precio: args.precio,
    p_descuento: args.descuento,
    p_descripcion: args.descripcion?.trim() || null,
    p_artista: args.artista?.trim() || null,
  });
  if (error) throw new Error(error.message);

  if (lineaId != null) {
    const extra: Database["public"]["Tables"]["lineas_documento"]["Update"] = {};
    if (args.precioFabricacion !== undefined) extra.precio_fabricacion = args.precioFabricacion;
    if (args.precioInstalacion !== undefined) extra.precio_instalacion = args.precioInstalacion;
    if (args.coste !== undefined) extra.coste_unitario = args.coste;
    if (args.costeFabricacion !== undefined) extra.coste_fabricacion = args.costeFabricacion;
    if (args.costeInstalacion !== undefined) extra.coste_instalacion = args.costeInstalacion;
    if (Object.keys(extra).length > 0) {
      const { error: errorExtra } = await supabase
        .from("lineas_documento")
        .update(extra)
        .eq("id", lineaId)
        .eq("documento_id", documentoId);
      if (errorExtra) throw new Error(errorExtra.message);
    }
  }
  refrescar(documentoId);
});

/** Concepto que no está en el catálogo (un desplazamiento, un trabajo suelto…): sin tarifa, con precio manual (y opción de guardarlo en el catálogo). */
export const anadirLineaLibre = accion(
  async (
    documentoId: number,
    args: {
      descripcion: string;
      artista?: string;
      unidad: string;
      piezas: number;
      precio: number;
      descuento: number;
      iva: number;
      /** Coste interno € por unidad (null o undefined = sin coste). */
      coste?: number | null;
      guardarEnCatalogo?: boolean;
      categoriaId?: number;
      alcanceCatalogo?: Alcance;
    },
  ) => {
    await exigirAdmin();
    const descripcion = args.descripcion.trim();
    if (!descripcion) throw new Error("Escribe el concepto.");
    if (!UNIDADES_LIBRES.includes(args.unidad)) throw new Error("Unidad no válida.");
    if (!IVAS_PERMITIDOS.includes(args.iva)) throw new Error("IVA no válido.");
    validarNumeros(args.piezas, args.precio, args.descuento);
    if (!Number.isFinite(args.precio)) throw new Error("Indica el precio.");
    validarCoste(args.coste);
    const coste = args.coste ?? null;
    if (args.guardarEnCatalogo && (!args.categoriaId || !Number.isInteger(args.categoriaId) || args.categoriaId <= 0)) {
      throw new Error("Elige una categoría para guardar el artículo en el catálogo.");
    }
    const supabase = await createClient();

    const { data: doc } = await supabase.from("documentos").select("tipo, estado").eq("id", documentoId).maybeSingle();
    if (!doc) throw new Error("No se ha encontrado el documento.");
    if (!esDocumentoEditable(doc.tipo, doc.estado)) {
      throw new Error("Solo se pueden añadir líneas a un borrador o presupuesto abierto.");
    }

    if (args.guardarEnCatalogo && args.categoriaId) {
      const alcance: Alcance =
        args.alcanceCatalogo && ["fabricacion", "instalacion", "fabricacion_instalacion"].includes(args.alcanceCatalogo)
          ? args.alcanceCatalogo
          : "fabricacion_instalacion";

      const nuevoProductoId = await desenvolver(
        guardarProducto(null, {
          categoriaId: args.categoriaId,
          nombre: descripcion,
          unidadVenta: args.unidad,
          admiteMedidaLibre: false,
          permiteFabricacion: alcance !== "instalacion",
          permiteInstalacion: alcance !== "fabricacion",
          precioFabricacion: alcance === "instalacion" ? null : args.precio,
          precioInstalacion: alcance === "instalacion" ? args.precio : null,
          // El coste va a la misma parte que el precio («ambos»: todo en fabricación, instalación 0).
          costeFabricacion: alcance === "instalacion" ? null : coste,
          costeInstalacion: alcance === "instalacion" ? coste : alcance === "fabricacion_instalacion" && coste != null ? 0 : null,
          pedidoMinimo: null,
          ivaPct: args.iva,
          activo: true,
        }),
      );

      const { data: lineaId, error: errorRpc } = await supabase.rpc("anadir_linea", {
        p_documento: documentoId,
        p_producto: nuevoProductoId,
        p_formato: null,
        p_alcance: alcance,
        p_piezas: args.piezas,
        p_ancho_cm: null,
        p_alto_cm: null,
        p_precio: args.precio,
        p_descuento: args.descuento,
        p_descripcion: descripcion,
        p_artista: args.artista?.trim() || null,
      });
      if (errorRpc) throw new Error(errorRpc.message);
      if (lineaId != null) {
        // El coste escrito manda sobre el que la BD ha copiado del catálogo recién creado.
        const { error: errorCoste } = await supabase
          .from("lineas_documento")
          .update({ coste_unitario: coste })
          .eq("id", lineaId)
          .eq("documento_id", documentoId);
        if (errorCoste) throw new Error(errorCoste.message);
      }
      refrescar(documentoId);
      return;
    }

    const { data: ultima } = await supabase
      .from("lineas_documento")
      .select("orden")
      .eq("documento_id", documentoId)
      .order("orden", { ascending: false })
      .limit(1)
      .maybeSingle();

    const { error } = await supabase.from("lineas_documento").insert({
      documento_id: documentoId,
      orden: (ultima?.orden ?? 0) + 1,
      descripcion,
      artista: args.artista?.trim() || null,
      unidad: args.unidad as Database["public"]["Enums"]["unidad_venta"],
      piezas: args.piezas,
      precio_unitario: args.precio,
      descuento_pct: args.descuento,
      iva_pct: args.iva,
      coste_unitario: coste,
    });
    if (error) throw new Error(error.message);
    refrescar(documentoId);
  },
);

/** Edición en la tabla de líneas: cantidad, precio unitario (o desglose fab/inst), descuento, coste y concepto. */
export const actualizarLinea = accion(async (
  documentoId: number,
  lineaId: number,
  cambios: {
    piezas?: number;
    precio_unitario?: number;
    precio_fabricacion?: number | null;
    precio_instalacion?: number | null;
    descuento_pct?: number;
    descripcion?: string;
    artista?: string | null;
    /** Coste interno € por unidad (null = sin coste). */
    coste_unitario?: number | null;
    coste_fabricacion?: number | null;
    coste_instalacion?: number | null;
  },
) => {
  await exigirAdmin();
  validarNumeros(cambios.piezas, cambios.precio_unitario, cambios.descuento_pct);
  validarNumeros(undefined, cambios.precio_fabricacion ?? null, undefined);
  validarNumeros(undefined, cambios.precio_instalacion ?? null, undefined);
  validarCoste(cambios.coste_unitario);
  validarCoste(cambios.coste_fabricacion);
  validarCoste(cambios.coste_instalacion);
  if (cambios.descripcion !== undefined && !cambios.descripcion.trim()) {
    throw new Error("El concepto no puede quedar vacío.");
  }
  const supabase = await createClient();
  const payload = { ...cambios };
  if (payload.artista !== undefined) {
    payload.artista = payload.artista?.trim() || null;
  }
  // Si se editan precio_fabricacion o precio_instalacion, mantener precio_unitario = fab + inst.
  if (
    (payload.precio_fabricacion !== undefined || payload.precio_instalacion !== undefined) &&
    payload.precio_unitario === undefined
  ) {
    const { data: actual } = await supabase
      .from("lineas_documento")
      .select("precio_fabricacion, precio_instalacion")
      .eq("id", lineaId)
      .eq("documento_id", documentoId)
      .maybeSingle();
    const fab = payload.precio_fabricacion !== undefined ? payload.precio_fabricacion : (actual?.precio_fabricacion ?? 0);
    const inst = payload.precio_instalacion !== undefined ? payload.precio_instalacion : (actual?.precio_instalacion ?? 0);
    payload.precio_unitario = Math.round(((fab ?? 0) + (inst ?? 0)) * 10000) / 10000;
  }
  // Si se editan coste_fabricacion o coste_instalacion, sincronizar coste_unitario.
  if (
    (payload.coste_fabricacion !== undefined || payload.coste_instalacion !== undefined) &&
    payload.coste_unitario === undefined
  ) {
    const { data: actual } = await supabase
      .from("lineas_documento")
      .select("coste_fabricacion, coste_instalacion")
      .eq("id", lineaId)
      .eq("documento_id", documentoId)
      .maybeSingle();
    const cFab = payload.coste_fabricacion !== undefined ? payload.coste_fabricacion : (actual?.coste_fabricacion ?? null);
    const cInst = payload.coste_instalacion !== undefined ? payload.coste_instalacion : (actual?.coste_instalacion ?? null);
    payload.coste_unitario =
      cFab == null && cInst == null ? null : Math.round(((cFab ?? 0) + (cInst ?? 0)) * 10000) / 10000;
  }

  const { error } = await supabase
    .from("lineas_documento")
    .update(payload)
    .eq("id", lineaId)
    .eq("documento_id", documentoId);
  if (error) throw new Error(error.message);
  refrescar(documentoId);
});

/**
 * Cambia el alcance (Fabricación / Instalación / Fabr. & Instal.) de una línea de un documento editable.
 * Los precios y costes se reajustan con `calcularCambioAlcance` (la parte que falta sale de la tarifa).
 */
export const cambiarAlcanceLinea = accion(async (documentoId: number, lineaId: number, alcance: Alcance) => {
  await exigirAdmin();
  if (!ALCANCES_LINEA.includes(alcance)) throw new Error("Tipo de línea no válido.");
  const supabase = await createClient();

  const { data: doc } = await supabase
    .from("documentos")
    .select("tipo, estado, cliente_id")
    .eq("id", documentoId)
    .maybeSingle();
  if (!doc) throw new Error("No se ha encontrado el documento.");
  if (!esDocumentoEditable(doc.tipo, doc.estado)) {
    throw new Error("Solo se pueden modificar líneas de un borrador o presupuesto abierto.");
  }

  const { data: linea } = await supabase
    .from("lineas_documento")
    .select(
      "alcance, producto_id, formato_id, cantidad, precio_unitario, precio_fabricacion, precio_instalacion, coste_unitario, coste_fabricacion, coste_instalacion",
    )
    .eq("id", lineaId)
    .eq("documento_id", documentoId)
    .maybeSingle();
  if (!linea) throw new Error("No se ha encontrado la línea.");
  if (linea.alcance === alcance) return;

  const tarifa: TarifaPartes = {
    precioFabricacion: null,
    precioInstalacion: null,
    costeFabricacion: null,
    costeInstalacion: null,
  };

  if (linea.producto_id != null) {
    const productoId = linea.producto_id;
    const { data: producto } = await supabase
      .from("productos")
      .select("permite_fabricacion, permite_instalacion")
      .eq("id", productoId)
      .maybeSingle();
    if (producto) {
      const conFab = alcance !== "instalacion";
      const conInst = alcance !== "fabricacion";
      if ((conFab && !producto.permite_fabricacion) || (conInst && !producto.permite_instalacion)) {
        throw new Error(`Este artículo no admite «${ETIQUETA_ALCANCE[alcance] ?? alcance}».`);
      }
    }
    // p_formato admite null en la BD aunque los tipos generados digan number.
    const formato = linea.formato_id as number;
    const precioDe = (parte: "fabricacion" | "instalacion") =>
      supabase.rpc("precio_unitario", {
        p_producto: productoId,
        p_formato: formato,
        p_cliente: doc.cliente_id,
        p_cantidad: Number(linea.cantidad),
        p_alcance: parte,
      });
    const costeDe = (parte: "fabricacion" | "instalacion") =>
      supabase.rpc("coste_unitario_catalogo", { p_producto: productoId, p_formato: formato, p_alcance: parte });
    const [pFab, pInst, cFab, cInst] = await Promise.all([
      precioDe("fabricacion"),
      precioDe("instalacion"),
      costeDe("fabricacion"),
      costeDe("instalacion"),
    ]);
    const n = (v: unknown) => (v == null ? null : Number(v));
    tarifa.precioFabricacion = pFab.error ? null : n(pFab.data);
    tarifa.precioInstalacion = pInst.error ? null : n(pInst.data);
    tarifa.costeFabricacion = cFab.error ? null : n(cFab.data);
    tarifa.costeInstalacion = cInst.error ? null : n(cInst.data);
  }

  const num = (v: number | null) => (v == null ? null : Number(v));
  const cambios = calcularCambioAlcance(
    {
      alcance: linea.alcance,
      precio_unitario: Number(linea.precio_unitario),
      precio_fabricacion: num(linea.precio_fabricacion),
      precio_instalacion: num(linea.precio_instalacion),
      coste_unitario: num(linea.coste_unitario),
      coste_fabricacion: num(linea.coste_fabricacion),
      coste_instalacion: num(linea.coste_instalacion),
    },
    alcance,
    tarifa,
  );

  const { error } = await supabase
    .from("lineas_documento")
    .update(cambios)
    .eq("id", lineaId)
    .eq("documento_id", documentoId);
  if (error) throw new Error(error.message);
  refrescar(documentoId);
});

function validarCoste(coste?: number | null) {
  if (coste != null && (!Number.isFinite(coste) || coste < 0)) {
    throw new Error("El coste no es válido.");
  }
}

function validarNumeros(piezas?: number, precio?: number | null, descuento?: number) {
  if (piezas !== undefined && (!Number.isFinite(piezas) || piezas === 0)) {
    throw new Error("La cantidad no puede ser 0.");
  }
  if (precio != null && (!Number.isFinite(precio) || precio < 0)) {
    throw new Error("El precio no es válido.");
  }
  if (descuento !== undefined && (!Number.isFinite(descuento) || descuento < 0 || descuento > 100)) {
    throw new Error("El descuento va de 0 a 100 %.");
  }
}

export const eliminarLinea = accion(async (documentoId: number, lineaId: number) => {
  await exigirAdmin();
  const supabase = await createClient();
  const { error } = await supabase
    .from("lineas_documento")
    .delete()
    .eq("id", lineaId)
    .eq("documento_id", documentoId);
  if (error) throw new Error(error.message);
  refrescar(documentoId);
});

// ---------------------------------------------------------------------
//  Paso 3 · Campaña: dónde y cómo se instala la publicidad
// ---------------------------------------------------------------------

/** Enlaza el documento con una campaña existente del cliente (o la desenlaza con null). */
export const vincularCampana = accion(async (documentoId: number, campanaId: number | null) => {
  await exigirAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("documentos").update({ campana_id: campanaId }).eq("id", documentoId);
  if (error) throw new Error(error.message);
  if (campanaId) {
    // Si la campaña aún no tenía documento de referencia, se queda con este.
    await supabase.from("campanas").update({ documento_id: documentoId }).eq("id", campanaId).is("documento_id", null);
  }
  refrescar(documentoId);
});

export const crearCampana = accion(async (
  documentoId: number,
  datos: { nombre: string; fecha_inicio?: string; fecha_fin?: string; descripcion?: string },
) => {
  const admin = await exigirAdmin();
  const nombre = datos.nombre.trim();
  if (!nombre) throw new Error("La campaña necesita un nombre.");
  if (datos.fecha_inicio && datos.fecha_fin && datos.fecha_fin < datos.fecha_inicio) {
    throw new Error("La fecha de fin es anterior a la de inicio.");
  }
  const supabase = await createClient();
  const { data: doc } = await supabase.from("documentos").select("cliente_id").eq("id", documentoId).single();
  if (!doc) throw new Error("No se ha encontrado el documento.");

  const { data, error } = await supabase
    .from("campanas")
    .insert({
      nombre,
      cliente_id: doc.cliente_id,
      documento_id: documentoId,
      fecha_inicio: datos.fecha_inicio || null,
      fecha_fin: datos.fecha_fin || null,
      descripcion: datos.descripcion?.trim() || null,
      creado_por: admin.id,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);

  await supabase.from("documentos").update({ campana: nombre, campana_id: data.id }).eq("id", documentoId);
  refrescar(documentoId);
  revalidatePath("/admin/campanas");
  return data.id as number;
});

export const anadirPunto = accion(async (
  documentoId: number,
  campanaId: number,
  datos: {
    lineaId: number | null;
    piezas?: number | null;
    direccion?: string;
    latitud: number;
    longitud: number;
    tipo_ubicacion?: TipoUbicacion;
    radio_metros?: number | null;
    geometria?: GeometriaZona | null;
    fecha_colocacion_prevista?: string;
    fecha_retirada_prevista?: string;
    notas?: string;
  },
) => {
  await exigirAdmin();
  if (!Number.isFinite(datos.latitud) || !Number.isFinite(datos.longitud)) {
    throw new Error("Marca la ubicación en el mapa o busca la dirección.");
  }
  if (datos.piezas != null && (!Number.isFinite(datos.piezas) || datos.piezas <= 0)) {
    throw new Error("Las unidades del punto deben ser mayores que 0.");
  }
  const ubicacion = ubicacionValidada({
    tipoUbicacion: datos.tipo_ubicacion,
    radioMetros: datos.radio_metros,
    geometria: datos.geometria,
  });

  const supabase = await createClient();

  // El soporte sale del artículo elegido (solo se pueden usar artículos instalables del documento).
  let tipoSoporte: TipoSoporte = "otro";
  if (datos.lineaId != null) {
    const { data: linea } = await supabase
      .from("lineas_documento")
      .select("unidad, productos(nombre, instalable_en_campana)")
      .eq("id", datos.lineaId)
      .eq("documento_id", documentoId)
      .maybeSingle();
    if (!linea) throw new Error("El artículo elegido no pertenece a este documento.");
    const producto = (Array.isArray(linea.productos) ? linea.productos[0] : linea.productos) ?? null;
    if (!esLineaInstalableEnCampana({ unidad: linea.unidad, producto })) {
      throw new Error("Este concepto no es un artículo instalable en campaña.");
    }
    tipoSoporte = soporteDe(producto?.nombre ?? "");
  }

  // Sin nombre a mano: "Punto N", el siguiente número libre de la campaña.
  const { data: existentes, error: errorNombres } = await supabase
    .from("puntos_campana")
    .select("nombre")
    .eq("campana_id", campanaId);
  if (errorNombres) throw new Error(errorNombres.message);

  const { data: creado, error } = await supabase
    .from("puntos_campana")
    .insert({
      campana_id: campanaId,
      nombre: siguienteNombrePunto((existentes ?? []).map((p) => p.nombre)),
      tipo_soporte: tipoSoporte,
      linea_id: datos.lineaId,
      piezas: datos.piezas ?? null,
      direccion: datos.direccion?.trim() || null,
      latitud: redondearCoordenada(datos.latitud),
      longitud: redondearCoordenada(datos.longitud),
      ...ubicacion,
      fecha_colocacion_prevista: datos.fecha_colocacion_prevista || null,
      fecha_retirada_prevista: datos.fecha_retirada_prevista || null,
      notas: datos.notas?.trim() || null,
    })
    .select(COLUMNAS_PUNTO_CREADO)
    .single();
  if (error || !creado) throw new Error(error?.message ?? "No se pudo guardar el punto.");
  refrescar(documentoId);
  revalidatePath(`/admin/campanas/${campanaId}`);
  return puntoCreado(creado);
});

export const moverPunto = accion(async (
  documentoId: number,
  campanaId: number,
  puntoId: number,
  latitud: number,
  longitud: number,
  direccion?: string,
) => {
  const admin = await exigirAdmin();
  if (!Number.isFinite(latitud) || !Number.isFinite(longitud)) {
    throw new Error("Ubicación no válida.");
  }
  const supabase = await createClient();
  const cambios: { latitud: number; longitud: number; direccion?: string | null } = {
    latitud: redondearCoordenada(latitud),
    longitud: redondearCoordenada(longitud),
  };
  if (direccion !== undefined) cambios.direccion = direccion.trim() || null;
  const { data: movidos, error } = await supabase
    .from("puntos_campana")
    .update(cambios)
    .eq("id", puntoId)
    .eq("campana_id", campanaId)
    .select("nombre");
  if (error) throw new Error(error.message);
  const movido = movidos?.[0];
  if (!movido) throw new Error("No se ha encontrado el punto.");
  // Mismo aviso que desde la ficha de la campaña: quien lo tiene en su agenda se entera.
  await avisarCambiosPunto(supabase, puntoId, movido.nombre, ["ubicación"], admin.id);
  refrescar(documentoId);
  revalidatePath(`/admin/campanas/${campanaId}`);
});

export const actualizarPunto = accion(async (
  documentoId: number,
  campanaId: number,
  puntoId: number,
  datos: {
    lineaId: number | null;
    piezas?: number | null;
    direccion?: string;
    fecha_colocacion_prevista?: string;
    fecha_retirada_prevista?: string;
    notas?: string;
    radio_metros?: number | null;
  },
) => {
  const admin = await exigirAdmin();
  if (datos.piezas != null && (!Number.isFinite(datos.piezas) || datos.piezas <= 0)) {
    throw new Error("Las unidades del punto deben ser mayores que 0.");
  }
  if (
    datos.fecha_colocacion_prevista &&
    datos.fecha_retirada_prevista &&
    datos.fecha_retirada_prevista < datos.fecha_colocacion_prevista
  ) {
    throw new Error("La fecha de retirada es anterior a la de colocación.");
  }
  const supabase = await createClient();

  let tipoSoporte: TipoSoporte = "otro";
  if (datos.lineaId != null) {
    const { data: linea } = await supabase
      .from("lineas_documento")
      .select("unidad, productos(nombre, instalable_en_campana)")
      .eq("id", datos.lineaId)
      .eq("documento_id", documentoId)
      .maybeSingle();
    if (!linea) throw new Error("El artículo elegido no pertenece a este documento.");
    const producto = (Array.isArray(linea.productos) ? linea.productos[0] : linea.productos) ?? null;
    if (!esLineaInstalableEnCampana({ unidad: linea.unidad, producto })) {
      throw new Error("Este concepto no es un artículo instalable en campaña.");
    }
    tipoSoporte = soporteDe(producto?.nombre ?? "");
  }

  const { data: actual } = await supabase
    .from("puntos_campana")
    .select("nombre, tipo_ubicacion, tipo_soporte, direccion, piezas, fecha_colocacion_prevista, fecha_retirada_prevista, notas")
    .eq("id", puntoId)
    .eq("campana_id", campanaId)
    .maybeSingle();
  if (!actual) throw new Error("No se ha encontrado el punto.");

  const cambios: Database["public"]["Tables"]["puntos_campana"]["Update"] = {
    tipo_soporte: tipoSoporte,
    linea_id: datos.lineaId,
    piezas: datos.piezas ?? null,
    direccion: datos.direccion?.trim() || null,
    fecha_colocacion_prevista: datos.fecha_colocacion_prevista || null,
    fecha_retirada_prevista: datos.fecha_retirada_prevista || null,
    notas: datos.notas?.trim() || null,
  };
  const radio = radioActualizable(actual.tipo_ubicacion, datos.radio_metros);
  if (radio !== undefined) cambios.radio_metros = radio;

  const { error } = await supabase
    .from("puntos_campana")
    .update(cambios)
    .eq("id", puntoId)
    .eq("campana_id", campanaId);
  if (error) throw new Error(error.message);
  // Igual que en la ficha de la campaña: la agenda sigue a la fecha de colocación y se avisa del cambio.
  await sincronizarFechaAgenda(supabase, puntoId, cambios.fecha_colocacion_prevista ?? null);
  await avisarCambiosPunto(supabase, puntoId, actual.nombre, cambiosPunto(actual, cambios), admin.id);
  refrescar(documentoId);
  revalidatePath(`/admin/campanas/${campanaId}`);
});

export const eliminarPunto = accion(async (documentoId: number, campanaId: number, puntoId: number) => {
  const admin = await exigirAdmin();
  const supabase = await createClient();
  // Misma regla que en la ficha de la campaña: sin trabajar, sin fotos y avisando a la agenda.
  await eliminarPuntoSinTrabajar(supabase, campanaId, puntoId, admin.id);
  refrescar(documentoId);
  revalidatePath(`/admin/campanas/${campanaId}`);
});
