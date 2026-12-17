"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin } from "@/lib/supabase/exigir-admin";
import { accion } from "@/lib/accion";

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Campaña creada directamente, con opción de vincularla a una factura o presupuesto existente. Devuelve su id. */
export const crearCampanaNueva = accion(
  async (datos: {
    clienteId: number;
    nombre: string;
    fechaInicio: string;
    fechaFin: string;
    descripcion: string;
    documentoId?: number | null;
  }) => {
    const admin = await exigirAdmin();
    const nombre = datos.nombre.trim();
    if (!nombre) throw new Error("La campaña necesita un nombre.");
    if (!Number.isInteger(datos.clienteId) || datos.clienteId <= 0) throw new Error("Elige el cliente.");
    for (const f of [datos.fechaInicio, datos.fechaFin]) if (f && !FECHA.test(f)) throw new Error("Fecha no válida.");
    if (datos.fechaInicio && datos.fechaFin && datos.fechaFin < datos.fechaInicio) {
      throw new Error("La fecha de fin es anterior a la de inicio.");
    }
    const supabase = await createClient();

    let documentoId: number | null = null;
    if (datos.documentoId != null) {
      if (!Number.isInteger(datos.documentoId) || datos.documentoId <= 0) {
        throw new Error("Documento no válido.");
      }
      const { data: doc } = await supabase
        .from("documentos")
        .select("id, cliente_id, tipo, estado")
        .eq("id", datos.documentoId)
        .maybeSingle();
      if (!doc) throw new Error("No se ha encontrado el documento elegido.");
      if (doc.cliente_id !== datos.clienteId) {
        throw new Error("El documento elegido pertenece a otro cliente.");
      }
      if (doc.estado === "anulado" || doc.tipo === "rectificativa" || doc.tipo === "recibo") {
        throw new Error("Ese documento no se puede vincular a una campaña.");
      }
      documentoId = doc.id;
    }

    const { data, error } = await supabase
      .from("campanas")
      .insert({
        nombre,
        cliente_id: datos.clienteId,
        documento_id: documentoId,
        fecha_inicio: datos.fechaInicio || null,
        fecha_fin: datos.fechaFin || null,
        descripcion: datos.descripcion.trim() || null,
        creado_por: admin.id,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    if (documentoId != null) {
      await supabase.from("documentos").update({ campana_id: data.id }).eq("id", documentoId);
      revalidatePath(`/admin/documentos/${documentoId}`);
      revalidatePath("/admin/documentos");
    }

    revalidatePath("/admin/campanas");
    return data.id as number;
  },
);
