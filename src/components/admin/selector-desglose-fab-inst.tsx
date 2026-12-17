"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import { desenvolver } from "@/lib/accion";
import { guardarDesgloseFabInst } from "@/app/(admin)/admin/documentos/[id]/acciones";

/**
 * Selector compacto para mostrar las líneas «Fabricación + Instalación»
 * como precio único o desglosadas en Fabricación e Instalación (pantalla, PDF y margen).
 */
export function SelectorDesgloseFabInst({
  documentoId,
  desglosar,
}: {
  documentoId: number;
  desglosar: boolean;
}) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const [valor, setValor] = useState(desglosar);
  const [error, setError] = useState<string | null>(null);

  function cambiar(next: boolean) {
    if (next === valor || pendiente) return;
    setValor(next);
    setError(null);
    iniciar(async () => {
      try {
        await desenvolver(guardarDesgloseFabInst(documentoId, next));
        router.refresh();
      } catch (e) {
        setValor(desglosar);
        setError(e instanceof Error ? e.message : "No se pudo guardar el cambio.");
      }
    });
  }

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <div
        role="group"
        aria-label="Presentación de fabricación e instalación"
        className={cn(
          "inline-flex rounded-lg border border-borde-default bg-fondo-sutil p-0.5 text-xs",
          pendiente && "opacity-60",
        )}
      >
        <button
          type="button"
          disabled={pendiente}
          aria-pressed={!valor}
          onClick={() => cambiar(false)}
          className={cn(
            "rounded-md px-2.5 py-1 font-medium transition-colors",
            !valor
              ? "bg-fondo-superficie text-texto-primario shadow-xs"
              : "text-texto-secundario hover:text-texto-primario",
          )}
        >
          Precio único
        </button>
        <button
          type="button"
          disabled={pendiente}
          aria-pressed={valor}
          onClick={() => cambiar(true)}
          className={cn(
            "rounded-md px-2.5 py-1 font-medium transition-colors",
            valor
              ? "bg-fondo-superficie text-texto-primario shadow-xs"
              : "text-texto-secundario hover:text-texto-primario",
          )}
        >
          Fab. e inst. separados
        </button>
      </div>
      {error && <p className="text-xs text-texto-peligro">{error}</p>}
    </div>
  );
}
