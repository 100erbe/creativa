/**
 * Intercepta el «atrás» del navegador antes que Next (lo usa cambios-pendientes.ts).
 *
 * En window los manejadores de popstate se ejecutan por orden de registro, también los de captura,
 * y Next registra el suyo al montar la app. Por eso este se registra al cargar el módulo, que se
 * importa desde un componente del layout raíz (dialogos.tsx): así va siempre el primero.
 */
export const vigilanteHistorial: { alMover: ((e: PopStateEvent) => void) | null } = { alMover: null };

if (typeof window !== "undefined") {
  window.addEventListener("popstate", (e) => vigilanteHistorial.alMover?.(e));
}
