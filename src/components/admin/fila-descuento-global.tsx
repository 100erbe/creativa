"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icono } from "@/components/ui/iconos";
import { cn } from "@/lib/cn";
import { desenvolver } from "@/lib/accion";
import { guardarDescuentoGlobal } from "@/app/(admin)/admin/documentos/[id]/acciones";

/** «12,5» / «1.234,56» / «12.5» → número; vacío → NaN. */
function leer(valor: string) {
  const t = valor.trim().replace(/\s|€|%|−|-/g, "");
  if (t === "") return NaN;
  return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
}

function escribir(valor: number, decimales = 2) {
  return String(Math.round(valor * 10 ** decimales) / 10 ** decimales).replace(".", ",");
}

/**
 * Línea de descuento global de un borrador, editable sobre la propia línea (texto, % o importe en €).
 * Va al final de la lista de líneas; `rejilla` son las columnas md: de esa lista
 * (concepto · cantidad · precio · dto. % · importe · [acción]).
 * El padre la monta con una `key` que cambia con los datos guardados, para que se reinicie tras refrescar.
 */
export function FilaDescuentoGlobal({
  documentoId,
  pct,
  importeFijo,
  textoGuardado,
  aplicado,
  rejilla,
  conAccion = true,
}: {
  documentoId: number;
  /** % guardado (con importe fijo, el que deduce la base de datos). */
  pct: number;
  /** Importe fijo en € (positivo) o null si el descuento va en %. */
  importeFijo: number | null;
  textoGuardado: string | null;
  /** Importe del descuento ya aplicado al documento (importe_descuento). */
  aplicado: number;
  rejilla: string;
  /** La rejilla tiene una última columna para el botón de quitar. */
  conAccion?: boolean;
}) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const fijo = importeFijo != null;
  const hayDescuento = aplicado !== 0 || pct > 0 || fijo;

  const [texto, setTexto] = useState(textoGuardado ?? "");
  const [porcentaje, setPorcentaje] = useState(!fijo && pct > 0 ? escribir(pct) : "");
  const [importe, setImporte] = useState(hayDescuento ? escribir(Math.abs(aplicado)) : "");

  const etiquetaDefecto = hayDescuento && !fijo ? `Descuento ${escribir(pct)} %` : "Descuento";

  function guardar(d: { texto: string; pct: number; importe: number | null }) {
    setError(null);
    iniciar(async () => {
      try {
        await desenvolver(guardarDescuentoGlobal(documentoId, d));
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "No se pudo guardar.");
      }
    });
  }

  function confirmarTexto() {
    if (texto.trim() === (textoGuardado ?? "")) return;
    guardar({ texto, pct: fijo ? 0 : pct, importe: importeFijo });
  }

  function confirmarPorcentaje() {
    // Con importe fijo el % está vacío: dejarlo vacío no cambia nada.
    if (fijo && porcentaje.trim() === "") return;
    const n = porcentaje.trim() === "" ? 0 : leer(porcentaje);
    if (!Number.isFinite(n)) return setPorcentaje(!fijo && pct > 0 ? escribir(pct) : "");
    if (!fijo && Math.abs(n - pct) < 0.000005) return;
    guardar({ texto, pct: n, importe: null });
  }

  function confirmarImporte() {
    // Vacío o 0 = sin descuento.
    const n = importe.trim() === "" ? 0 : leer(importe);
    if (!Number.isFinite(n)) return setImporte(hayDescuento ? escribir(Math.abs(aplicado)) : "");
    if (Math.abs(n - Math.abs(aplicado)) < 0.005) return; // sin cambios (sigue como estaba: % o fijo)
    guardar(n === 0 ? { texto, pct: 0, importe: null } : { texto, pct: 0, importe: n });
  }

  const celda =
    "h-11 w-full rounded-lg border border-borde-campo bg-fondo-superficie px-esp2 text-right text-base text-texto-primario outline-none placeholder:text-texto-terciario focus:border-borde-foco md:h-8 md:border-transparent md:bg-transparent md:text-sm md:hover:border-borde-default md:focus:bg-fondo-superficie";
  const etiquetaMovil = "text-micro text-texto-terciario md:hidden";
  const alPulsarEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") e.currentTarget.blur();
  };

  return (
    <div className={cn("flex flex-col py-esp3 md:py-esp2", pendiente && "opacity-60")}>
      <div className={cn("grid grid-cols-2 items-end gap-esp2 md:items-center md:gap-esp3", rejilla)}>
        <div className="col-span-2 min-w-0 md:col-span-1">
          <input
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onBlur={confirmarTexto}
            onKeyDown={alPulsarEnter}
            placeholder={hayDescuento ? etiquetaDefecto : "+ Descuento general"}
            aria-label="Texto de la línea de descuento"
            title="Texto de la línea de descuento (vacío = texto por defecto)"
            className={cn(celda, "text-left font-medium md:text-texto-secundario")}
          />
        </div>
        {/* Cantidad y precio no aplican al descuento */}
        <span className="hidden md:block" />
        <span className="hidden md:block" />
        <label className="flex flex-col gap-0.5">
          <span className={etiquetaMovil}>Dto. %</span>
          <input
            value={porcentaje}
            onChange={(e) => setPorcentaje(e.target.value)}
            onBlur={confirmarPorcentaje}
            onKeyDown={alPulsarEnter}
            inputMode="decimal"
            enterKeyHint="done"
            placeholder={fijo ? "—" : "0"}
            aria-label="Descuento general en %"
            title={fijo ? "El descuento es un importe fijo; escribe un % solo si quieres cambiarlo a porcentaje" : undefined}
            className={celda}
          />
        </label>
        <label className="flex flex-col gap-0.5">
          <span className={etiquetaMovil}>Importe €</span>
          <span className="relative flex items-center">
            {importe.trim() !== "" && (
              <span className="pointer-events-none absolute left-esp2 text-sm text-texto-secundario md:left-1">−</span>
            )}
            <input
              value={importe}
              onChange={(e) => setImporte(e.target.value)}
              onBlur={confirmarImporte}
              onKeyDown={alPulsarEnter}
              inputMode="decimal"
              enterKeyHint="done"
              placeholder="0,00"
              aria-label="Importe del descuento en €"
              className={cn(celda, "font-medium")}
            />
          </span>
        </label>
        {conAccion && (
          <span className="hidden justify-self-end md:block">
            {hayDescuento && (
              <button
                type="button"
                disabled={pendiente}
                onClick={() => guardar({ texto: "", pct: 0, importe: null })}
                aria-label="Quitar descuento"
                className="flex h-6 w-6 items-center justify-center text-icono-secundario hover:text-texto-peligro disabled:opacity-50"
              >
                <Icono nombre="eliminar" size={16} />
              </button>
            )}
          </span>
        )}
      </div>
      {error && <p className="px-esp2 text-xs text-texto-peligro">{error}</p>}
    </div>
  );
}
