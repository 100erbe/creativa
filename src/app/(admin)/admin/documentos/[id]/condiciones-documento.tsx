"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Boton } from "@/components/ui/boton";
import { Icono } from "@/components/ui/iconos";
import { BotonSalirBorrador } from "@/components/admin/boton-salir-borrador";
import { cn } from "@/lib/cn";
import {
  LIQUIDACIONES_ABONO,
  admiteCuentaCobro,
  etiquetaCuentaCobro,
  etiquetaReglaVencimiento,
  faltaFormaPagoDocumento,
  formatearIban,
  requiereFormaPago,
  resolverVencimientoDefecto,
  textoLiquidacionAbono,
  type CuentaBancaria,
  type LiquidacionAbono,
  type ReglaVencimiento,
} from "@/lib/documentos";
import { guardarCabecera } from "./acciones";
import { CAMPO } from "@/components/ui/panel-busqueda";
import { desenvolver } from "@/lib/accion";
import { useAccion } from "@/lib/use-accion";
import { useCambiosPendientes } from "@/lib/cambios-pendientes";
import { leerNumero } from "@/lib/numeros";
import { hoyEnEspana } from "@/lib/redondeo";

// Fecha de hoy en España (antes era la de UTC: de 0 a 2 h salía el día anterior).
export const hoy = () => hoyEnEspana();

/**
 * Cambios de «Condiciones» aún sin guardar y estado en vivo de la forma de pago.
 * Las condiciones y el botón de emitir son formularios distintos: gracias a este contexto,
 * «Emitir» guarda antes lo cambiado y el aviso/bloqueo reacciona al instante al elegir forma de pago.
 */
type GuardarPendiente = (() => Promise<void>) | null;
export const ContextoCondiciones = createContext<{
  guardarPendiente: GuardarPendiente;
  registrar: (guardar: GuardarPendiente) => void;
  faltaFormaPago: boolean;
  setFaltaFormaPago: (falta: boolean) => void;
  enfocarFormaPago: () => void;
  registrarEnfoqueFormaPago: (fn: (() => void) | null) => void;
  /** Forma de pago elegida ahora mismo en «Condiciones» (guardada o no), para recordarla al emitir. */
  formaPagoElegida: FormaPagoElegida | null;
  setFormaPagoElegida: (forma: FormaPagoElegida | null) => void;
} | null>(null);

export type FormaPagoElegida = { nombre: string; texto: string | null };

export function ProveedorCondiciones({
  children,
  faltaFormaPagoInicial = false,
}: {
  children: React.ReactNode;
  faltaFormaPagoInicial?: boolean;
}) {
  const [guardarPendiente, setGuardarPendiente] = useState<GuardarPendiente>(null);
  const [faltaFormaPago, setFaltaFormaPago] = useState(faltaFormaPagoInicial);
  const [formaPagoElegida, setFormaPagoElegida] = useState<FormaPagoElegida | null>(null);
  const enfoqueRef = useRef<(() => void) | null>(null);
  const registrar = useCallback((guardar: GuardarPendiente) => setGuardarPendiente(() => guardar), []);
  const registrarEnfoqueFormaPago = useCallback((fn: (() => void) | null) => {
    enfoqueRef.current = fn;
  }, []);
  const enfocarFormaPago = useCallback(() => {
    enfoqueRef.current?.();
  }, []);
  return (
    <ContextoCondiciones.Provider
      value={{
        guardarPendiente,
        registrar,
        faltaFormaPago,
        setFaltaFormaPago,
        enfocarFormaPago,
        registrarEnfoqueFormaPago,
        formaPagoElegida,
        setFormaPagoElegida,
      }}
    >
      {children}
    </ContextoCondiciones.Provider>
  );
}

/** Aviso en cabecera de borrador cuando a una factura le falta la forma de pago. */
export function AvisoFormaPagoDocumento() {
  const ctx = useContext(ContextoCondiciones);
  if (!ctx?.faltaFormaPago) return null;
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-esp3 rounded-lg border border-borde-aviso bg-fondo-aviso-sutil px-esp4 py-esp3"
    >
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-borde-aviso bg-fondo-superficie text-texto-aviso">
        <Icono nombre="alerta" size={18} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-texto-primario">Falta la forma de pago</p>
        <p className="text-xs text-texto-secundario">
          Es obligatorio elegir una forma de pago en «Condiciones» antes de emitir la factura.
        </p>
      </div>
      <Boton type="button" tamano="s" variante="secundario" onClick={ctx.enfocarFormaPago}>
        Elegir forma de pago
      </Boton>
    </div>
  );
}

/** Barra fija inferior en móvil para borradores: lleva directo a forma de pago si falta, o a emitir. */
export function BarraMovilBorrador({ total }: { total: string }) {
  const ctx = useContext(ContextoCondiciones);
  const falta = ctx?.faltaFormaPago ?? false;
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 flex items-center gap-esp3 border-t border-borde-default bg-fondo-superficie px-esp4 pt-esp3 pb-[calc(env(safe-area-inset-bottom)+12px)] shadow-elevado xl:hidden print:hidden">
      <div className="min-w-0 flex-1">
        <p className="text-xs text-texto-terciario">{falta ? "Falta forma de pago" : "Total"}</p>
        <p className="text-lg font-semibold leading-tight text-texto-primario">{total}</p>
      </div>
      {falta ? (
        <Boton type="button" onClick={() => ctx?.enfocarFormaPago()}>
          Elegir forma de pago
        </Boton>
      ) : (
        <a
          href="#acciones"
          className="inline-flex h-11 items-center rounded-md bg-fondo-marca px-esp5 text-sm font-medium text-texto-sobre-marca transition-colors duration-rapida ease-suave hover:bg-fondo-marca-hover active:scale-press"
        >
          Revisar y emitir
        </a>
      )}
    </div>
  );
}

/** Botón «Salir» en el paso 4 (borrador): si hay cambios en «Condiciones», los guarda al elegir conservar. */
export function BotonSalirConCondiciones({ documentoId }: { documentoId: number }) {
  const guardarPendiente = useContext(ContextoCondiciones)?.guardarPendiente ?? null;
  return <BotonSalirBorrador documentoId={documentoId} antesDeGuardar={guardarPendiente} />;
}

/** Plazos que ofrece la forma de pago aplazada (p. ej. 30, 60, 90 días); el selector de fecha sigue disponible. */
function PlazosRapidos({
  plazos,
  elegido,
  alElegir,
}: {
  plazos: number[];
  elegido: number | null;
  alElegir: (dias: number | null) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-1" role="group" aria-label="Plazo del resto">
        {plazos.map((dias) => {
          const activo = elegido === dias;
          return (
            <button
              key={dias}
              type="button"
              onClick={() => alElegir(activo ? null : dias)}
              aria-pressed={activo}
              className={
                activo
                  ? "h-8 rounded-md border border-borde-marca bg-fondo-marca-sutil px-esp2 text-xs font-medium text-texto-marca transition-colors duration-rapida ease-suave active:scale-press"
                  : "h-8 rounded-md border border-borde-default px-esp2 text-xs text-texto-secundario transition-colors duration-rapida ease-suave hover:bg-fondo-sutil active:scale-press"
              }
            >
              {dias} d
            </button>
          );
        })}
      </div>
      <span className="text-xs text-texto-terciario">
        {elegido ? `Resto a ${elegido} días desde la emisión.` : "Plazo del resto, o elige una fecha."}
      </span>
    </div>
  );
}

/** Condiciones de un borrador: vencimiento, forma de pago, cuenta bancaria, retención y textos del documento. */
export function CondicionesDocumento({
  documentoId,
  tipo,
  inicial,
  formasPago,
  formaPagoSugerida = null,
  cuentas = [],
  cuentaDefecto = null,
  vencimientoCliente = null,
  vencimientoGeneral = { dias: 30 },
  abono = null,
}: {
  documentoId: number;
  tipo: string;
  inicial: {
    fechaVencimiento: string | null;
    plazoDias: number | null;
    validoHasta: string | null;
    formaPagoId: number | null;
    cuentaCobroId: number | null;
    textoFormaPago?: string | null;
    retencionPct: number;
    campana: string | null;
    descripcion: string | null;
    notasCliente: string | null;
    liquidacionAbono?: LiquidacionAbono | null;
  };
  formasPago: {
    id: number;
    nombre: string;
    dias_vencimiento: number;
    plazos_dias: number[];
    texto_factura?: string | null;
    vencimiento_dia_mes?: number | null;
  }[];
  /** Forma de la ficha del cliente (o la por defecto): se propone si una factura en borrador no tiene. */
  formaPagoSugerida?: number | null;
  cuentas?: CuentaBancaria[];
  cuentaDefecto?: CuentaBancaria | null;
  vencimientoCliente?: ReglaVencimiento | null;
  vencimientoGeneral?: ReglaVencimiento;
  /** Rectificativa en negativo: en vez de forma de pago se elige compensación o reembolso. */
  abono?: { facturaRectificada: string | null } | null;
}) {
  const { router, pendiente, error, ejecutar } = useAccion();
  const refFormaPago = useRef<HTMLSelectElement>(null);
  const [guardado, setGuardado] = useState(false);
  const [fechaVencimiento, setFechaVencimiento] = useState(inicial.fechaVencimiento ?? "");
  const [plazoDias, setPlazoDias] = useState<number | null>(inicial.plazoDias);
  const [validoHasta, setValidoHasta] = useState(inicial.validoHasta ?? "");
  const [formaPagoId, setFormaPagoId] = useState(() => {
    const forma = inicial.formaPagoId ?? (requiereFormaPago(tipo) ? formaPagoSugerida : null);
    return forma ? String(forma) : "";
  });
  const [cuentaCobroId, setCuentaCobroId] = useState(inicial.cuentaCobroId ? String(inicial.cuentaCobroId) : "");
  const [retencion, setRetencion] = useState(String(inicial.retencionPct).replace(".", ","));
  const [campana, setCampana] = useState(inicial.campana ?? "");
  const [descripcion, setDescripcion] = useState(inicial.descripcion ?? "");
  const [notas, setNotas] = useState(inicial.notasCliente ?? "");
  const [liquidacion, setLiquidacion] = useState<LiquidacionAbono>(inicial.liquidacionAbono ?? "compensacion");

  const num = (v: string) => (v.trim() === "" ? 0 : leerNumero(v));
  const area =
    "rounded-lg border border-borde-campo bg-fondo-superficie px-esp3 py-esp2 text-base text-texto-primario outline-none focus:border-borde-foco md:text-sm";
  const etiqueta = "flex flex-col gap-1 text-xs font-medium text-texto-secundario";
  const esPresupuesto = tipo === "presupuesto";
  const pideFormaPago = requiereFormaPago(tipo);
  const faltaFormaPago = faltaFormaPagoDocumento(tipo, formaPagoId);
  const muestraCuentaCobro = admiteCuentaCobro(tipo);
  const formaSeleccionada = formasPago.find((f) => String(f.id) === formaPagoId);
  // Plazos a elegir: solo si la forma de pago es aplazada (y no en presupuestos).
  const plazosForma = esPresupuesto ? [] : (formaSeleccionada?.plazos_dias ?? []);
  const defectoVencimiento = resolverVencimientoDefecto({
    cliente: vencimientoCliente,
    diasFormaPago: formaSeleccionada?.dias_vencimiento ?? null,
    diaMesFormaPago: formaSeleccionada?.vencimiento_dia_mes ?? null,
    general: vencimientoGeneral,
  });
  const textoOrigenVencimiento =
    defectoVencimiento.origen === "cliente"
      ? "ficha del cliente"
      : defectoVencimiento.origen === "forma_pago"
        ? "forma de pago"
        : "ajuste general";

  const datos = {
    fechaVencimiento,
    plazoDias: plazosForma.includes(plazoDias ?? -1) ? plazoDias : null,
    validoHasta,
    formaPagoId: formaPagoId ? Number(formaPagoId) : null,
    cuentaCobroId: cuentaCobroId ? Number(cuentaCobroId) : null,
    retencionPct: num(retencion),
    campana,
    descripcion,
    notasCliente: notas,
    ...(abono ? { liquidacionAbono: liquidacion } : {}),
  };
  // ¿Hay algo cambiado respecto a lo guardado? (un número mal escrito cuenta como cambio: al guardar dará error)
  const sinCambios =
    datos.fechaVencimiento === (inicial.fechaVencimiento ?? "") &&
    datos.plazoDias === inicial.plazoDias &&
    datos.validoHasta === (inicial.validoHasta ?? "") &&
    datos.formaPagoId === inicial.formaPagoId &&
    datos.cuentaCobroId === inicial.cuentaCobroId &&
    datos.retencionPct === inicial.retencionPct &&
    datos.campana.trim() === (inicial.campana ?? "") &&
    datos.descripcion.trim() === (inicial.descripcion ?? "") &&
    datos.notasCliente.trim() === (inicial.notasCliente ?? "") &&
    (!abono || liquidacion === inicial.liquidacionAbono);
  const claveDatos = JSON.stringify(datos);
  // Al salir de la página se guarda solo lo que ha cambiado la persona: la forma de pago propuesta en un
  // borrador que no tiene también difiere de lo guardado, pero no es un cambio suyo.
  const [claveReferencia, setClaveReferencia] = useState(claveDatos);
  useEffect(() => {
    if (sinCambios) setClaveReferencia(claveDatos);
  }, [sinCambios, claveDatos]);
  useCambiosPendientes(!sinCambios && claveDatos !== claveReferencia, {
    guardar: async () => {
      await desenvolver(guardarCabecera(documentoId, datos));
    },
  });

  // Se avisa a «Emitir» de que hay cambios por guardar y de si falta la forma de pago.
  const contexto = useContext(ContextoCondiciones);
  const registrar = contexto?.registrar;
  const setFaltaFormaPago = contexto?.setFaltaFormaPago;
  const registrarEnfoqueFormaPago = contexto?.registrarEnfoqueFormaPago;
  useEffect(() => {
    if (!registrar) return;
    registrar(sinCambios ? null : () => desenvolver(guardarCabecera(documentoId, JSON.parse(claveDatos))));
    return () => registrar(null);
  }, [registrar, sinCambios, claveDatos, documentoId]);

  useEffect(() => {
    if (!setFaltaFormaPago) return;
    setFaltaFormaPago(faltaFormaPago);
    return () => setFaltaFormaPago(false);
  }, [setFaltaFormaPago, faltaFormaPago]);

  const setFormaPagoElegida = contexto?.setFormaPagoElegida;
  const nombreFormaElegida = formaSeleccionada?.nombre ?? null;
  const textoFormaElegida = formaSeleccionada?.texto_factura ?? null;
  useEffect(() => {
    if (!setFormaPagoElegida) return;
    setFormaPagoElegida(nombreFormaElegida ? { nombre: nombreFormaElegida, texto: textoFormaElegida } : null);
    return () => setFormaPagoElegida(null);
  }, [setFormaPagoElegida, nombreFormaElegida, textoFormaElegida]);

  useEffect(() => {
    if (!registrarEnfoqueFormaPago) return;
    registrarEnfoqueFormaPago(() => {
      const el = refFormaPago.current;
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.focus({ preventScroll: true });
    });
    return () => registrarEnfoqueFormaPago(null);
  }, [registrarEnfoqueFormaPago]);

  return (
    <form
      className="flex flex-col gap-esp3"
      onSubmit={(e) => {
        e.preventDefault();
        setGuardado(false);
        ejecutar(async () => {
          await desenvolver(guardarCabecera(documentoId, datos));
          setGuardado(true);
          router.refresh();
        });
      }}
    >
      {abono ? (
        <fieldset className="flex flex-col gap-esp2">
          <legend className="mb-1 text-xs font-medium text-texto-secundario">Cómo se devuelve el abono al cliente</legend>
          {LIQUIDACIONES_ABONO.map((l) => (
            <label key={l.clave} className="flex items-start gap-esp2 text-sm text-texto-primario">
              <input
                type="radio"
                name="liquidacion-abono"
                value={l.clave}
                checked={liquidacion === l.clave}
                onChange={() => setLiquidacion(l.clave)}
                className="mt-1"
              />
              <span>
                {l.texto}
                <span className="block text-xs text-texto-terciario">{l.ayuda}</span>
              </span>
            </label>
          ))}
          <p className="text-xs text-texto-terciario">
            En el documento: «
            {textoLiquidacionAbono(
              liquidacion,
              abono.facturaRectificada,
              liquidacion === "reembolso" ? fechaVencimiento : null,
            )}
            ».
          </p>
        </fieldset>
      ) : (
        <>
          <label className={etiqueta}>
            <span>Forma de pago{pideFormaPago ? " *" : ""}</span>
            <select
              ref={refFormaPago}
              id="forma-pago-documento"
              value={formaPagoId}
              aria-invalid={faltaFormaPago || undefined}
              onChange={(e) => {
                setFormaPagoId(e.target.value);
                setPlazoDias(null);
              }}
              className={cn(CAMPO, faltaFormaPago && "bg-fondo-aviso-sutil ring-2 ring-borde-aviso")}
            >
              {pideFormaPago ? (
                <option value="" disabled>
                  Elige una forma de pago…
                </option>
              ) : (
                <option value="">Sin especificar</option>
              )}
              {formasPago.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nombre}
                </option>
              ))}
            </select>
            {faltaFormaPago && (
              <span role="alert" className="text-xs font-medium text-texto-aviso">
                {formasPago.length === 0 ? (
                  <>
                    No hay formas de pago configuradas.{" "}
                    <Link href="/admin/ajustes/pagos" className="text-texto-marca hover:underline">
                      Añade una en Ajustes
                    </Link>
                    .
                  </>
                ) : (
                  "Obligatorio antes de emitir la factura."
                )}
              </span>
            )}
            {faltaFormaPago && inicial.textoFormaPago && (
              <span className="text-xs font-normal text-texto-terciario">
                Texto anterior: «{inicial.textoFormaPago}».
              </span>
            )}
          </label>
          {muestraCuentaCobro && (
            <label className={etiqueta}>
              <span>Cuenta de cobro (IBAN)</span>
              <select
                id="cuenta-cobro-documento"
                value={cuentaCobroId}
                onChange={(e) => setCuentaCobroId(e.target.value)}
                className={CAMPO}
              >
                <option value="">
                  {cuentaDefecto ? `Por defecto (${etiquetaCuentaCobro(cuentaDefecto)})` : "Sin especificar"}
                </option>
                {cuentas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.banco} · {formatearIban(c.iban)}
                    {c.por_defecto ? " (por defecto)" : ""}
                    {!c.activa ? " (inactiva)" : ""}
                  </option>
                ))}
              </select>
              {cuentas.every((c) => !c.activa) && (
                <span className="text-xs font-normal text-texto-terciario">
                  No hay cuentas bancarias activas.{" "}
                  <Link href="/admin/ajustes/pagos" className="text-texto-marca hover:underline">
                    Añade una en Ajustes
                  </Link>
                  .
                </span>
              )}
            </label>
          )}
        </>
      )}
      <div className="grid grid-cols-2 gap-esp3">
        {abono ? (
          liquidacion === "reembolso" ? (
            <label className={etiqueta}>
              Fecha prevista del reembolso
              <input
                type="date"
                value={fechaVencimiento}
                onChange={(e) => setFechaVencimiento(e.target.value)}
                className={CAMPO}
              />
            </label>
          ) : null
        ) : esPresupuesto ? (
          <label className={etiqueta}>
            Válido hasta
            <input type="date" value={validoHasta} onChange={(e) => setValidoHasta(e.target.value)} className={CAMPO} />
          </label>
        ) : (
          <label className={etiqueta}>
            Vencimiento
            <input
              type="date"
              value={fechaVencimiento}
              onChange={(e) => {
                setFechaVencimiento(e.target.value);
                setPlazoDias(null);
              }}
              className={CAMPO}
            />
          </label>
        )}
        {!abono && (
          <div className="flex items-end pb-1">
            {plazosForma.length > 0 ? (
              <PlazosRapidos
                plazos={plazosForma}
                elegido={plazoDias}
                alElegir={(dias) => {
                  setPlazoDias(dias);
                  if (dias) setFechaVencimiento("");
                }}
              />
            ) : esPresupuesto ? (
              <span className="pb-1 text-xs text-texto-terciario">Vacío = se calcula al emitir.</span>
            ) : (
              <span className="pb-1 text-xs text-texto-terciario">
                Vacío = {etiquetaReglaVencimiento(defectoVencimiento.regla).toLowerCase()} ({textoOrigenVencimiento}).
              </span>
            )}
          </div>
        )}
        <label className={etiqueta}>
          Retención IRPF (%)
          <input value={retencion} onChange={(e) => setRetencion(e.target.value)} inputMode="decimal" className={CAMPO} />
        </label>
      </div>
      <label className={etiqueta}>
        Campaña / artista (sale en el documento)
        <input value={campana} onChange={(e) => setCampana(e.target.value)} className={CAMPO} />
      </label>
      <label className={etiqueta}>
        Descripción
        <textarea value={descripcion} onChange={(e) => setDescripcion(e.target.value)} rows={2} className={area} />
      </label>
      <label className={etiqueta}>
        Notas para el cliente
        <textarea value={notas} onChange={(e) => setNotas(e.target.value)} rows={2} className={area} />
      </label>
      <div className="flex items-center gap-esp3">
        <Boton type="submit" variante="secundario" cargando={pendiente}>
          Guardar condiciones
        </Boton>
        {guardado && !error && (
          <span className="animate-estado-entrar text-xs text-texto-exito" role="status">
            Guardado
          </span>
        )}
      </div>
      {error && <p className="text-xs text-texto-peligro">{error}</p>}
    </form>
  );
}
