import Link from "next/link";
import { IconoMeteo } from "@/components/shared/icono-meteo";
import type { TipoIconoMeteo } from "@/lib/meteo";
import type { AvisoMeteoManana, PuntoMeteoManana } from "@/lib/meteo-manana";
import { cn } from "@/lib/cn";

const numero = (n: number) => n.toLocaleString("es-ES", { maximumFractionDigits: 1 });

function fechaLarga(fecha: string): string {
  return new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", timeZone: "UTC" }).format(
    new Date(`${fecha}T12:00:00Z`),
  );
}

function donde(puntos: PuntoMeteoManana[]): string {
  return puntos.length === 1 ? `en ${puntos[0]!.punto}` : `en ${puntos.length} instalaciones`;
}

function FilaAviso({
  icono,
  titulo,
  texto,
  insignia,
  claseInsignia,
}: {
  icono: TipoIconoMeteo;
  titulo: string;
  texto: string;
  insignia: string;
  claseInsignia: string;
}) {
  return (
    <li className="flex items-center gap-esp3 rounded-lg bg-fondo-superficie px-esp3 py-2.5 text-texto-primario">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-completo bg-fondo-lienzo">
        <IconoMeteo tipo={icono} size={24} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold">{titulo}</p>
        <p className="text-xs text-texto-secundario">{texto}</p>
      </div>
      <span
        className={cn(
          "shrink-0 rounded-completo px-2 py-0.5 text-xs font-bold tabular-nums text-texto-inverso",
          claseInsignia,
        )}
      >
        {insignia}
      </span>
    </li>
  );
}

/**
 * Banner destacado en /app/inicio con los avisos meteorológicos (lluvia, calor, UV) de las
 * instalaciones de hoy (hasta las 19:00) o de mañana (desde las 19:00), en un solo bloque oscuro con una fila por tipo de aviso.
 * Arriba del todo y no se puede ocultar mientras el aviso siga vigente.
 */
export function AvisoMeteoMananaBanner({ aviso }: { aviso: AvisoMeteoManana }) {
  const { lluvia, calor, uv, puntos, totalAvisos } = aviso;
  const n = puntos.length;
  const titulo =
    totalAvisos === 1
      ? lluvia
        ? `Lluvia prevista ${donde(lluvia.puntos)}`
        : calor
          ? `${calor.extremo ? "Calor extremo" : "Calor intenso"} ${donde(calor.puntos)}`
          : `UV ${uv?.extremo ? "extremo" : "muy alto"} ${donde(uv?.puntos ?? [])}`
      : `${totalAvisos} avisos en ${n === 1 ? "1 de tus instalaciones" : `${n} de tus instalaciones`}`;

  return (
    <section
      role="alert"
      aria-labelledby="titulo-aviso-meteo"
      className="flex animate-estado-entrar flex-col gap-2.5 rounded-xl bg-fondo-inverso p-esp4 text-texto-inverso shadow-md"
    >
      <div>
        <p className="text-micro font-semibold uppercase tracking-wider text-texto-inverso/80">
          Tiempo para {aviso.esHoy ? "hoy" : "mañana"} · {fechaLarga(aviso.fecha)}
        </p>
        <h2 id="titulo-aviso-meteo" className="text-base font-bold leading-snug">
          {titulo}
        </h2>
      </div>

      <ul className="flex flex-col gap-esp2">
        {lluvia && (
          <FilaAviso
            icono="lluvia"
            titulo="Lluvia"
            texto={`Hasta ${lluvia.maxProb}%${lluvia.maxMm >= 0.5 ? ` · ${numero(lluvia.maxMm)} mm` : ""} ${donde(lluvia.puntos)}. Protege el material o consulta si conviene reprogramar.`}
            insignia={`${lluvia.maxProb}%`}
            claseInsignia="bg-texto-info"
          />
        )}
        {calor && (
          <FilaAviso
            icono="calor"
            titulo={calor.extremo ? "Calor extremo" : "Calor intenso"}
            texto={`Hasta ${calor.maxTemp} °C ${donde(calor.puntos)}. Lleva agua, haz pausas a la sombra y evita las horas centrales (13–17 h).`}
            insignia={`${calor.maxTemp}°`}
            claseInsignia="bg-texto-calor"
          />
        )}
        {uv && (
          <FilaAviso
            icono="sol"
            titulo={uv.extremo ? "UV extremo" : "UV muy alto"}
            texto={`Índice ${numero(uv.maxUv)} ${donde(uv.puntos)}. Protector solar, gorra y gafas de sol; cubre brazos y cuello.`}
            insignia={`UV ${numero(uv.maxUv)}`}
            claseInsignia="bg-texto-uv"
          />
        )}
      </ul>

      <Link
        href={n === 1 ? `/app/punto/${puntos[0]!.puntoId}` : "/app/agenda"}
        className="self-start text-xs font-semibold underline underline-offset-2"
      >
        {n === 1 ? "Ver el punto afectado →" : `Ver los ${n} puntos afectados →`}
      </Link>
    </section>
  );
}
