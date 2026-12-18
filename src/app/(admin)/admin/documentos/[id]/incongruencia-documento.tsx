"use client";

import { useState } from "react";
import { Boton } from "@/components/ui/boton";
import { Icono } from "@/components/ui/iconos";
import { confirmar } from "@/components/ui/dialogos";
import { desenvolver } from "@/lib/accion";
import { useAccion } from "@/lib/use-accion";
import { guardarIncongruencia, quitarIncongruencia } from "./acciones";

/**
 * Marca fija «Incongruencia conocida» de un documento emitido: un error que se sabe y que no se corrige
 * (el período ya está declarado). Sustituye al aviso en cada apertura. No se puede ocultar, solo quitar
 * a propósito. Es interna: no cambia importes ni datos fiscales y no sale en el PDF.
 * Sin marca, en un documento emitido solo muestra un enlace discreto para añadirla.
 */
export function IncongruenciaDocumento({
  documentoId,
  marcada,
  nota,
}: {
  documentoId: number;
  marcada: boolean;
  nota: string | null;
}) {
  const { pendiente, error, ejecutar } = useAccion({ refrescar: true });
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(nota ?? "");

  function guardar() {
    ejecutar(async () => {
      await desenvolver(guardarIncongruencia(documentoId, texto));
      setEditando(false);
    });
  }

  async function quitar() {
    if (!(await confirmar("¿Quitar la marca de incongruencia conocida? La nota se borrará.", { aceptar: "Quitar marca" })))
      return;
    ejecutar(async () => {
      await desenvolver(quitarIncongruencia(documentoId));
      setTexto("");
    });
  }

  const formulario = (
    <div className="flex flex-col gap-esp2">
      <label htmlFor={`incongruencia-${documentoId}`} className="text-etiqueta text-texto-secundario">
        Qué está mal (para el gestor)
      </label>
      <textarea
        id={`incongruencia-${documentoId}`}
        rows={3}
        maxLength={2000}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        placeholder="Ej.: el importe del PDF enviado (1.978,35 €) no coincide con el Excel (3.630 €)."
        className="rounded-lg border border-borde-campo bg-fondo-superficie px-esp3 py-esp2 text-sm text-texto-primario outline-none focus:border-borde-foco"
      />
      <div className="flex flex-wrap gap-esp2">
        <Boton tamano="s" cargando={pendiente} onClick={guardar} disabled={!texto.trim()}>
          <Icono nombre="check" size={16} />
          Guardar
        </Boton>
        <Boton
          tamano="s"
          variante="fantasma"
          onClick={() => {
            setEditando(false);
            setTexto(nota ?? "");
          }}
        >
          Cancelar
        </Boton>
      </div>
    </div>
  );

  if (!marcada) {
    return (
      <div className="flex flex-col gap-esp2">
        {editando ? (
          <div className="flex flex-col gap-esp2 rounded-lg border border-borde-default bg-fondo-superficie px-esp6 py-esp4">
            <p className="text-sm font-semibold text-texto-primario">Marcar incongruencia conocida</p>
            <p className="text-xs text-texto-secundario">
              Para facturas ya declaradas que no se van a corregir. No cambia ningún importe ni sale en el PDF.
            </p>
            {formulario}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setEditando(true)}
            className="w-fit text-xs font-medium text-texto-secundario underline-offset-2 hover:text-texto-marca hover:underline"
          >
            Marcar incongruencia conocida
          </button>
        )}
        {error && <p className="text-xs text-texto-peligro">{error}</p>}
      </div>
    );
  }

  return (
    <section
      aria-label="Incongruencia conocida"
      className="flex flex-col gap-esp2 rounded-lg border border-borde-peligro-sutil bg-fondo-peligro-sutil px-esp6 py-esp4"
    >
      <div className="flex items-center gap-esp2">
        <Icono nombre="alerta" size={18} className="text-texto-peligro" />
        <p className="text-sm font-semibold text-texto-primario">Incongruencia conocida · no se corrige</p>
      </div>
      {editando ? (
        formulario
      ) : (
        <>
          <p className="whitespace-pre-line text-sm text-texto-primario">{nota || "Sin explicación."}</p>
          <p className="text-xs text-texto-secundario">
            Documento ya declarado: se deja tal cual. La marca es interna y no aparece en el PDF.
          </p>
          <div className="flex flex-wrap gap-esp2">
            <Boton tamano="s" variante="secundario" onClick={() => setEditando(true)}>
              Editar nota
            </Boton>
            <Boton tamano="s" variante="fantasma" cargando={pendiente} onClick={quitar}>
              Quitar marca
            </Boton>
          </div>
        </>
      )}
      {error && <p className="text-xs text-texto-peligro">{error}</p>}
    </section>
  );
}
