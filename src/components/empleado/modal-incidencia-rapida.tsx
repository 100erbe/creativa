"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Boton } from "@/components/ui/boton";
import { Icono } from "@/components/ui/iconos";
import { avisar } from "@/components/ui/dialogos";
import { cn } from "@/lib/cn";
import {
  formatearDistancia,
  ordenarPuntosParaFoto,
  UMBRAL_AUTO_SELECCION_METROS,
  type PuntoActivoAgenda,
  type PuntoConDistancia,
} from "@/lib/distancia";
import { obtenerUbicacion } from "@/lib/ubicacion";
import { desenvolver } from "@/lib/accion";
import { reportarIncidencia } from "@/lib/campanas/acciones-punto";
import { atraparFoco } from "@/lib/trampa-foco";

/** Cuántos puntos se ven antes de «Ver todos»; con más de BUSCAR_DESDE aparece el buscador. */
const VISIBLES_INICIO = 4;
const BUSCAR_DESDE = 6;

/** Atajos para empezar el texto: se pueden editar después. */
const MOTIVOS = ["Soporte dañado", "No hay acceso", "No dejan instalar", "Falta material"];

/**
 * «Nueva incidencia» desde el botón Nuevo de Inicio/Agenda. Solo lista los puntos asignados a quien
 * la abre (`puntosActivos`). Para que la lista no abrume: primero el más cercano por GPS (o Hoy →
 * Atrasados → Próximos), un punto sugerido si está a menos de 150 m, solo 4 a la vista con
 * «Ver todos», y buscador únicamente cuando hay muchos. Al elegir un punto la lista se pliega
 * en una fila con «Cambiar» y queda solo el texto.
 */
export function ModalIncidenciaRapida({
  abierto,
  puntosActivos,
  onCerrar,
}: {
  abierto: boolean;
  puntosActivos: PuntoActivoAgenda[];
  onCerrar: () => void;
}) {
  const router = useRouter();
  const [gps, setGps] = useState<{ lat: number; lng: number } | null>(null);
  const [buscandoGps, setBuscandoGps] = useState(false);
  const [puntoId, setPuntoId] = useState<number | null>(null);
  const [eligiendo, setEligiendo] = useState(true);
  const [verTodos, setVerTodos] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [enviada, setEnviada] = useState<{ puntoId: number; punto: string } | null>(null);
  const seleccionManualRef = useRef(false);
  const refTexto = useRef<HTMLTextAreaElement>(null);

  // Al abrir: reiniciar y pedir la ubicación (solo para ordenar; no se guarda).
  useEffect(() => {
    if (!abierto) return;
    let vigente = true;
    setGps(null);
    setPuntoId(null);
    setEligiendo(true);
    setVerTodos(false);
    setBusqueda("");
    setTexto("");
    setEnviando(false);
    setEnviada(null);
    seleccionManualRef.current = false;
    setBuscandoGps(true);
    obtenerUbicacion()
      .then((r) => {
        if (vigente && r.posicion) setGps({ lat: r.posicion.coords.latitude, lng: r.posicion.coords.longitude });
      })
      .finally(() => vigente && setBuscandoGps(false));
    return () => {
      vigente = false;
    };
  }, [abierto]);

  useEffect(() => {
    if (!abierto) return;
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && !enviando && onCerrar();
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [abierto, enviando, onCerrar]);

  const { lista, puntoSugeridoId } = useMemo(() => ordenarPuntosParaFoto(puntosActivos, gps), [puntosActivos, gps]);

  // Punto sugerido (cercano o único): se elige solo mientras la persona no haya tocado otro.
  useEffect(() => {
    if (!abierto || seleccionManualRef.current || puntoSugeridoId == null) return;
    setPuntoId(puntoSugeridoId);
    setEligiendo(false);
  }, [abierto, puntoSugeridoId]);

  const conBuscador = lista.length > BUSCAR_DESDE;
  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return lista;
    return lista.filter(
      (p) =>
        p.punto.toLowerCase().includes(q) ||
        p.campana.toLowerCase().includes(q) ||
        (p.direccion?.toLowerCase().includes(q) ?? false),
    );
  }, [lista, busqueda]);
  const recortar = !verTodos && !busqueda.trim() && filtrados.length > VISIBLES_INICIO + 1;
  const visibles = recortar ? filtrados.slice(0, VISIBLES_INICIO) : filtrados;
  const seleccionado = lista.find((p) => p.puntoId === puntoId) ?? null;

  if (!abierto) return null;

  function elegir(p: PuntoConDistancia) {
    seleccionManualRef.current = true;
    setPuntoId(p.puntoId);
    setEligiendo(false);
    requestAnimationFrame(() => refTexto.current?.focus());
  }

  function usarMotivo(m: string) {
    setTexto((t) => (t.trim() ? `${m}. ${t}` : `${m}. `));
    refTexto.current?.focus();
  }

  async function enviar() {
    if (!seleccionado || !texto.trim()) return;
    setEnviando(true);
    try {
      await desenvolver(reportarIncidencia(seleccionado.puntoId, texto));
      setEnviada({ puntoId: seleccionado.puntoId, punto: seleccionado.punto });
      router.refresh();
    } catch (err) {
      void avisar(err instanceof Error ? err.message : "No se pudo enviar la incidencia.");
    } finally {
      setEnviando(false);
    }
  }

  return createPortal(
    <div
      ref={atraparFoco}
      className="fixed inset-0 z-[3000] flex items-end justify-center sm:items-center sm:p-esp4"
      role="dialog"
      aria-modal="true"
      aria-label="Nueva incidencia"
    >
      <button
        type="button"
        aria-label="Cerrar"
        disabled={enviando}
        onClick={onCerrar}
        className="animate-velo-entrar fixed inset-0 bg-fondo-velo"
      />
      <div className="animate-hoja-subir sm:animate-modal-entrar relative flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-xl border border-borde-default bg-fondo-superficie shadow-elevado sm:max-w-md sm:rounded-xl">
        <div className="flex items-center border-b border-borde-default px-esp4 py-esp3">
          <h2 className="flex-1 text-titulo-panel text-texto-primario">
            {enviada ? "Incidencia enviada" : "Nueva incidencia"}
          </h2>
          <button
            type="button"
            disabled={enviando}
            onClick={onCerrar}
            aria-label="Cerrar"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-icono-secundario transition-colors duration-rapida ease-suave hover:bg-fondo-sutil active:scale-press disabled:opacity-50"
          >
            <Icono nombre="cerrar" size={20} />
          </button>
        </div>

        {enviada ? (
          <div className="flex flex-col gap-esp4 p-esp4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div className="flex items-start gap-esp3 rounded-lg border border-borde-default bg-fondo-exito-sutil px-esp3 py-esp3 text-sm text-texto-exito">
              <Icono nombre="check" size={20} className="mt-0.5 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-texto-primario">{enviada.punto}</p>
                <p className="mt-0.5 text-etiqueta">Administración ya está avisada.</p>
              </div>
            </div>
            <div className="flex flex-col gap-esp2 sm:flex-row">
              <Link
                href={`/app/punto/${enviada.puntoId}`}
                onClick={onCerrar}
                className="inline-flex min-h-11 flex-1 items-center justify-center rounded-lg border border-borde-default bg-fondo-superficie px-esp4 text-etiqueta text-texto-primario transition-colors duration-rapida ease-suave hover:bg-fondo-sutil active:scale-press md:min-h-[42px]"
              >
                Ver punto
              </Link>
              <Boton type="button" className="flex-1" onClick={onCerrar}>
                Listo
              </Boton>
            </div>
          </div>
        ) : (
          <>
            <div className="flex min-h-0 flex-1 flex-col gap-esp4 overflow-y-auto p-esp4">
              {/* Paso 1: el punto */}
              <section className="flex flex-col gap-esp2" aria-labelledby="incidencia-donde">
                <div className="flex items-baseline justify-between gap-esp2">
                  <p id="incidencia-donde" className="text-etiqueta font-medium text-texto-primario">
                    ¿En qué punto?
                  </p>
                  {eligiendo && (
                    <span className="text-micro text-texto-terciario">
                      {buscandoGps ? "Buscando los más cercanos…" : gps ? "Ordenados por cercanía" : "Ordenados por fecha"}
                    </span>
                  )}
                </div>

                {!eligiendo && seleccionado ? (
                  <div className="flex min-h-[54px] items-center gap-esp3 rounded-lg border border-borde-foco bg-fondo-marca-sutil/60 px-esp3 py-esp2">
                    <Icono nombre="ubicacion" size={18} className="shrink-0 text-icono-marca" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-texto-primario">{seleccionado.punto}</span>
                      <span className="block truncate text-xs text-texto-terciario">
                        {seleccionado.campana}
                        {seleccionado.direccion ? ` · ${seleccionado.direccion}` : ""}
                      </span>
                    </span>
                    {lista.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setEligiendo(true)}
                        className="min-h-11 shrink-0 rounded-md px-esp2 text-etiqueta font-semibold text-texto-marca hover:bg-fondo-marca-sutil md:min-h-8"
                      >
                        Cambiar
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    {conBuscador && (
                      <div className="relative">
                        <Icono
                          nombre="buscar"
                          size={16}
                          className="pointer-events-none absolute left-esp3 top-1/2 -translate-y-1/2 text-icono-secundario"
                        />
                        <input
                          type="search"
                          value={busqueda}
                          onChange={(e) => setBusqueda(e.target.value)}
                          placeholder="Buscar punto, campaña o dirección…"
                          aria-label="Buscar punto"
                          className="h-11 w-full rounded-lg border border-borde-campo bg-fondo-superficie pl-9 pr-esp3 text-sm text-texto-primario placeholder:text-texto-terciario md:h-10"
                        />
                      </div>
                    )}
                    <div className="flex flex-col gap-esp1" role="list">
                      {visibles.map((p) => (
                        <FilaPunto
                          key={p.asignacionId}
                          punto={p}
                          activo={p.puntoId === puntoId}
                          sugerido={p.puntoId === puntoSugeridoId}
                          onElegir={() => elegir(p)}
                        />
                      ))}
                      {filtrados.length === 0 && (
                        <p className="rounded-lg border border-dashed border-borde-default px-esp3 py-esp4 text-center text-xs text-texto-terciario">
                          No hay puntos que coincidan con la búsqueda.
                        </p>
                      )}
                      {recortar && (
                        <button
                          type="button"
                          onClick={() => setVerTodos(true)}
                          className="min-h-11 rounded-lg text-etiqueta font-semibold text-texto-marca hover:bg-fondo-marca-sutil"
                        >
                          Ver todos mis puntos ({filtrados.length})
                        </button>
                      )}
                    </div>
                  </>
                )}
              </section>

              {/* Paso 2: qué ha pasado (aparece cuando ya hay punto) */}
              {!eligiendo && seleccionado && (
                <section className="animate-estado-entrar flex flex-col gap-esp2" aria-labelledby="incidencia-que">
                  <label id="incidencia-que" htmlFor="incidencia-texto" className="text-etiqueta font-medium text-texto-primario">
                    ¿Qué ha pasado?
                  </label>
                  <div className="flex flex-wrap gap-esp1">
                    {MOTIVOS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => usarMotivo(m)}
                        className="min-h-9 rounded-completo border border-borde-default bg-fondo-superficie px-esp3 text-micro font-medium text-texto-secundario transition-colors duration-rapida ease-suave hover:bg-fondo-sutil active:scale-press"
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  <textarea
                    id="incidencia-texto"
                    ref={refTexto}
                    value={texto}
                    onChange={(e) => setTexto(e.target.value)}
                    placeholder="Cuenta brevemente qué ocurre"
                    rows={3}
                    className="rounded-lg border border-borde-campo px-esp3 py-esp2 text-sm outline-none focus:border-borde-foco"
                  />
                </section>
              )}
            </div>

            <div className="border-t border-borde-default bg-fondo-superficie px-esp4 py-esp3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <Boton
                type="button"
                variante="peligro"
                cargando={enviando}
                disabled={!seleccionado || eligiendo || !texto.trim() || enviando}
                onClick={enviar}
                className="w-full"
              >
                {enviando ? "Enviando…" : "Enviar incidencia"}
              </Boton>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

function FilaPunto({
  punto: p,
  activo,
  sugerido,
  onElegir,
}: {
  punto: PuntoConDistancia;
  activo: boolean;
  sugerido: boolean;
  onElegir: () => void;
}) {
  const cercano = p.distanciaMetros != null && p.distanciaMetros <= UMBRAL_AUTO_SELECCION_METROS;
  return (
    <button
      type="button"
      role="listitem"
      aria-current={activo || undefined}
      onClick={onElegir}
      className={cn(
        "flex min-h-[54px] w-full items-center gap-esp3 rounded-lg border px-esp3 py-esp2 text-left transition-colors duration-rapida ease-suave active:scale-press",
        activo ? "border-borde-foco bg-fondo-marca-sutil/60" : "border-borde-default bg-fondo-superficie hover:bg-fondo-sutil",
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-texto-primario">{p.punto}</span>
        <span className="block truncate text-xs text-texto-terciario">
          {p.campana}
          {p.direccion ? ` · ${p.direccion}` : ""}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-esp1">
        {sugerido && cercano && (
          <span className="inline-flex rounded-completo bg-fondo-exito-sutil px-2 py-0.5 text-micro font-semibold text-texto-exito">
            Estás aquí
          </span>
        )}
        {p.distanciaMetros != null && !(sugerido && cercano) ? (
          <span className="tabular-nums inline-flex rounded-completo bg-fondo-sutil px-2 py-0.5 text-micro font-semibold text-texto-secundario">
            {formatearDistancia(p.distanciaMetros)}
          </span>
        ) : p.distanciaMetros == null && p.esHoy ? (
          <span className="inline-flex rounded-completo bg-fondo-marca-sutil px-2 py-0.5 text-micro font-semibold text-texto-marca">
            Hoy
          </span>
        ) : p.distanciaMetros == null && p.esAtrasado ? (
          <span className="inline-flex rounded-completo bg-fondo-peligro-sutil px-2 py-0.5 text-micro font-semibold text-texto-peligro">
            Atrasado
          </span>
        ) : null}
        <Icono nombre="chevron" size={16} className="text-icono-secundario" />
      </span>
    </button>
  );
}
