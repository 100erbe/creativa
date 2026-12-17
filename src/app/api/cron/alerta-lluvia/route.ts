import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { fechaAviso, notificar } from "@/lib/push/notificar";
import {
  claveCoordenadas,
  hayRiesgoLluvia,
  obtenerPrevisionesPorZona,
  previsionParaFecha,
} from "@/lib/meteo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Alerta de lluvia a las 19:00 del día anterior (Europe/Madrid).
 * Lo llama pg_cron (Supabase) a las 17:00 y 18:00 UTC todos los días; la hora de Madrid decide
 * cuál de las dos ejecuciones envía (19:00 cae en una u otra según horario de verano/invierno).
 * Es idempotente por (usuario_id, fecha_objetivo) mediante `alertas_lluvia_enviadas`.
 *
 * Destinatarios:
 *   - Administradores activos: un resumen único de los puntos a instalar mañana con lluvia prevista.
 *   - Empleados asignados: aviso concreto con sus propios puntos de mañana con lluvia prevista.
 *
 * Autenticación: `Authorization: Bearer $CRON_SECRET`.
 * Parámetros de prueba:
 *   ?dry=1              no envía nada, devuelve lo que enviaría
 *   ?forzar=1           ignora la comprobación de hora (19:xx Madrid)
 *   ?fecha=AAAA-MM-DD   fuerza la fecha objetivo a comprobar (por defecto, mañana en Madrid)
 */

function autorizado(request: NextRequest) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto) return false;
  const recibido = request.headers.get("authorization") ?? "";
  const esperado = `Bearer ${secreto}`;
  const a = Buffer.from(recibido);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

const ZONA = "Europe/Madrid";

function ahoraEnMadrid(fecha = new Date()) {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: ZONA,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hour12: false,
    })
      .formatToParts(fecha)
      .map((p) => [p.type, p.value]),
  );
  return {
    hora: Number(partes.hour) % 24,
    fecha: `${partes.year}-${partes.month}-${partes.day}`,
  };
}

function sumarDias(fecha: string, dias: number) {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

type PuntoConLluvia = {
  puntoId: number;
  puntoNombre: string;
  campanaId: number;
  campanaNombre: string;
  probLluvia: number;
  mmLluvia: number;
  tempMax: number;
  asignadosIds: string[];
};

async function comprobarLluvia(request: NextRequest) {
  if (!autorizado(request)) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const params = request.nextUrl.searchParams;
  const dry = params.get("dry") === "1";
  const forzar = params.get("forzar") === "1";
  const ahora = ahoraEnMadrid();

  if (!forzar && ahora.hora !== 19) {
    return NextResponse.json({ omitido: `Son las ${ahora.hora}:xx en Madrid: la alerta de lluvia sale a las 19:00.` });
  }

  const fechaObjetivo = params.get("fecha") ?? sumarDias(ahora.fecha, 1);
  const admin = crearClienteAdmin();
  if (!admin) return NextResponse.json({ error: "Falta la clave de servicio de Supabase." }, { status: 500 });

  // 1. Puntos con colocación prevista para mañana en campañas activas/planificadas, más asignaciones activas.
  const [{ data: puntosData, error: errorPuntos }, { data: adminsData }] = await Promise.all([
    admin
      .from("puntos_campana")
      .select(
        "id, nombre, latitud, longitud, estado, campana_id, campanas!inner(id, nombre, estado), asignaciones_punto(usuario_id, estado, rol_asignacion, usuarios(activo))",
      )
      .eq("fecha_colocacion_prevista", fechaObjetivo)
      .in("estado", ["pendiente", "incidencia"])
      .in("campanas.estado", ["planificada", "en_curso"]),
    admin.from("usuarios").select("id").eq("rol", "admin").eq("activo", true),
  ]);
  if (errorPuntos) return NextResponse.json({ error: errorPuntos.message }, { status: 500 });

  const puntos = puntosData ?? [];
  if (puntos.length === 0) {
    return NextResponse.json({ fechaObjetivo, dry, puntosRevisados: 0, puntosConLluvia: 0, enviados: [] });
  }

  // 2. Consultar Open-Meteo (deduplicado por zona ~1 km).
  const previsiones = await obtenerPrevisionesPorZona(
    puntos.map((p) => ({ latitud: Number(p.latitud), longitud: Number(p.longitud) })),
  );

  const afectados: PuntoConLluvia[] = [];
  for (const p of puntos) {
    const clave = claveCoordenadas(Number(p.latitud), Number(p.longitud));
    const dia = previsionParaFecha(previsiones.get(clave), fechaObjetivo);
    if (!dia || !hayRiesgoLluvia(dia)) continue;

    const campana = Array.isArray(p.campanas) ? p.campanas[0] : p.campanas;
    if (!campana) continue;

    const asignaciones = Array.isArray(p.asignaciones_punto) ? p.asignaciones_punto : [];
    const asignadosIds = [
      ...new Set(
        asignaciones
          .filter((a) => {
            const u = Array.isArray(a.usuarios) ? a.usuarios[0] : a.usuarios;
            return ["pendiente", "en_curso"].includes(a.estado) && a.rol_asignacion !== "retirador" && u?.activo !== false;
          })
          .map((a) => a.usuario_id),
      ),
    ];

    afectados.push({
      puntoId: p.id,
      puntoNombre: p.nombre,
      campanaId: campana.id,
      campanaNombre: campana.nombre,
      probLluvia: dia.probLluvia,
      mmLluvia: dia.mmLluvia,
      tempMax: dia.tempMax,
      asignadosIds,
    });
  }

  if (afectados.length === 0) {
    return NextResponse.json({ fechaObjetivo, dry, puntosRevisados: puntos.length, puntosConLluvia: 0, enviados: [] });
  }

  const adminIds = new Set((adminsData ?? []).map((u) => u.id));
  const porEmpleado = new Map<string, PuntoConLluvia[]>();
  for (const pt of afectados) {
    for (const uid of pt.asignadosIds) {
      if (adminIds.has(uid)) continue; // Los admins reciben el resumen completo.
      porEmpleado.set(uid, [...(porEmpleado.get(uid) ?? []), pt]);
    }
  }

  const maxProbGlobal = Math.max(...afectados.map((p) => p.probLluvia));
  const campanasUnicas = [...new Set(afectados.map((p) => p.campanaNombre))];
  const etiquetaFecha = fechaAviso(fechaObjetivo);

  const avisosPendientes: {
    usuarioId: string;
    rol: "admin" | "empleado";
    puntos: number;
    aviso: Parameters<typeof notificar>[1];
  }[] = [];

  for (const adminId of adminIds) {
    const url = campanasUnicas.length === 1 ? `/admin/campanas/${afectados[0]!.campanaId}` : "/admin/campanas";
    avisosPendientes.push({
      usuarioId: adminId,
      rol: "admin",
      puntos: afectados.length,
      aviso: {
        tipo: "alerta_lluvia",
        titulo: `Alerta lluvia mañana (${etiquetaFecha}): ${afectados.length} punto${afectados.length === 1 ? "" : "s"}`,
        cuerpo: `Hasta ${maxProbGlobal}% de lluvia en ${campanasUnicas.slice(0, 2).join(", ")}${campanasUnicas.length > 2 ? ` y ${campanasUnicas.length - 2} más` : ""}. Revisa si conviene reprogramar.`,
        url,
        tag: `lluvia-${fechaObjetivo}`,
        urgente: true,
      },
    });
  }

  for (const [uid, lista] of porEmpleado) {
    const maxProb = Math.max(...lista.map((p) => p.probLluvia));
    const primero = lista[0]!;
    avisosPendientes.push({
      usuarioId: uid,
      rol: "empleado",
      puntos: lista.length,
      aviso: {
        tipo: "alerta_lluvia",
        titulo: `Lluvia prevista mañana (${etiquetaFecha}): ${lista.length} punto${lista.length === 1 ? "" : "s"}`,
        cuerpo: `Hasta ${maxProb}% de lluvia (${primero.tempMax}°) en ${primero.puntoNombre}${lista.length > 1 ? ` y ${lista.length - 1} más` : ""}.`,
        url: lista.length === 1 ? `/app/punto/${primero.puntoId}` : "/app/agenda",
        tag: `lluvia-${fechaObjetivo}`,
        urgente: true,
      },
    });
  }

  const enviados: { usuario_id: string; rol: string; puntos: number; enviado: boolean; motivo?: string }[] = [];

  for (const item of avisosPendientes) {
    if (dry) {
      enviados.push({
        usuario_id: item.usuarioId,
        rol: item.rol,
        puntos: item.puntos,
        enviado: false,
        motivo: `dry: «${item.aviso.titulo}» — ${item.aviso.cuerpo}`,
      });
      continue;
    }

    const { data: reservado, error: errorReserva } = await admin
      .from("alertas_lluvia_enviadas")
      .insert({ usuario_id: item.usuarioId, fecha_objetivo: fechaObjetivo, puntos: item.puntos })
      .select("id");

    if (errorReserva || !reservado || reservado.length === 0) {
      enviados.push({ usuario_id: item.usuarioId, rol: item.rol, puntos: item.puntos, enviado: false, motivo: "ya enviado" });
      continue;
    }

    await notificar([item.usuarioId], item.aviso);
    enviados.push({ usuario_id: item.usuarioId, rol: item.rol, puntos: item.puntos, enviado: true });
  }

  return NextResponse.json({
    fechaObjetivo,
    dry,
    puntosRevisados: puntos.length,
    puntosConLluvia: afectados.length,
    enviados,
  });
}

export const GET = comprobarLluvia;
export const POST = comprobarLluvia;
