import { cn } from "@/lib/cn";
import {
  hayRiesgoLluvia,
  hayRiesgoViento,
  type PrevisionDia,
  type PrevisionZona,
} from "@/lib/meteo";
import { IconoMeteo } from "./icono-meteo";

function etiquetaDiaCorto(fecha: string, hoy: string): string {
  if (fecha === hoy) return "Hoy";
  const manana = sumarUnDia(hoy);
  if (fecha === manana) return "Mañana";
  return new Intl.DateTimeFormat("es-ES", { weekday: "short", day: "numeric" }).format(
    new Date(`${fecha}T12:00:00`),
  );
}

function sumarUnDia(fecha: string): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Tarjeta meteorológica compacta para la ficha del punto (vista empleado):
 * muestra el tiempo de la fecha de colocación prevista (o de hoy), con icono a color,
 * temperatura, probabilidad de lluvia y viento.
 */
export function TarjetaMeteoPunto({
  zona,
  fechaPrevista,
  hoy,
}: {
  zona: PrevisionZona;
  fechaPrevista: string | null;
  hoy: string;
}) {
  const objetivo = fechaPrevista && fechaPrevista >= hoy ? fechaPrevista : hoy;
  const dia = zona.dias.find((d) => d.fecha === objetivo) ?? zona.dias[0];
  if (!dia) return null;

  const esHoy = dia.fecha === hoy;
  const lluvia = hayRiesgoLluvia(dia);
  const viento = hayRiesgoViento(dia);
  const alerta = lluvia || viento;
  const icono = esHoy && zona.actual ? zona.actual.icono : dia.icono;
  const descripcion = esHoy && zona.actual ? zona.actual.descripcion : dia.descripcion;

  return (
    <div
      className={cn(
        "flex items-center gap-esp3 rounded-xl border px-esp4 py-esp3",
        alerta
          ? "border-borde-aviso bg-fondo-aviso-sutil/70"
          : "border-borde-default bg-fondo-superficie",
      )}
    >
      <IconoMeteo tipo={icono} size={36} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-esp2">
          <span className="tabular-nums text-lg font-bold text-texto-primario">
            {esHoy && zona.actual ? `${zona.actual.temperatura}°` : `${dia.tempMax}°`}
          </span>
          <span className="tabular-nums text-xs text-texto-secundario">
            {esHoy && zona.actual
              ? `máx ${dia.tempMax}° · mín ${dia.tempMin}°`
              : `mín ${dia.tempMin}°`}
          </span>
        </div>
        <p className="truncate text-xs text-texto-secundario">
          {descripcion} · {fechaPrevista && dia.fecha === fechaPrevista ? `Colocación (${etiquetaDiaCorto(dia.fecha, hoy)})` : etiquetaDiaCorto(dia.fecha, hoy)}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1 text-xs tabular-nums">
        <span
          className={cn(
            "inline-flex items-center rounded-completo px-2 py-0.5 font-medium",
            lluvia
              ? "bg-fondo-info-sutil text-texto-info"
              : "bg-fondo-sutil text-texto-secundario",
          )}
        >
          Lluvia {dia.probLluvia}%{dia.mmLluvia >= 0.5 ? ` · ${dia.mmLluvia} mm` : ""}
        </span>
        <span
          className={cn(
            "text-micro",
            viento ? "font-semibold text-texto-aviso" : "text-texto-terciario",
          )}
        >
          Viento {dia.vientoMax} km/h
        </span>
      </div>
    </div>
  );
}

/**
 * Franja meteorológica compacta para la ficha de campaña (vista admin):
 * muestra los próximos días relevantes (priorizando días con colocaciones previstas)
 * con iconos, temperaturas y aviso si hay lluvia o viento fuerte.
 */
export function FranjaMeteoCampana({
  zona,
  fechasConPuntos,
  hoy,
  etiquetaZona,
}: {
  zona: PrevisionZona;
  fechasConPuntos: string[];
  hoy: string;
  etiquetaZona?: string | null;
}) {
  const fechasSet = new Set(fechasConPuntos.filter((f) => f >= hoy));
  const diasDisponibles = zona.dias.filter((d) => d.fecha >= hoy);
  if (diasDisponibles.length === 0) return null;

  // Priorizar días con colocación prevista dentro del horizonte; completar hasta 5 días desde hoy.
  const elegidos: PrevisionDia[] = [];
  const vistos = new Set<string>();
  for (const d of diasDisponibles) {
    if (fechasSet.has(d.fecha) && elegidos.length < 6) {
      elegidos.push(d);
      vistos.add(d.fecha);
    }
  }
  for (const d of diasDisponibles) {
    if (elegidos.length >= 5) break;
    if (!vistos.has(d.fecha)) {
      elegidos.push(d);
      vistos.add(d.fecha);
    }
  }
  elegidos.sort((a, b) => a.fecha.localeCompare(b.fecha));

  const hayAlertaPlanificada = elegidos.some((d) => fechasSet.has(d.fecha) && (hayRiesgoLluvia(d) || hayRiesgoViento(d)));

  return (
    <section
      aria-label="Previsión meteorológica de la zona"
      className={cn(
        "flex flex-col gap-esp2 rounded-xl border px-esp4 py-esp3 md:px-esp5",
        hayAlertaPlanificada
          ? "border-borde-aviso bg-fondo-aviso-sutil/40"
          : "border-borde-default bg-fondo-superficie",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-esp2">
        <div className="flex items-center gap-esp2">
          <span className="text-etiqueta uppercase text-texto-secundario">Tiempo en zona de instalación</span>
          {etiquetaZona && <span className="truncate text-xs text-texto-terciario">· {etiquetaZona}</span>}
        </div>
        {hayAlertaPlanificada && (
          <span className="rounded-completo bg-fondo-aviso-sutil px-2 py-0.5 text-micro font-semibold text-texto-aviso">
            Lluvia o viento previsto en días con instalación
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-esp2 sm:grid-cols-5">
        {elegidos.map((d) => {
          const lluvia = hayRiesgoLluvia(d);
          const viento = hayRiesgoViento(d);
          const conInstalacion = fechasSet.has(d.fecha);
          return (
            <div
              key={d.fecha}
              className={cn(
                "flex items-center gap-esp2 rounded-lg border px-esp2.5 py-esp2",
                conInstalacion && (lluvia || viento)
                  ? "border-borde-aviso bg-fondo-aviso-sutil/75"
                  : conInstalacion
                    ? "border-borde-marca/40 bg-fondo-marca-sutil/35"
                    : "border-borde-default bg-fondo-sutil/50",
              )}
            >
              <IconoMeteo tipo={d.icono} size={28} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium capitalize text-texto-primario">
                  {etiquetaDiaCorto(d.fecha, hoy)}
                </p>
                <p className="tabular-nums text-xs font-semibold text-texto-primario">
                  {d.tempMax}° <span className="font-normal text-texto-terciario">/ {d.tempMin}°</span>
                </p>
                <p
                  className={cn(
                    "tabular-nums text-micro",
                    lluvia ? "font-semibold text-texto-info" : viento ? "font-semibold text-texto-aviso" : "text-texto-terciario",
                  )}
                >
                  {d.probLluvia > 0 ? `${d.probLluvia}% lluvia` : `${d.vientoMax} km/h`}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Mini-insignia inline junto a cada punto de campaña con fecha dentro de los próximos 16 días. */
export function BadgeMeteoPunto({ dia }: { dia: PrevisionDia }) {
  const lluvia = hayRiesgoLluvia(dia);
  const viento = hayRiesgoViento(dia);
  return (
    <span
      title={`${dia.descripcion} · ${dia.tempMax}°/${dia.tempMin}° · lluvia ${dia.probLluvia}% (${dia.mmLluvia} mm) · viento ${dia.vientoMax} km/h`}
      className={cn(
        "inline-flex items-center gap-1 rounded-completo border px-2 py-0.5 text-micro font-medium tabular-nums",
        lluvia
          ? "border-borde-info bg-fondo-info-sutil text-texto-info"
          : viento
            ? "border-borde-aviso bg-fondo-aviso-sutil text-texto-aviso"
            : "border-borde-default bg-fondo-sutil text-texto-secundario",
      )}
    >
      <IconoMeteo tipo={dia.icono} size={14} />
      <span>{dia.tempMax}°</span>
      {lluvia && <span>· {dia.probLluvia}%</span>}
    </span>
  );
}
