"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Boton } from "@/components/ui/boton";
import { Campo } from "@/components/ui/campo";
import { Icono } from "@/components/ui/iconos";
import { cn } from "@/lib/cn";
import { desenvolver } from "@/lib/accion";
import { euros, fechaNumerica } from "@/lib/formato";
import { separarEmails } from "@/lib/reclamacion";
import { crearBorradorReclamacion, crearReclamacionWhatsapp } from "./acciones-reclamacion";
import { atraparFoco } from "@/lib/trampa-foco";

export type FacturaInsoluta = { id: number; numero: string; fecha: string; saldo: number; vencimiento: string; archivo: string };
export type TelefonoContacto = { etiqueta: string; numero: string };

type EstadoArchivo = "espera" | "preparando" | "listo" | "error";
type Canal = "email" | "whatsapp";

type Props = {
  clienteId: number;
  razonSocial: string;
  insolutas: FacturaInsoluta[];
  totalAReclamar: number;
  archivoEstado: string;
  destinatarios: string[];
  telefonos: TelefonoContacto[];
  asunto: string;
  cuerpo: string;
  mensajeWhatsapp: string;
  /** Cuenta de Gmail conectada, o null. */
  gmail: string | null;
};

/**
 * Botón «Reclamar impagadas» y su ventana:
 * - Canal Email (Gmail): prepara los PDF y los envía desde Gmail, o deja un borrador con adjuntos.
 * - Canal WhatsApp: genera un enlace seguro temporal (/r/<token>) con el estado de cuenta y los PDF,
 *   registra el aviso y abre la chat de WhatsApp (wa.me) con el mensaje ya preparado.
 */
export function ReclamarImpagadas(p: Props) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [canal, setCanal] = useState<Canal>(p.gmail ? "email" : "whatsapp");
  const [para, setPara] = useState(p.destinatarios.join(", "));
  const [asunto, setAsunto] = useState(p.asunto);
  const [cuerpo, setCuerpo] = useState(p.cuerpo);
  const [telefono, setTelefono] = useState(p.telefonos[0]?.numero ?? "");
  const [mensajeWa, setMensajeWa] = useState(p.mensajeWhatsapp);
  const [estados, setEstados] = useState<Record<string, EstadoArchivo>>({});
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [hechoEmail, setHechoEmail] = useState<{ url: string; remitente: string; enviada: boolean } | null>(null);
  const [modoEmail, setModoEmail] = useState<"enviar" | "borrador">("enviar");
  const [hechoWa, setHechoWa] = useState<{
    token: string;
    urlEnlace: string;
    mensajeFinal: string;
    whatsappUrl: string;
  } | null>(null);

  const archivos: { clave: string; archivo: "estado" | number; nombre: string; detalle: string }[] = [
    { clave: "estado", archivo: "estado", nombre: `${p.archivoEstado}.pdf`, detalle: "Todas las facturas del cliente y el total vencido" },
    ...p.insolutas.map((f) => ({
      clave: String(f.id),
      archivo: f.id,
      nombre: `${f.archivo}.pdf`,
      detalle: `${fechaNumerica(f.fecha)} · pendiente ${euros(f.saldo)} · vencida el ${fechaNumerica(f.vencimiento)}`,
    })),
  ];

  useEffect(() => {
    if (!abierto) return;
    const alTeclear = (e: KeyboardEvent) => e.key === "Escape" && !trabajando && setAbierto(false);
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [abierto, trabajando]);

  function abrir() {
    setEstados({});
    setError(null);
    setCopiado(false);
    setHechoEmail(null);
    setHechoWa(null);
    setAbierto(true);
  }

  async function crearEmail(enviar: boolean) {
    setError(null);
    setModoEmail(enviar ? "enviar" : "borrador");
    const destinatarios = separarEmails(para);
    if (destinatarios.length === 0) {
      setError("Pon al menos un destinatario.");
      return;
    }
    setTrabajando(true);
    const lote = crypto.randomUUID();
    try {
      for (const a of archivos) {
        setEstados((e) => ({ ...e, [a.clave]: "preparando" }));
        const respuesta = await fetch(`/api/clientes/${p.clienteId}/reclamacion/pdf`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lote, archivo: a.archivo }),
        });
        if (!respuesta.ok) {
          setEstados((e) => ({ ...e, [a.clave]: "error" }));
          const { error: motivo } = (await respuesta.json().catch(() => ({}))) as { error?: string };
          throw new Error(`No se ha podido preparar «${a.nombre}»: ${motivo ?? `HTTP ${respuesta.status}`}`);
        }
        setEstados((e) => ({ ...e, [a.clave]: "listo" }));
      }
      const resultado = await desenvolver(
        crearBorradorReclamacion(p.clienteId, lote, {
          para: destinatarios,
          asunto,
          cuerpo,
          documentos: p.insolutas.map((f) => f.id),
          enviar,
        }),
      );
      setHechoEmail(resultado);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : enviar ? "No se ha podido enviar el email." : "No se ha podido crear el borrador.");
    } finally {
      setTrabajando(false);
    }
  }

  async function enviarWhatsapp() {
    setError(null);
    if (!telefono.trim()) {
      setError("Indica el número de teléfono del cliente.");
      return;
    }
    setTrabajando(true);
    try {
      const resultado = await desenvolver(
        crearReclamacionWhatsapp(p.clienteId, {
          telefono,
          mensaje: mensajeWa,
          documentos: p.insolutas.map((f) => f.id),
        }),
      );
      setHechoWa(resultado);
      router.refresh();
      // Abre WhatsApp directamente (si el navegador bloquea la ventana, queda el botón grande abajo).
      window.open(resultado.whatsappUrl, "_blank", "noopener,noreferrer");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se ha podido preparar la reclamación por WhatsApp.");
    } finally {
      setTrabajando(false);
    }
  }

  async function copiarTexto(texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      setError("No se pudo copiar al portapapeles.");
    }
  }

  const listos = archivos.filter((a) => estados[a.clave] === "listo").length;
  const finalizado = Boolean(hechoEmail || hechoWa);

  return (
    <>
      <Boton variante="critico" onClick={abrir}>
        <Icono nombre="enviar" size={16} />
        Reclamar impagadas
      </Boton>

      {abierto && (
        <div
          ref={atraparFoco}
          className="fixed inset-0 z-[2500] flex items-end justify-center sm:items-center sm:p-esp4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-reclamar"
        >
          <button
            type="button"
            aria-label="Cerrar"
            className="animate-velo-entrar absolute inset-0 cursor-default bg-fondo-velo"
            onClick={() => !trabajando && setAbierto(false)}
          />
          <div className="animate-hoja-subir sm:animate-modal-entrar relative flex max-h-[92dvh] w-full flex-col gap-esp4 overflow-y-auto rounded-t-xl border border-borde-default bg-fondo-superficie p-esp5 shadow-elevado sm:max-w-2xl sm:rounded-xl">
            <div className="flex items-start gap-esp3">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-texto-terciario">{p.razonSocial}</p>
                <h2 id="titulo-reclamar" className="text-titulo-panel text-texto-primario">
                  Reclamar facturas impagadas
                </h2>
                <p className="tabular-nums text-sm text-texto-secundario">
                  {p.insolutas.length} factura{p.insolutas.length === 1 ? "" : "s"} vencida
                  {p.insolutas.length === 1 ? "" : "s"} · total{" "}
                  <strong className="text-texto-critico">{euros(p.totalAReclamar)}</strong>
                </p>
              </div>
              <button
                type="button"
                aria-label="Cerrar"
                disabled={trabajando}
                onClick={() => setAbierto(false)}
                className="rounded-md p-esp1 text-icono-default transition-colors duration-rapida ease-suave hover:bg-fondo-sutil active:scale-press disabled:opacity-50"
              >
                <Icono nombre="cerrar" size={20} />
              </button>
            </div>

            {/* Selector de canal */}
            {!finalizado && (
              <div
                role="tablist"
                aria-label="Canal de reclamación"
                className="grid grid-cols-2 rounded-lg border border-borde-default bg-fondo-sutil p-1 text-sm"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={canal === "email"}
                  disabled={trabajando}
                  onClick={() => {
                    setCanal("email");
                    setError(null);
                  }}
                  className={cn(
                    "flex h-9 items-center justify-center gap-esp2 rounded-md font-medium transition-colors",
                    canal === "email"
                      ? "bg-fondo-superficie text-texto-primario shadow-xs"
                      : "text-texto-secundario hover:text-texto-primario",
                  )}
                >
                  <Icono nombre="enviar" size={15} />
                  Email (Gmail)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={canal === "whatsapp"}
                  disabled={trabajando}
                  onClick={() => {
                    setCanal("whatsapp");
                    setError(null);
                  }}
                  className={cn(
                    "flex h-9 items-center justify-center gap-esp2 rounded-md font-medium transition-colors",
                    canal === "whatsapp"
                      ? "bg-fondo-superficie text-texto-primario shadow-xs"
                      : "text-texto-secundario hover:text-texto-primario",
                  )}
                >
                  <Icono nombre="telefono" size={15} />
                  WhatsApp
                </button>
              </div>
            )}

            {hechoEmail ? (
              <div className="animate-estado-entrar flex flex-col gap-esp3 rounded-md border border-borde-exito bg-fondo-exito-sutil px-esp4 py-esp4" role="status">
                <p className="text-sm font-semibold text-texto-exito">
                  {hechoEmail.enviada ? `Email enviado desde ${hechoEmail.remitente}` : `Borrador creado en Gmail (${hechoEmail.remitente})`}
                </p>
                <p className="text-sm text-texto-primario">
                  {hechoEmail.enviada
                    ? "El cliente ya lo tiene con el estado de cuenta y las facturas adjuntos. Queda una copia en «Enviados» de Gmail."
                    : "Ábrelo, revísalo y pulsa «Enviar» en Gmail. El estado de cuenta y las facturas ya van adjuntos."}
                </p>
                <div className="flex flex-wrap gap-esp2">
                  <a
                    href={hechoEmail.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-11 items-center justify-center gap-esp2 rounded-md bg-fondo-marca px-esp4 text-sm font-medium text-texto-sobre-marca hover:bg-fondo-marca-hover md:h-9"
                  >
                    <Icono nombre="enlace" size={16} />
                    {hechoEmail.enviada ? "Ver en Gmail" : "Abrir borrador en Gmail"}
                  </a>
                  <Boton variante="secundario" onClick={() => setAbierto(false)}>
                    Cerrar
                  </Boton>
                </div>
              </div>
            ) : hechoWa ? (
              <div className="animate-estado-entrar flex flex-col gap-esp3 rounded-md border border-borde-exito bg-fondo-exito-sutil px-esp4 py-esp4" role="status">
                <p className="text-sm font-semibold text-texto-exito">Enlace seguro creado y reclamación registrada</p>
                <p className="text-sm text-texto-primario">
                  El mensaje incluye un enlace válido 30 días para que el cliente consulte su estado de cuenta y descargue los PDF.
                </p>
                <div className="flex flex-wrap gap-esp2">
                  <a
                    href={hechoWa.whatsappUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-11 items-center justify-center gap-esp2 rounded-md bg-fondo-marca px-esp4 text-sm font-medium text-texto-sobre-marca hover:bg-fondo-marca-hover md:h-9"
                  >
                    <Icono nombre="enviar" size={16} />
                    Abrir en WhatsApp
                  </a>
                  <Boton variante="secundario" onClick={() => copiarTexto(hechoWa.mensajeFinal)}>
                    <Icono nombre="copiar" size={16} />
                    {copiado ? "Mensaje copiado" : "Copiar mensaje"}
                  </Boton>
                  <a
                    href={hechoWa.urlEnlace}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-11 items-center justify-center gap-esp2 rounded-md border border-borde-campo bg-fondo-superficie px-esp3 text-sm font-medium text-texto-primario hover:bg-fondo-sutil md:h-9"
                  >
                    <Icono nombre="enlace" size={15} />
                    Ver enlace del cliente
                  </a>
                </div>
                <div className="border-t border-borde-exito/40 pt-esp3">
                  <p className="mb-1.5 text-xs font-medium text-texto-secundario">
                    ¿Prefieres adjuntar algún PDF manualmente en WhatsApp?
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <a
                      href={`/r/${hechoWa.token}/pdf?archivo=estado`}
                      className="inline-flex h-8 items-center gap-1 rounded-md border border-borde-campo bg-fondo-superficie px-esp2 text-xs font-medium text-texto-primario hover:bg-fondo-sutil"
                    >
                      <Icono nombre="descargar" size={13} />
                      Estado de cuenta.pdf
                    </a>
                    {p.insolutas.map((f) => (
                      <a
                        key={f.id}
                        href={`/r/${hechoWa.token}/pdf?archivo=${f.id}`}
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-borde-campo bg-fondo-superficie px-esp2 text-xs font-medium text-texto-primario hover:bg-fondo-sutil"
                      >
                        <Icono nombre="descargar" size={13} />
                        {f.numero}.pdf
                      </a>
                    ))}
                  </div>
                </div>
                <div className="flex justify-end">
                  <Boton variante="secundario" onClick={() => setAbierto(false)}>
                    Cerrar
                  </Boton>
                </div>
              </div>
            ) : canal === "email" ? (
              <>
                {!p.gmail && (
                  <p className="rounded-md border border-borde-aviso bg-fondo-aviso-sutil px-esp3 py-esp2 text-sm text-texto-primario">
                    Para enviar la reclamación por email hay que conectar antes la cuenta de Gmail en{" "}
                    <Link href="/admin/ajustes/gmail" className="font-medium text-texto-marca hover:underline">
                      Ajustes → Gmail
                    </Link>
                    , o cambia a la pestaña <strong>WhatsApp</strong>.
                  </p>
                )}

                <Campo
                  etiqueta="Para"
                  valor={para}
                  onCambio={setPara}
                  placeholder="administracion@cliente.es"
                  ayuda={
                    p.destinatarios.length
                      ? "Email de facturación y contactos que reciben las facturas. Separa varios con comas."
                      : "El cliente no tiene email de facturación: escríbelo aquí (y añádelo a su ficha)."
                  }
                />
                <Campo etiqueta="Asunto" valor={asunto} onCambio={setAsunto} />
                <div className="flex flex-col gap-esp1">
                  <label htmlFor="cuerpo-reclamacion" className="text-xs font-medium text-texto-secundario">
                    Mensaje
                  </label>
                  <textarea
                    id="cuerpo-reclamacion"
                    value={cuerpo}
                    onChange={(e) => setCuerpo(e.target.value)}
                    rows={10}
                    className="rounded-lg border border-borde-campo bg-fondo-superficie px-esp3 py-esp2 text-sm text-texto-primario outline-none focus:border-borde-foco focus:ring-2 focus:ring-borde-foco/20"
                  />
                  <p className="text-xs text-texto-terciario">
                    «Enviar ahora» lo manda tal cual desde tu Gmail. Si prefieres retocarlo allí, crea un borrador.
                  </p>
                </div>

                <div className="flex flex-col gap-esp2">
                  <div className="flex items-center justify-between gap-esp2">
                    <p className="text-xs font-medium text-texto-secundario">Adjuntos ({archivos.length})</p>
                    <Link
                      href={`/admin/clientes/${p.clienteId}/estado-cuenta`}
                      target="_blank"
                      className="text-xs font-medium text-texto-marca hover:underline"
                    >
                      Ver estado de cuenta
                    </Link>
                  </div>
                  <ul className="flex flex-col divide-y divide-borde-default rounded-md border border-borde-default">
                    {archivos.map((a) => {
                      const estado = estados[a.clave] ?? "espera";
                      return (
                        <li key={a.clave} className="flex items-center gap-esp3 px-esp3 py-esp2">
                          <Icono
                            nombre={estado === "listo" ? "check" : estado === "error" ? "alerta" : "documentos"}
                            size={16}
                            className={
                              estado === "listo"
                                ? "text-texto-exito"
                                : estado === "error"
                                  ? "text-texto-peligro"
                                  : estado === "preparando"
                                    ? "animate-pulse text-texto-marca"
                                    : "text-icono-default"
                            }
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-texto-primario">{a.nombre}</p>
                            <p className="truncate text-xs tabular-nums text-texto-terciario">{a.detalle}</p>
                          </div>
                          {estado === "preparando" && <span className="text-xs text-texto-marca">Preparando…</span>}
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {error && (
                  <p role="alert" className="text-sm text-texto-peligro">
                    {error}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-end gap-esp2">
                  <Boton variante="secundario" disabled={trabajando} onClick={() => setAbierto(false)}>
                    Cancelar
                  </Boton>
                  <Boton variante="secundario" onClick={() => crearEmail(false)} disabled={trabajando || !p.gmail}>
                    {trabajando && modoEmail === "borrador"
                      ? listos < archivos.length
                        ? `Preparando PDF ${Math.min(listos + 1, archivos.length)}/${archivos.length}…`
                        : "Creando borrador…"
                      : "Crear borrador en Gmail"}
                  </Boton>
                  <Boton onClick={() => crearEmail(true)} disabled={trabajando || !p.gmail}>
                    <Icono nombre="enviar" size={16} />
                    {trabajando && modoEmail === "enviar"
                      ? listos < archivos.length
                        ? `Preparando PDF ${Math.min(listos + 1, archivos.length)}/${archivos.length}…`
                        : "Enviando…"
                      : "Enviar ahora"}
                  </Boton>
                </div>
              </>
            ) : (
              <>
                {p.telefonos.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {p.telefonos.map((t) => (
                      <button
                        key={`${t.etiqueta}-${t.numero}`}
                        type="button"
                        onClick={() => setTelefono(t.numero)}
                        className={cn(
                          "inline-flex min-h-8 items-center gap-1 rounded-completo border px-esp3 text-xs font-medium transition-colors",
                          telefono === t.numero
                            ? "border-borde-foco bg-fondo-marca-sutil text-texto-marca"
                            : "border-borde-campo bg-fondo-superficie text-texto-secundario hover:bg-fondo-sutil",
                        )}
                      >
                        <span>{t.etiqueta}:</span>
                        <span className="tabular-nums">{t.numero}</span>
                      </button>
                    ))}
                  </div>
                )}

                <Campo
                  etiqueta="Teléfono WhatsApp"
                  tipo="tel"
                  valor={telefono}
                  onCambio={setTelefono}
                  placeholder="+34 600 123 456"
                  ayuda="Si escribes un número español de 9 dígitos se añade +34 automáticamente."
                />

                <div className="flex flex-col gap-esp1">
                  <label htmlFor="cuerpo-whatsapp" className="text-xs font-medium text-texto-secundario">
                    Mensaje de WhatsApp
                  </label>
                  <textarea
                    id="cuerpo-whatsapp"
                    value={mensajeWa}
                    onChange={(e) => setMensajeWa(e.target.value)}
                    rows={11}
                    className="rounded-lg border border-borde-campo bg-fondo-superficie px-esp3 py-esp2 text-sm text-texto-primario outline-none focus:border-borde-foco focus:ring-2 focus:ring-borde-foco/20"
                  />
                  <p className="text-xs text-texto-terciario">
                    Al pulsar el botón se creará un enlace seguro temporal (30 días) donde el cliente podrá ver el estado de cuenta y descargar las {p.insolutas.length} factura{p.insolutas.length === 1 ? "" : "s"} en PDF.
                  </p>
                </div>

                {error && (
                  <p role="alert" className="text-sm text-texto-peligro">
                    {error}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-end gap-esp2">
                  <Boton variante="secundario" disabled={trabajando} onClick={() => setAbierto(false)}>
                    Cancelar
                  </Boton>
                  <Boton onClick={enviarWhatsapp} cargando={trabajando} disabled={trabajando || !telefono.trim()}>
                    <Icono nombre="enviar" size={16} />
                    Preparar enlace y abrir WhatsApp
                  </Boton>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
