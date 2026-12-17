"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icono } from "@/components/ui/iconos";
import { Insignia, TONO_POR_ESTADO } from "@/components/ui/insignia";
import { confirmar } from "@/components/ui/dialogos";
import { desenvolver } from "@/lib/accion";
import { ETIQUETA_ESTADO_DOC, ETIQUETA_TIPO } from "@/lib/documentos";
import { euros, fechaMedia } from "@/lib/formato";
import { desvincularDocumentoDeCampana, vincularDocumentoACampana } from "./acciones";

export type DocumentoCampanaItem = {
  id: number;
  tipo: string;
  estado: string;
  numero_completo: string | null;
  fecha: string;
  total: number;
  campana_id: number | null;
};

/**
 * Sección «Documentos vinculados» en la ficha de campaña:
 * lista clicable de facturas/presupuestos asociados + selector para vincular uno existente del cliente.
 */
export function DocumentosCampana({
  campanaId,
  vinculados,
  disponibles,
}: {
  campanaId: number;
  vinculados: DocumentoCampanaItem[];
  disponibles: DocumentoCampanaItem[];
}) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const etiquetaDoc = (d: DocumentoCampanaItem) => {
    const tipo = ETIQUETA_TIPO[d.tipo] ?? d.tipo;
    const num = d.numero_completo ?? `${tipo} (borrador)`;
    return `${d.numero_completo ? `${tipo} ${num}` : num} · ${fechaMedia(d.fecha)} · ${euros(d.total)}`;
  };

  function vincular(documentoId: number) {
    setError(null);
    iniciar(async () => {
      try {
        await desenvolver(vincularDocumentoACampana(campanaId, documentoId));
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "No se pudo vincular el documento.");
      }
    });
  }

  async function desvincular(d: DocumentoCampanaItem) {
    const etiqueta = d.numero_completo
      ? `${ETIQUETA_TIPO[d.tipo] ?? d.tipo} ${d.numero_completo}`
      : `${ETIQUETA_TIPO[d.tipo] ?? d.tipo} en borrador`;
    if (!(await confirmar(`¿Desvincular «${etiqueta}» de esta campaña? No se borrará ningún dato.`, { aceptar: "Desvincular" }))) {
      return;
    }
    setError(null);
    iniciar(async () => {
      try {
        await desenvolver(desvincularDocumentoDeCampana(campanaId, d.id));
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "No se pudo desvincular el documento.");
      }
    });
  }

  return (
    <section className="flex flex-col gap-esp3 rounded-xl border border-borde-default bg-fondo-superficie px-esp4 py-esp4 md:px-esp5">
      <div className="flex flex-wrap items-center justify-between gap-esp2">
        <div className="flex items-center gap-esp2">
          <Icono nombre="documentos" size={16} className="text-icono-secundario" />
          <h2 className="text-etiqueta uppercase text-texto-secundario">
            Documentos vinculados {vinculados.length > 0 ? `· ${vinculados.length}` : ""}
          </h2>
        </div>

        <select
          value=""
          disabled={pendiente || disponibles.length === 0}
          onChange={(e) => {
            const id = Number(e.target.value);
            if (id) vincular(id);
          }}
          aria-label="Vincular a una factura o presupuesto existente"
          className="h-9 max-w-full rounded-lg border border-borde-campo bg-fondo-superficie px-esp3 text-xs font-medium text-texto-primario outline-none focus:border-borde-foco disabled:opacity-50"
        >
          <option value="">
            {disponibles.length === 0
              ? "Sin más facturas o presupuestos del cliente"
              : "+ Vincular factura o presupuesto…"}
          </option>
          {disponibles.map((d) => (
            <option key={d.id} value={d.id}>
              {etiquetaDoc(d)}
              {d.campana_id != null && d.campana_id !== campanaId ? " (en otra campaña)" : ""}
            </option>
          ))}
        </select>
      </div>

      {vinculados.length > 0 ? (
        <div className="flex flex-wrap gap-esp2">
          {vinculados.map((d) => {
            const tipo = ETIQUETA_TIPO[d.tipo] ?? d.tipo;
            return (
              <div
                key={d.id}
                className="inline-flex min-h-9 items-center gap-esp2 rounded-lg border border-borde-default bg-fondo-sutil/70 pl-esp3 pr-1.5 py-1 text-xs"
              >
                <Link
                  href={`/admin/documentos/${d.id}`}
                  className="inline-flex items-center gap-esp2 font-medium text-texto-primario hover:text-texto-marca hover:underline"
                >
                  <span>
                    {tipo} {d.numero_completo ?? "(borrador)"}
                  </span>
                  <span className="tabular-nums font-normal text-texto-secundario">
                    · {euros(d.total)}
                  </span>
                </Link>
                <Insignia tono={TONO_POR_ESTADO[d.estado] ?? "neutro"}>
                  {ETIQUETA_ESTADO_DOC[d.estado] ?? d.estado}
                </Insignia>
                <button
                  type="button"
                  disabled={pendiente}
                  onClick={() => desvincular(d)}
                  aria-label={`Desvincular ${tipo} ${d.numero_completo ?? "borrador"}`}
                  className="inline-flex h-6 w-6 items-center justify-center rounded text-texto-terciario transition-colors hover:bg-fondo-peligro-sutil hover:text-texto-peligro disabled:opacity-50"
                >
                  ✕
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-texto-terciario">
          Sin facturas ni presupuestos vinculados. Elige uno arriba para asociar sus artículos a esta campaña.
        </p>
      )}

      {error && <p className="text-xs text-texto-peligro">{error}</p>}
    </section>
  );
}
