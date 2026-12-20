import Link from "next/link";
import { cn } from "@/lib/cn";
import { Icono } from "@/components/ui/iconos";

type Paso = { numero: number; etiqueta: string; ruta: (id: number) => string };

const PASOS: Paso[] = [
  { numero: 1, etiqueta: "Tipo y cliente", ruta: (id) => `/admin/documentos/nuevo?documento=${id}&paso=cliente` },
  { numero: 2, etiqueta: "Artículos", ruta: (id) => `/admin/documentos/nuevo?documento=${id}` },
  { numero: 3, etiqueta: "Campaña", ruta: (id) => `/admin/documentos/nuevo?documento=${id}&paso=campana` },
  { numero: 4, etiqueta: "Revisar y emitir", ruta: (id) => `/admin/documentos/${id}` },
];

/**
 * Indicador de pasos del asistente. Con `documentoId` cada paso es un enlace.
 * Las rectificativas solo tienen «Artículos» y «Revisar y emitir»: cliente y campaña vienen de la factura.
 */
export function PasosDocumento({
  actual,
  documentoId,
  tipo,
}: {
  actual: number;
  documentoId?: number;
  tipo?: string;
}) {
  const pasos = tipo === "rectificativa" ? PASOS.filter((p) => p.numero === 2 || p.numero === 4) : PASOS;
  const pasoActual = pasos.find((p) => p.numero === actual);
  const posicion = (numero: number) => pasos.findIndex((p) => p.numero === numero) + 1;
  return (
    <>
      {/* Móvil: "Paso 2 de 4" + barra de 4 segmentos (los pasos hechos son enlaces). */}
      <div className="flex flex-col gap-esp2 md:hidden">
        <p className="text-sm font-medium text-texto-primario">
          Paso {posicion(actual)} de {pasos.length} · <span className="text-texto-marca">{pasoActual?.etiqueta}</span>
        </p>
        <div className="flex gap-1.5">
          {pasos.map((paso) => {
            const barra = (
              <span
                className={cn(
                  "block h-2 rounded-completo",
                  paso.numero < actual && "bg-borde-exito",
                  paso.numero === actual && "bg-fondo-marca",
                  paso.numero > actual && "bg-fondo-hover",
                )}
              />
            );
            return documentoId && paso.numero !== actual ? (
              <Link
                key={paso.numero}
                href={paso.ruta(documentoId)}
                aria-label={paso.etiqueta}
                className="flex-1 py-2 transition-opacity duration-rapida ease-suave hover:opacity-80"
              >
                {barra}
              </Link>
            ) : (
              <span key={paso.numero} className="flex-1 py-2">
                {barra}
              </span>
            );
          })}
        </div>
      </div>
    <div className="hidden flex-wrap items-center gap-esp3 md:flex">
      {pasos.map((paso, i) => {
        const estado = paso.numero < actual ? "hecho" : paso.numero === actual ? "actual" : "pendiente";
        const contenido = (
          <div className="flex items-center gap-esp2">
            <div
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-completo text-xs font-medium",
                estado === "hecho" && "border border-borde-exito bg-fondo-exito-sutil text-texto-exito",
                estado === "actual" && "bg-fondo-marca text-texto-sobre-marca",
                estado === "pendiente" && "border border-borde-campo bg-fondo-superficie text-texto-terciario",
              )}
            >
              {estado === "hecho" ? <Icono nombre="check" size={14} /> : i + 1}
            </div>
            <span
              className={cn(
                "text-sm",
                estado === "pendiente" ? "text-texto-terciario" : "text-texto-primario",
                estado === "actual" && "font-medium",
              )}
            >
              {paso.etiqueta}
            </span>
          </div>
        );
        return (
          <div key={paso.numero} className="flex items-center gap-esp3">
            {documentoId && estado !== "actual" ? (
              <Link href={paso.ruta(documentoId)} className="rounded-md transition-opacity duration-rapida ease-suave hover:opacity-80">
                {contenido}
              </Link>
            ) : (
              contenido
            )}
            {i < pasos.length - 1 && (
              <div
                className={cn(
                  "hidden h-0.5 w-10 rounded-completo sm:block",
                  estado === "hecho" ? "bg-borde-exito" : "bg-fondo-hover",
                )}
              />
            )}
          </div>
        );
      })}
    </div>
    </>
  );
}
