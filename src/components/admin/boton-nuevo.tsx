"use client";

import { MazoAcciones, type AccionMazo } from "@/components/ui/mazo-acciones";

// Todas las acciones de creación de la administración (las mismas que «Acciones rápidas» de ⌘K).
const ACCIONES_ADMIN: AccionMazo[] = [
  {
    id: "documento",
    titulo: "Nuevo documento",
    descripcion: "Presupuesto, albarán o factura",
    icono: "documentos",
    href: "/admin/documentos/nuevo",
  },
  {
    id: "gasto",
    titulo: "Nuevo gasto",
    descripcion: "Factura de proveedor o ticket",
    icono: "gastos",
    href: "/admin/gastos/nuevo",
  },
  {
    id: "cliente",
    titulo: "Nuevo cliente",
    descripcion: "Empresa o contacto",
    icono: "clientes",
    href: "/admin/clientes/nuevo",
  },
  {
    id: "campana",
    titulo: "Nueva campaña",
    descripcion: "Soportes y puntos en el mapa",
    icono: "campanas",
    href: "/admin/campanas/nueva",
  },
  {
    id: "producto",
    titulo: "Nuevo producto o servicio",
    descripcion: "Artículo o formato del catálogo",
    icono: "catalogo",
    href: "/admin/catalogo?nuevo=1",
  },
  {
    id: "aviso",
    titulo: "Nuevo aviso",
    descripcion: "Notificación al equipo",
    icono: "avisos",
    href: "/admin/avisos/nuevo",
  },
];

/** CTA «Nuevo» del Resumen: mazo de cartas con todas las acciones de creación. */
export function BotonNuevoAdmin() {
  return <MazoAcciones acciones={ACCIONES_ADMIN} />;
}
