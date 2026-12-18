"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icono, type NombreIcono } from "@/components/ui/iconos";
import { clasesBoton } from "@/components/ui/boton";
import { cn } from "@/lib/cn";

export type AccionMazo = {
  id: string;
  titulo: string;
  descripcion: string;
  icono: NombreIcono;
  /** Navega a esta ruta al elegir la carta. */
  href?: string;
  /** Alternativa a `href` (p. ej. abrir la cámara). Se llama tras cerrar el mazo. */
  alElegir?: () => void;
  deshabilitada?: boolean;
  /** «peligro»: icono en rojo (p. ej. incidencias). Por defecto, color de marca. */
  tono?: "marca" | "peligro";
};

// Medidas de cada carta abierta y del abanico.
const ANCHO_CARTA = 304;
const ALTO_CARTA = 64;
const PASO = 72; // separación vertical entre cartas
const ARCO = 26; // cuánto se desplazan a la izquierda las cartas centrales
const GIRO = 1.4; // grados de giro por carta respecto al centro

/**
 * CTA «Nuevo» como mazo de cartas: cerrado, bajo el botón asoman unas cartas apiladas;
 * al pulsarlo, las cartas se abren en abanico hacia abajo, una por acción de creación.
 * Escape, un clic fuera o cambiar de página lo cierran. Con «reducir movimiento» no hay animación.
 */
export function MazoAcciones({
  acciones,
  etiqueta = "Nuevo",
  etiquetaAccesible = "Nueva acción",
}: {
  acciones: AccionMazo[];
  etiqueta?: string;
  etiquetaAccesible?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const [boton, setBoton] = useState({ ancho: 132, alto: 42 });
  const refRaiz = useRef<HTMLDivElement>(null);
  const refBoton = useRef<HTMLButtonElement>(null);
  const refCartas = useRef<(HTMLElement | null)[]>([]);
  const pathname = usePathname();

  // Las cartas cerradas se encogen al tamaño del botón (que cambia entre móvil y escritorio).
  useLayoutEffect(() => {
    const el = refBoton.current;
    if (!el) return;
    const medir = () => setBoton({ ancho: el.offsetWidth, alto: el.offsetHeight });
    medir();
    const obs = new ResizeObserver(medir);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => setAbierto(false), [pathname]);

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => {
      if (refRaiz.current && !refRaiz.current.contains(e.target as Node)) setAbierto(false);
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setAbierto(false);
        refBoton.current?.focus();
        return;
      }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const cartas = refCartas.current.filter((c): c is HTMLElement => !!c && !c.hasAttribute("disabled"));
      if (cartas.length === 0) return;
      e.preventDefault();
      const actual = cartas.indexOf(document.activeElement as HTMLElement);
      const paso = e.key === "ArrowDown" ? 1 : -1;
      const siguiente = actual === -1 ? (paso === 1 ? 0 : cartas.length - 1) : (actual + paso + cartas.length) % cartas.length;
      cartas[siguiente]?.focus();
    };
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("pointerdown", fuera);
      document.removeEventListener("keydown", tecla);
    };
  }, [abierto]);

  const n = acciones.length;
  const escalaX = boton.ancho / ANCHO_CARTA;
  const escalaY = boton.alto / ALTO_CARTA;

  function estiloCarta(i: number): React.CSSProperties {
    if (abierto) {
      const t = n > 1 ? i / (n - 1) : 0;
      const arco = Math.round(Math.sin(Math.PI * t) * ARCO);
      const giro = (i - (n - 1) / 2) * GIRO;
      return {
        transform: `translate(${-arco}px, ${boton.alto + 12 + i * PASO}px) rotate(${giro}deg)`,
        opacity: 1,
        transitionDelay: `${i * 40}ms`,
        zIndex: 10 + i,
      };
    }
    // Cerrado: las tres primeras asoman bajo el botón como un mazo; el resto queda oculto detrás.
    const capa = Math.min(i, 3);
    const asoma = [0, 5, 9, 12][capa];
    const giro = [0, -2.5, 2, -1.5][capa];
    return {
      transform: `translate(0px, ${asoma}px) rotate(${giro}deg) scale(${escalaX}, ${escalaY})`,
      opacity: i < 4 ? 1 : 0,
      transitionDelay: `${(n - 1 - i) * 25}ms`,
      zIndex: 10 - i,
    };
  }

  const clasesCarta =
    "absolute right-0 top-0 flex h-16 items-center gap-esp3 rounded-xl border border-borde-default bg-fondo-elevado px-esp4 text-left shadow-elevado origin-top-right " +
    "transition-[transform,opacity,box-shadow] duration-[420ms] ease-[cubic-bezier(.2,.9,.25,1.05)] motion-reduce:transition-none " +
    "hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-borde-foco";

  return (
    <div ref={refRaiz} className={cn("relative shrink-0", abierto && "z-40")}>
      {abierto && (
        <div
          aria-hidden="true"
          onPointerDown={() => setAbierto(false)}
          className="animate-velo-entrar fixed inset-0 -z-10 bg-fondo-velo/40 motion-reduce:animate-none"
        />
      )}
      <div role="menu" aria-label={etiquetaAccesible} aria-hidden={!abierto} className="contents">
        {acciones.map((a, i) => {
          const contenido = (
            <>
              <span
                className={cn(
                  "flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]",
                  a.deshabilitada
                    ? "bg-fondo-sutil text-icono-secundario"
                    : a.tono === "peligro"
                      ? "bg-fondo-peligro-sutil text-texto-peligro"
                      : "bg-fondo-marca-sutil text-icono-marca",
                )}
              >
                <Icono nombre={a.icono} size={20} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-cuerpo font-semibold text-texto-primario">{a.titulo}</span>
                <span className="truncate text-etiqueta text-texto-secundario">{a.descripcion}</span>
              </span>
            </>
          );
          const comunes = {
            role: "menuitem",
            tabIndex: abierto ? 0 : -1,
            style: { ...estiloCarta(i), width: `min(${ANCHO_CARTA}px, calc(100vw - 32px))` },
            ref: (el: HTMLElement | null) => {
              refCartas.current[i] = el;
            },
          } as const;
          if (a.href && !a.deshabilitada) {
            return (
              <Link
                key={a.id}
                href={a.href}
                {...comunes}
                onClick={() => setAbierto(false)}
                className={cn(clasesCarta, !abierto && "pointer-events-none")}
              >
                {contenido}
              </Link>
            );
          }
          return (
            <button
              key={a.id}
              type="button"
              {...comunes}
              disabled={a.deshabilitada}
              onClick={() => {
                setAbierto(false);
                a.alElegir?.();
              }}
              className={cn(
                clasesCarta,
                !abierto && "pointer-events-none",
                a.deshabilitada && "cursor-not-allowed border-dashed opacity-80 hover:shadow-elevado",
              )}
            >
              {contenido}
            </button>
          );
        })}
      </div>
      <button
        ref={refBoton}
        type="button"
        onClick={() => setAbierto((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-label={etiquetaAccesible}
        className={clasesBoton("primario", "m", "relative z-20")}
      >
        <Icono
          nombre="mas"
          size={16}
          className={cn("transition-transform duration-media ease-salida motion-reduce:transition-none", abierto && "rotate-45")}
        />
        <span className="hidden sm:inline">{etiqueta}</span>
      </button>
    </div>
  );
}
