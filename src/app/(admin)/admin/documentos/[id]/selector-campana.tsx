"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { desenvolver } from "@/lib/accion";
import { vincularCampanaDocumento } from "./acciones";

export type CampanaOpcion = {
  id: number;
  nombre: string;
  estado: string;
};

/**
 * Selector compacto en la tarjeta «Campaña» de un documento (borrador o emitido)
 * para vincular, cambiar o desvincular una campaña existente del mismo cliente.
 */
export function SelectorCampanaDocumento({
  documentoId,
  campanaActualId,
  campanas,
  esEditable,
}: {
  documentoId: number;
  campanaActualId: number | null;
  campanas: CampanaOpcion[];
  esEditable: boolean;
}) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const [editando, setEditando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function guardar(campanaId: number | null) {
    setError(null);
    iniciar(async () => {
      try {
        await desenvolver(vincularCampanaDocumento(documentoId, campanaId));
        setEditando(false);
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "No se pudo actualizar la campaña.");
      }
    });
  }

  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex flex-wrap items-center justify-end gap-esp3">
        {editando ? (
          <div className="flex flex-wrap items-center gap-esp2">
            <select
              value={campanaActualId ?? ""}
              disabled={pendiente}
              onChange={(e) => {
                const v = e.target.value;
                guardar(v ? Number(v) : null);
              }}
              aria-label="Elegir campaña"
              className="h-9 max-w-[240px] rounded-lg border border-borde-campo bg-fondo-superficie px-esp2 text-xs text-texto-primario outline-none focus:border-borde-foco disabled:opacity-50"
            >
              <option value="">Sin campaña vinculada</option>
              {campanas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={pendiente}
              onClick={() => setEditando(false)}
              className="text-xs font-medium text-texto-secundario hover:text-texto-primario"
            >
              Cancelar
            </button>
          </div>
        ) : (
          <>
            {esEditable && (
              <Link
                href={`/admin/documentos/nuevo?documento=${documentoId}&paso=campana`}
                className="text-sm font-medium text-texto-marca hover:underline"
              >
                {campanaActualId ? "Editar puntos" : "Añadir campaña"}
              </Link>
            )}
            {campanas.length > 0 && (
              <button
                type="button"
                disabled={pendiente}
                onClick={() => setEditando(true)}
                className="text-sm font-medium text-texto-marca hover:underline disabled:opacity-50"
              >
                {campanaActualId ? "Cambiar" : "Vincular existente"}
              </button>
            )}
            {!campanaActualId && !esEditable && (
              <Link
                href={`/admin/campanas/nueva?documento=${documentoId}`}
                className="text-sm font-medium text-texto-marca hover:underline"
              >
                Crear campaña
              </Link>
            )}
            {campanaActualId && (
              <Link
                href={`/admin/campanas/${campanaActualId}`}
                className="text-sm font-medium text-texto-marca hover:underline"
              >
                Abrir
              </Link>
            )}
          </>
        )}
      </div>
      {error && <p className="text-xs text-texto-peligro">{error}</p>}
    </div>
  );
}
