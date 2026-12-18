"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Boton } from "@/components/ui/boton";
import { Campo } from "@/components/ui/campo";
import { Icono } from "@/components/ui/iconos";
import { separarEmails } from "@/lib/reclamacion";
import { atraparFoco } from "@/lib/trampa-foco";

/**
 * Botón «Enviar por email» y su ventana: el email sale desde la cuenta de Gmail conectada con el
 * PDF del documento adjunto. La ventana sirve de vista previa: destinatarios, asunto y texto se
 * pueden cambiar antes de enviar.
 */
export function EnviarEmailDocumento({
  documentoId,
  gmail,
  destinatarios,
  asunto: asuntoInicial,
  cuerpo: cuerpoInicial,
  archivo,
  titulo,
  alEnviar,
}: {
  documentoId: number;
  /** Cuenta de Gmail conectada (remitente). */
  gmail: string;
  destinatarios: string[];
  asunto: string;
  cuerpo: string;
  /** Nombre del PDF adjunto, sin extensión. */
  archivo: string;
  /** Nombre del documento, p. ej. «Factura F-2026-0012». */
  titulo: string;
  /** Se llama cuando el email se ha enviado. */
  alEnviar?: () => void;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [para, setPara] = useState(destinatarios.join(", "));
  const [asunto, setAsunto] = useState(asuntoInicial);
  const [cuerpo, setCuerpo] = useState(cuerpoInicial);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<{ url: string; para: string[] } | null>(null);

  useEffect(() => {
    if (!abierto) return;
    const alTeclear = (e: KeyboardEvent) => e.key === "Escape" && !enviando && setAbierto(false);
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [abierto, enviando]);

  function abrir() {
    setError(null);
    setHecho(null);
    setAbierto(true);
  }

  async function enviar() {
    setError(null);
    const lista = separarEmails(para);
    if (lista.length === 0) {
      setError("Pon al menos un destinatario.");
      return;
    }
    if (!asunto.trim()) {
      setError("Pon un asunto.");
      return;
    }
    setEnviando(true);
    try {
      const respuesta = await fetch(`/api/documentos/${documentoId}/email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ para: lista, asunto, cuerpo }),
      });
      const datos = (await respuesta.json().catch(() => ({}))) as { error?: string; url?: string };
      if (!respuesta.ok || !datos.url) throw new Error(datos.error ?? `No se ha podido enviar (HTTP ${respuesta.status}).`);
      setHecho({ url: datos.url, para: lista });
      alEnviar?.();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se ha podido enviar el email.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <Boton variante="secundario" onClick={abrir}>
        <Icono nombre="enviar" size={16} />
        Enviar por email
      </Boton>

      {abierto && (
        <div
          ref={atraparFoco}
          className="fixed inset-0 z-[2500] flex items-end justify-center sm:items-center sm:p-esp4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-enviar-email"
        >
          <button
            type="button"
            aria-label="Cerrar"
            className="animate-velo-entrar absolute inset-0 cursor-default bg-fondo-velo"
            onClick={() => !enviando && setAbierto(false)}
          />
          <div className="animate-hoja-subir sm:animate-modal-entrar relative flex max-h-[92dvh] w-full flex-col gap-esp4 overflow-y-auto rounded-t-xl border border-borde-default bg-fondo-superficie p-esp5 shadow-elevado sm:max-w-2xl sm:rounded-xl">
            <div className="flex items-start gap-esp3">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-texto-terciario">{titulo}</p>
                <h2 id="titulo-enviar-email" className="text-titulo-panel text-texto-primario">
                  Enviar por email
                </h2>
                <p className="text-sm text-texto-secundario">
                  Desde <strong className="text-texto-primario">{gmail}</strong>
                </p>
              </div>
              <button
                type="button"
                aria-label="Cerrar"
                disabled={enviando}
                onClick={() => setAbierto(false)}
                className="rounded-md p-esp1 text-icono-default transition-colors duration-rapida ease-suave hover:bg-fondo-sutil active:scale-press disabled:opacity-50"
              >
                <Icono nombre="cerrar" size={20} />
              </button>
            </div>

            {hecho ? (
              <div
                className="animate-estado-entrar flex flex-col gap-esp3 rounded-md border border-borde-exito bg-fondo-exito-sutil px-esp4 py-esp4"
                role="status"
              >
                <p className="text-sm font-semibold text-texto-exito">Email enviado a {hecho.para.join(", ")}</p>
                <p className="text-sm text-texto-primario">
                  Con el PDF adjunto. Queda una copia en «Enviados» de Gmail y en el historial del documento.
                </p>
                <div className="flex flex-wrap gap-esp2">
                  <a
                    href={hecho.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-11 items-center justify-center gap-esp2 rounded-md border border-borde-campo bg-fondo-superficie px-esp4 text-sm font-medium text-texto-primario hover:bg-fondo-sutil md:h-9"
                  >
                    <Icono nombre="enlace" size={16} />
                    Ver en Gmail
                  </a>
                  <Boton onClick={() => setAbierto(false)}>Cerrar</Boton>
                </div>
              </div>
            ) : (
              <>
                <Campo
                  etiqueta="Para"
                  valor={para}
                  onCambio={setPara}
                  placeholder="administracion@cliente.es"
                  ayuda={
                    destinatarios.length
                      ? "Email de facturación y contactos que reciben las facturas. Separa varios con comas."
                      : "El cliente no tiene email de facturación: escríbelo aquí (y añádelo a su ficha)."
                  }
                />
                <Campo etiqueta="Asunto" valor={asunto} onCambio={setAsunto} />
                <div className="flex flex-col gap-esp1">
                  <label htmlFor="cuerpo-email-documento" className="text-xs font-medium text-texto-secundario">
                    Mensaje
                  </label>
                  <textarea
                    id="cuerpo-email-documento"
                    value={cuerpo}
                    onChange={(e) => setCuerpo(e.target.value)}
                    rows={8}
                    className="rounded-lg border border-borde-campo bg-fondo-superficie px-esp3 py-esp2 text-sm text-texto-primario outline-none focus:border-borde-foco focus:ring-2 focus:ring-borde-foco/20"
                  />
                </div>

                <div className="flex flex-col gap-esp2">
                  <div className="flex items-center justify-between gap-esp2">
                    <p className="text-xs font-medium text-texto-secundario">Adjunto</p>
                    <a
                      href={`/api/documentos/${documentoId}/pdf`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-medium text-texto-marca hover:underline"
                    >
                      Ver PDF
                    </a>
                  </div>
                  <div className="flex items-center gap-esp3 rounded-md border border-borde-default px-esp3 py-esp2">
                    <Icono
                      nombre="documentos"
                      size={16}
                      className={enviando ? "animate-pulse text-texto-marca" : "text-icono-default"}
                    />
                    <p className="min-w-0 flex-1 truncate text-sm font-medium text-texto-primario">{archivo}.pdf</p>
                  </div>
                </div>

                {error && (
                  <p role="alert" className="text-sm text-texto-peligro">
                    {error}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-end gap-esp2">
                  <Boton variante="secundario" disabled={enviando} onClick={() => setAbierto(false)}>
                    Cancelar
                  </Boton>
                  <Boton onClick={enviar} cargando={enviando} disabled={enviando}>
                    <Icono nombre="enviar" size={16} />
                    {enviando ? "Preparando PDF y enviando…" : "Enviar"}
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
