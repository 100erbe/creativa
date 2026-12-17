"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Boton } from "@/components/ui/boton";
import { CAMPO } from "@/components/ui/panel-busqueda";
import { SelectorFecha } from "@/components/ui/selector-fecha";
import { desenvolver } from "@/lib/accion";
import { ETIQUETA_TIPO } from "@/lib/documentos";
import { euros, fechaMedia } from "@/lib/formato";
import { crearCampanaNueva } from "./acciones";

type Cliente = { id: number; razon_social: string; nombre_comercial: string | null };
type DocumentoOpcion = {
  id: number;
  cliente_id: number;
  tipo: string;
  estado: string;
  numero_completo: string | null;
  fecha: string;
  total: number;
  campana_id: number | null;
};

export function FormularioCampana({
  clientes,
  documentos,
  clienteInicialId,
  documentoInicialId,
}: {
  clientes: Cliente[];
  documentos: DocumentoOpcion[];
  clienteInicialId?: number;
  documentoInicialId?: number;
}) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [clienteId, setClienteId] = useState(
    clienteInicialId && clientes.some((c) => c.id === clienteInicialId) ? String(clienteInicialId) : "",
  );
  const [documentoId, setDocumentoId] = useState(
    documentoInicialId && documentos.some((d) => d.id === documentoInicialId) ? String(documentoInicialId) : "",
  );
  const [nombre, setNombre] = useState("");
  const [inicio, setInicio] = useState("");
  const [fin, setFin] = useState("");
  const [descripcion, setDescripcion] = useState("");

  const documentosCliente = clienteId
    ? documentos.filter((d) => d.cliente_id === Number(clienteId))
    : [];

  const etiqueta = "flex flex-col gap-1 text-xs font-medium text-texto-secundario";

  return (
    <form
      className="flex flex-col gap-esp4 rounded-xl border border-borde-default bg-fondo-superficie px-esp5 py-esp5"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        iniciar(async () => {
          try {
            const id = await desenvolver(
              crearCampanaNueva({
                clienteId: Number(clienteId),
                nombre,
                fechaInicio: inicio,
                fechaFin: fin,
                descripcion,
                documentoId: documentoId ? Number(documentoId) : null,
              }),
            );
            router.push(`/admin/campanas/${id}`);
          } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudo crear la campaña.");
          }
        });
      }}
    >
      <label className={etiqueta}>
        Cliente *
        <select
          value={clienteId}
          onChange={(e) => {
            setClienteId(e.target.value);
            setDocumentoId("");
          }}
          required
          className={CAMPO}
        >
          <option value="">Elige un cliente…</option>
          {clientes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre_comercial || c.razon_social}
              {c.nombre_comercial ? ` (${c.razon_social})` : ""}
            </option>
          ))}
        </select>
      </label>
      {clienteId && (
        <label className={etiqueta}>
          Factura o presupuesto vinculado (opcional)
          <select value={documentoId} onChange={(e) => setDocumentoId(e.target.value)} className={CAMPO}>
            <option value="">
              {documentosCliente.length === 0
                ? "Este cliente no tiene facturas ni presupuestos"
                : "Sin vincular ahora"}
            </option>
            {documentosCliente.map((d) => {
              const tipo = ETIQUETA_TIPO[d.tipo] ?? d.tipo;
              return (
                <option key={d.id} value={d.id}>
                  {tipo} {d.numero_completo ?? "(borrador)"} · {fechaMedia(d.fecha)} · {euros(d.total)}
                  {d.campana_id != null ? " (ya en otra campaña)" : ""}
                </option>
              );
            })}
          </select>
        </label>
      )}
      <label className={etiqueta}>
        Nombre de la campaña *
        <input
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          required
          placeholder="Ej. Concierto de verano"
          className={CAMPO}
        />
      </label>
      <div className="grid grid-cols-2 gap-esp3">
        <label className={etiqueta}>
          Inicio (colocación)
          <SelectorFecha
            value={inicio}
            onChange={(v) => {
              setInicio(v);
              if (fin && v && fin < v) setFin("");
            }}
          />
        </label>
        <label className={etiqueta}>
          Fin (retirada)
          <SelectorFecha value={fin} min={inicio || undefined} onChange={setFin} />
        </label>
      </div>
      <label className={etiqueta}>
        Indicaciones generales
        <textarea
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
          rows={3}
          placeholder="Ej. instalar de noche, pedir permiso al ayuntamiento…"
          className="rounded-lg border border-borde-campo bg-fondo-superficie px-esp3 py-esp2 text-base text-texto-primario outline-none focus:border-borde-foco md:text-sm"
        />
      </label>
      {error && <p className="text-sm text-texto-peligro">{error}</p>}
      <Boton type="submit" cargando={pendiente} className="self-end">
        Crear campaña y marcar puntos
      </Boton>
    </form>
  );
}
