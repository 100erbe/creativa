"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { confirmar } from "@/components/ui/dialogos";
import { vigilanteHistorial } from "@/lib/vigilante-historial";

// Evita perder en silencio lo que está escrito y aún no guardado al cambiar de página.
//
//   useCambiosPendientes(hayCambios, { mensaje, aceptar });   // pregunta antes de salir
//   useCambiosPendientes(hayCambios, { guardar });            // guarda y sale
//
// Los enlaces, el botón «atrás» del navegador y la recarga se vigilan solos. Los botones que
// navegan con router.push tienen que preguntar antes: if (!(await puedeSalir())) return;

export type CambiosPendientes =
  | { guardar: () => Promise<void> }
  | { mensaje: string; /** Botón que descarta lo escrito. */ aceptar: string };

const pendientes = new Set<{ current: CambiosPendientes }>();

/** Guarda o pregunta por lo pendiente. false = hay que quedarse en la página. */
export async function puedeSalir(): Promise<boolean> {
  for (const ref of [...pendientes]) {
    const cambios = ref.current;
    if ("guardar" in cambios) {
      try {
        await cambios.guardar();
      } catch (e) {
        const motivo = e instanceof Error ? e.message : "Error desconocido.";
        const salir = await confirmar(`No se han podido guardar los cambios.\n${motivo}`, {
          aceptar: "Salir sin guardar",
          peligro: true,
        });
        if (!salir) return false;
      }
    } else if (!(await confirmar(cambios.mensaje, { aceptar: cambios.aceptar, peligro: false }))) {
      return false;
    }
  }
  return true;
}

/** Enlace interno que cambia de página en esta pestaña; null si el clic no saca de aquí. */
function destinoDelClic(e: MouseEvent): string | null {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  const enlace = e.target instanceof Element ? e.target.closest("a") : null;
  if (!enlace?.href || enlace.hasAttribute("download") || (enlace.target && enlace.target !== "_self")) return null;
  const url = new URL(enlace.href, window.location.href);
  if (url.origin !== window.location.origin) return null;
  if (url.pathname === window.location.pathname && url.search === window.location.search) return null;
  return url.pathname + url.search + url.hash;
}

/** Posición en el historial (Navigation API); null en los navegadores que no la tienen. */
function posicionHistorial(): number | null {
  const nav = (window as { navigation?: { currentEntry?: { index: number } | null } }).navigation;
  return nav?.currentEntry?.index ?? null;
}

export function useCambiosPendientes(activo: boolean, cambios: CambiosPendientes) {
  const router = useRouter();
  const ref = useRef(cambios);
  useEffect(() => {
    ref.current = cambios;
  });

  useEffect(() => {
    if (!activo) return;
    pendientes.add(ref);
    const posicion = posicionHistorial();
    let ocupado = false;
    // "volviendo": se está deshaciendo el «atrás»; "saliendo": ya hay permiso para irse.
    let historial: "normal" | "volviendo" | "saliendo" = "normal";
    let alVolver: (() => void) | null = null;

    const alPulsar = (e: MouseEvent) => {
      const destino = destinoDelClic(e);
      if (!destino) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (ocupado) return;
      ocupado = true;
      void puedeSalir().then((salir) => {
        ocupado = false;
        if (salir) router.push(destino);
      });
    };

    // El «atrás» del navegador no se puede cancelar: se deshace, se pregunta y, si procede, se repite.
    const alMoverHistorial = (e: PopStateEvent) => {
      if (historial === "saliendo") return;
      e.stopImmediatePropagation();
      if (historial === "volviendo") {
        historial = "normal";
        alVolver?.();
        return;
      }
      const ahora = posicionHistorial();
      const salto = (posicion != null && ahora != null ? ahora - posicion : 0) || -1;
      historial = "volviendo";
      alVolver = () => {
        if (ocupado) return;
        ocupado = true;
        void puedeSalir().then((salir) => {
          ocupado = false;
          if (!salir) return;
          historial = "saliendo";
          window.history.go(salto);
        });
      };
      window.history.go(-salto);
    };

    const alCerrar = (e: BeforeUnloadEvent) => e.preventDefault();

    // En captura y sobre window: antes que el manejador de <Link>.
    window.addEventListener("click", alPulsar, true);
    vigilanteHistorial.alMover = alMoverHistorial;
    window.addEventListener("beforeunload", alCerrar);
    return () => {
      pendientes.delete(ref);
      window.removeEventListener("click", alPulsar, true);
      if (vigilanteHistorial.alMover === alMoverHistorial) vigilanteHistorial.alMover = null;
      window.removeEventListener("beforeunload", alCerrar);
    };
  }, [activo, router]);
}
