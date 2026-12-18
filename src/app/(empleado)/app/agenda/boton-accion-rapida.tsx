"use client";

import { useEffect, useRef, useState } from "react";
import { ModalFotoRapida, type CapturaFoto } from "@/components/empleado/modal-foto-rapida";
import type { PuntoActivoAgenda } from "@/lib/distancia";
import { obtenerUbicacion } from "@/lib/ubicacion";
import { MazoAcciones } from "@/components/ui/mazo-acciones";
import { ModalIncidenciaRapida } from "@/components/empleado/modal-incidencia-rapida";

const CLAVE_UBICACION = "creativa.incluirUbicacion";

/**
 * Botón «Nuevo» de la cabecera de Inicio y Agenda: mazo de cartas con las acciones de creación
 * de un empleado: Nuevo gasto, Nueva foto instalación (abre la cámara) y Nueva incidencia
 * (solo sobre sus puntos asignados).
 */
export function BotonAccionRapida({ puntosActivos }: { puntosActivos: PuntoActivoAgenda[] }) {
  const [captura, setCaptura] = useState<CapturaFoto | null>(null);
  const [incluirUbicacion, setIncluirUbicacion] = useState(true);
  const [incidenciaAbierta, setIncidenciaAbierta] = useState(false);

  const inputCamaraRef = useRef<HTMLInputElement>(null);
  const inputGaleriaRef = useRef<HTMLInputElement>(null);
  const promesaUbicacionRef = useRef<ReturnType<typeof obtenerUbicacion> | null>(null);

  useEffect(() => {
    try {
      if (localStorage.getItem(CLAVE_UBICACION) === "no") setIncluirUbicacion(false);
    } catch {
      /* sin almacenamiento */
    }
  }, []);

  function cambiarIncluirUbicacion(valor: boolean) {
    setIncluirUbicacion(valor);
    try {
      localStorage.setItem(CLAVE_UBICACION, valor ? "si" : "no");
    } catch {
      /* ignorar */
    }
  }

  function abrirCamara() {
    if (puntosActivos.length === 0) return;
    promesaUbicacionRef.current = incluirUbicacion ? obtenerUbicacion() : null;
    inputCamaraRef.current?.click();
  }

  function abrirGaleria() {
    if (puntosActivos.length === 0) return;
    promesaUbicacionRef.current = incluirUbicacion ? obtenerUbicacion() : null;
    inputGaleriaRef.current?.click();
  }

  function onFotoCamara(e: React.ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    if (!archivo) return;
    setCaptura({
      archivo,
      origenFoto: "camara",
      promesaUbicacion: promesaUbicacionRef.current,
    });
    promesaUbicacionRef.current = null;
  }

  function onFotoGaleria(e: React.ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    if (!archivo) return;
    setCaptura({
      archivo,
      origenFoto: "galeria",
      promesaUbicacion: promesaUbicacionRef.current,
    });
    promesaUbicacionRef.current = null;
  }

  const hayPuntos = puntosActivos.length > 0;

  return (
    <>
      <input
        ref={inputCamaraRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={onFotoCamara}
        className="hidden"
      />
      <input
        ref={inputGaleriaRef}
        type="file"
        accept="image/*"
        onChange={onFotoGaleria}
        className="hidden"
      />

      <MazoAcciones
        acciones={[
          {
            id: "gasto",
            titulo: "Nuevo gasto",
            descripcion: "Registrar ticket o gasto menor",
            icono: "gastos",
            href: "/app/gastos/nuevo",
          },
          {
            id: "foto",
            titulo: "Nueva foto instalación",
            descripcion: hayPuntos ? "Hacer foto y asignar a un punto" : "No tienes puntos activos",
            icono: "camara",
            alElegir: abrirCamara,
            deshabilitada: !hayPuntos,
          },
          {
            id: "incidencia",
            titulo: "Nueva incidencia",
            descripcion: hayPuntos ? "Avisar de un problema en un punto" : "No tienes puntos activos",
            icono: "alerta",
            tono: "peligro",
            alElegir: () => setIncidenciaAbierta(true),
            deshabilitada: !hayPuntos,
          },
        ]}
      />

      <ModalIncidenciaRapida
        abierto={incidenciaAbierta}
        puntosActivos={puntosActivos}
        onCerrar={() => setIncidenciaAbierta(false)}
      />

      <ModalFotoRapida
        captura={captura}
        puntosActivos={puntosActivos}
        incluirUbicacion={incluirUbicacion}
        onCambiarIncluirUbicacion={cambiarIncluirUbicacion}
        onRepetirCamara={abrirCamara}
        onElegirGaleria={abrirGaleria}
        onCerrar={() => setCaptura(null)}
      />
    </>
  );
}
