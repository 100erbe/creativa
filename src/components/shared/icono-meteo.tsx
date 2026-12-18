import type { TipoIconoMeteo } from "@/lib/meteo";
import { cn } from "@/lib/cn";

/**
 * Iconos meteorológicos SVG a color con trazo suave y buena lectura en cualquier tamaño.
 */
export function IconoMeteo({
  tipo,
  size = 24,
  className,
}: {
  tipo: TipoIconoMeteo;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn("shrink-0", className)}
    >
      {tipo === "sol" && (
        <>
          <circle cx="16" cy="16" r="6.5" fill="#FBBF24" stroke="#F59E0B" strokeWidth="1.5" />
          <g stroke="#F59E0B" strokeWidth="2" strokeLinecap="round">
            <path d="M16 4.5v2.5M16 25v2.5M4.5 16H7M25 16h2.5M7.9 7.9l1.8 1.8M22.3 22.3l1.8 1.8M24.1 7.9l-1.8 1.8M9.7 22.3l-1.8 1.8" />
          </g>
        </>
      )}

      {tipo === "parcial" && (
        <>
          <circle cx="12.5" cy="12" r="4.8" fill="#FBBF24" stroke="#F59E0B" strokeWidth="1.3" />
          <g stroke="#F59E0B" strokeWidth="1.6" strokeLinecap="round">
            <path d="M12.5 4.2v1.8M5 12h1.8M7.2 6.7l1.2 1.2M17.8 6.7l-1.2 1.2" />
          </g>
          <path
            d="M11 23.5h12.2a4.3 4.3 0 0 0 .6-8.55A5.8 5.8 0 0 0 12.6 14a4.2 4.2 0 0 0-1.6 9.5Z"
            fill="#F1F5F9"
            stroke="#94A3B8"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </>
      )}

      {tipo === "nublado" && (
        <>
          <path
            d="M11.5 17.5h11a3.8 3.8 0 0 0 .5-7.55A5 5 0 0 0 13.4 9a3.6 3.6 0 0 0-1.9 8.5Z"
            fill="#E2E8F0"
            stroke="#94A3B8"
            strokeWidth="1.4"
          />
          <path
            d="M8.5 23.5h13.8a4.2 4.2 0 0 0 .55-8.36A5.8 5.8 0 0 0 11.7 13.8a4.4 4.4 0 0 0-3.2 9.7Z"
            fill="#F8FAFC"
            stroke="#64748B"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </>
      )}

      {tipo === "niebla" && (
        <>
          <path
            d="M9.5 18.5h13a4 4 0 0 0 .5-7.95A5.4 5.4 0 0 0 12.4 9.5a4 4 0 0 0-2.9 9Z"
            fill="#E2E8F0"
            stroke="#94A3B8"
            strokeWidth="1.5"
          />
          <g stroke="#94A3B8" strokeWidth="1.8" strokeLinecap="round">
            <path d="M7 22.5h18M9.5 26h13" />
          </g>
        </>
      )}

      {tipo === "llovizna" && (
        <>
          <path
            d="M9 19h13.5a4 4 0 0 0 .5-7.96A5.5 5.5 0 0 0 12.2 10a4.2 4.2 0 0 0-3.2 9Z"
            fill="#E2E8F0"
            stroke="#64748B"
            strokeWidth="1.5"
          />
          <g stroke="#38BDF8" strokeWidth="1.8" strokeLinecap="round">
            <path d="M11.5 22.5l-1 2.5M16.5 22.5l-1 2.5M21.5 22.5l-1 2.5" />
          </g>
        </>
      )}

      {tipo === "lluvia" && (
        <>
          <path
            d="M8.8 18.5h14a4.1 4.1 0 0 0 .5-8.16A5.6 5.6 0 0 0 12.2 9.3a4.3 4.3 0 0 0-3.4 9.2Z"
            fill="#CBD5E1"
            stroke="#475569"
            strokeWidth="1.5"
          />
          <g stroke="#0284C7" strokeWidth="2" strokeLinecap="round">
            <path d="M11 22l-1.5 4.2M16.2 22l-1.5 4.2M21.4 22l-1.5 4.2" />
          </g>
        </>
      )}

      {tipo === "tormenta" && (
        <>
          <path
            d="M8.8 18h14a4.1 4.1 0 0 0 .5-8.16A5.6 5.6 0 0 0 12.2 8.8a4.3 4.3 0 0 0-3.4 9.2Z"
            fill="#94A3B8"
            stroke="#334155"
            strokeWidth="1.5"
          />
          <path
            d="M16.8 18.2l-2.6 4.8h2.6l-1.6 4.6 5-6.2h-2.8l1.6-3.2Z"
            fill="#FBBF24"
            stroke="#D97706"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <path d="M10.5 21.8l-1 2.8" stroke="#0284C7" strokeWidth="1.8" strokeLinecap="round" />
        </>
      )}

      {tipo === "nieve" && (
        <>
          <path
            d="M9 18.5h13.5a4 4 0 0 0 .5-7.96A5.5 5.5 0 0 0 12.2 9.5a4.2 4.2 0 0 0-3.2 9Z"
            fill="#E2E8F0"
            stroke="#64748B"
            strokeWidth="1.5"
          />
          <g fill="#38BDF8">
            <circle cx="11.5" cy="23.5" r="1.4" />
            <circle cx="16.2" cy="25" r="1.4" />
            <circle cx="20.8" cy="23.5" r="1.4" />
          </g>
        </>
      )}
      {tipo === "calor" && (
        <>
          <rect x="13" y="4" width="6" height="16" rx="3" fill="#FEE2E2" stroke="#DC2626" strokeWidth="1.6" />
          <circle cx="16" cy="23" r="5" fill="#EF4444" stroke="#DC2626" strokeWidth="1.6" />
          <path d="M16 9v12" stroke="#DC2626" strokeWidth="2.4" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}
