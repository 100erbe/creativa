import Link from "next/link";
import { IconoMeteo } from "@/components/shared/icono-meteo";
import type { AvisoLluviaManana } from "@/lib/lluvia-manana";

const MAX_PUNTOS_VISIBLES = 3;

function fechaLarga(fecha: string): string {
  return new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(
    new Date(`${fecha}T12:00:00Z`),
  );
}

/**
 * Banner destacado en /app/inicio cuando hay lluvia prevista en alguna instalación de mañana.
 * Fondo sólido (no «sutil») y arriba del todo para que no pase desapercibido;
 * no se puede ocultar mientras el aviso siga vigente.
 */
export function AvisoLluviaMananaBanner({ aviso }: { aviso: AvisoLluviaManana }) {
  const n = aviso.puntos.length;
  const visibles = aviso.puntos.slice(0, MAX_PUNTOS_VISIBLES);
  const resto = n - visibles.length;

  return (
    <section
      role="alert"
      aria-labelledby="titulo-aviso-lluvia"
      className="flex animate-estado-entrar flex-col gap-esp3 overflow-hidden rounded-xl bg-texto-info p-esp4 text-white shadow-md"
    >
      <div className="flex items-start gap-esp3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-completo bg-white">
          <IconoMeteo tipo="lluvia" size={34} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-micro font-semibold uppercase tracking-wider text-white/80">
            Alerta lluvia · mañana, {fechaLarga(aviso.fecha)}
          </p>
          <h2 id="titulo-aviso-lluvia" className="text-base font-bold leading-snug">
            {n === 1 ? "Lluvia prevista en 1 instalación de mañana" : `Lluvia prevista en ${n} instalaciones de mañana`}
          </h2>
          <p className="mt-0.5 text-xs text-white/90">
            Hasta {aviso.maxProbLluvia}% de probabilidad
            {aviso.maxMmLluvia >= 0.5 ? ` · ${aviso.maxMmLluvia} mm` : ""}. Prepara protección para el material
            o consulta con tu responsable si conviene reprogramar.
          </p>
        </div>
      </div>

      <ul className="flex flex-col gap-1.5">
        {visibles.map((p) => (
          <li key={p.puntoId}>
            <Link
              href={`/app/punto/${p.puntoId}`}
              className="flex items-center gap-esp2 rounded-lg bg-white/15 px-esp3 py-esp2 transition-colors duration-rapida ease-suave hover:bg-white/25 active:scale-press"
            >
              <IconoMeteo tipo={p.dia.icono} size={22} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{p.punto}</p>
                {p.campana && <p className="truncate text-micro text-white/80">{p.campana}</p>}
              </div>
              <span className="shrink-0 rounded-completo bg-white px-2 py-0.5 text-xs font-bold tabular-nums text-texto-info">
                {p.dia.probLluvia}%{p.dia.mmLluvia >= 0.5 ? ` · ${p.dia.mmLluvia} mm` : ""}
              </span>
            </Link>
          </li>
        ))}
      </ul>

      {resto > 0 && (
        <Link href="/app/agenda" className="self-start text-xs font-semibold text-white underline underline-offset-2">
          y {resto} más en la agenda →
        </Link>
      )}
    </section>
  );
}
