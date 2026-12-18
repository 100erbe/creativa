"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Icono, type NombreIcono } from "@/components/ui/iconos";
import { Logo } from "@/components/ui/logo";
import { MenuCuenta } from "@/components/ui/menu-cuenta";
import { CabeceraMovil, type ConfigCabeceraMovil } from "@/components/ui/cabecera-movil";
import { abrirPaletaComandos } from "@/components/admin/paleta-comandos";
import { createClient } from "@/lib/supabase/client";
import { liberarDispositivo } from "@/lib/push/cliente";
import { cn } from "@/lib/cn";
import { atraparFoco } from "@/lib/trampa-foco";

// Barra lateral del sistema "Documentos" ("Navigation / Sidebar" de Figma): 232 px, superficie blanca,
// padding 24/16/16/16. Logo · búsqueda ⌘K · Resumen · GESTIÓN · FINANZAS · (espacio) · Ajustes, Ayuda ·
// menú de cuenta. Los avisos no están aquí: van en la cabecera de cada página (y en la cabecera móvil).

type EnlaceNav = {
  href: string;
  etiqueta: string;
  icono: NombreIcono;
  badgeKey?: "vencidas90";
};

const SECCIONES: { titulo?: string; enlaces: EnlaceNav[] }[] = [
  { enlaces: [{ href: "/admin/panel", etiqueta: "Inicio", icono: "panel" }] },
  {
    titulo: "Gestión",
    enlaces: [
      { href: "/admin/clientes", etiqueta: "Clientes", icono: "clientes" },
      { href: "/admin/campanas", etiqueta: "Campañas", icono: "campanas" },
      { href: "/admin/catalogo", etiqueta: "Catálogo", icono: "catalogo" },
    ],
  },
  {
    titulo: "Finanzas",
    enlaces: [
      { href: "/admin/documentos", etiqueta: "Documentos", icono: "documentos" },
      { href: "/admin/cobros", etiqueta: "Cobros", icono: "cobros", badgeKey: "vencidas90" },
      { href: "/admin/gastos", etiqueta: "Gastos", icono: "gastos" },
      { href: "/admin/contabilidad", etiqueta: "Contabilidad", icono: "contabilidad" },
      { href: "/admin/rentabilidad", etiqueta: "Rentabilidad", icono: "rentabilidad" },
    ],
  },
];

const INFERIOR: EnlaceNav[] = [
  { href: "/admin/ajustes", etiqueta: "Ajustes", icono: "ajustes" },
  { href: "/admin/ayuda", etiqueta: "Ayuda", icono: "ayuda" },
];

const ACCESOS_MOVIL: EnlaceNav[] = [
  { href: "/admin/panel", etiqueta: "Inicio", icono: "panel" },
  { href: "/admin/documentos", etiqueta: "Docs", icono: "documentos" },
  { href: "/admin/cobros", etiqueta: "Cobros", icono: "cobros", badgeKey: "vencidas90" },
  { href: "/admin/campanas", etiqueta: "Campañas", icono: "campanas" },
];

/** Resuelve el estado contextual de la cabecera móvil según la ruta activa. */
function resolverCabeceraAdmin(pathname: string): ConfigCabeceraMovil {
  // 1. Vistas raíz de la barra inferior
  if (pathname === "/admin/panel") {
    return { modo: "logo", titulo: "Inicio", mostrarBusqueda: true, mostrarAvisos: true };
  }
  if (pathname === "/admin/documentos") {
    return { modo: "titulo", titulo: "Documentos", mostrarBusqueda: true, mostrarAvisos: true };
  }
  if (pathname === "/admin/cobros") {
    return { modo: "titulo", titulo: "Cobros", mostrarBusqueda: true, mostrarAvisos: true };
  }
  if (pathname === "/admin/campanas") {
    return { modo: "titulo", titulo: "Campañas", mostrarBusqueda: true, mostrarAvisos: true };
  }

  // 2. Secciones secundarias (accesibles desde el menú lateral derecho)
  if (pathname === "/admin/clientes") {
    return { modo: "volver", titulo: "Clientes", hrefVolver: "/admin/panel", usarHistorial: true, revelarTituloAlScroll: true, mostrarBusqueda: true, mostrarAvisos: true };
  }
  if (pathname === "/admin/catalogo") {
    return { modo: "volver", titulo: "Catálogo", hrefVolver: "/admin/panel", usarHistorial: true, revelarTituloAlScroll: true, mostrarBusqueda: true, mostrarAvisos: true };
  }
  if (pathname === "/admin/gastos") {
    return { modo: "volver", titulo: "Gastos", hrefVolver: "/admin/panel", usarHistorial: true, revelarTituloAlScroll: true, mostrarBusqueda: true, mostrarAvisos: true };
  }
  if (pathname === "/admin/contabilidad") {
    return { modo: "volver", titulo: "Contabilidad", hrefVolver: "/admin/panel", usarHistorial: true, revelarTituloAlScroll: true, mostrarBusqueda: true, mostrarAvisos: true };
  }
  if (pathname === "/admin/rentabilidad") {
    return { modo: "volver", titulo: "Rentabilidad", hrefVolver: "/admin/panel", usarHistorial: true, revelarTituloAlScroll: true, mostrarBusqueda: true, mostrarAvisos: true };
  }
  if (pathname === "/admin/ajustes") {
    return { modo: "volver", titulo: "Ajustes", hrefVolver: "/admin/panel", usarHistorial: true, revelarTituloAlScroll: true, mostrarBusqueda: true, mostrarAvisos: true };
  }
  if (pathname === "/admin/ayuda") {
    return { modo: "volver", titulo: "Ayuda", hrefVolver: "/admin/panel", usarHistorial: true, revelarTituloAlScroll: true, mostrarBusqueda: true, mostrarAvisos: true };
  }
  if (pathname === "/admin/cuenta") {
    return { modo: "volver", titulo: "Mi cuenta", hrefVolver: "/admin/panel", usarHistorial: true, revelarTituloAlScroll: true, mostrarBusqueda: false, mostrarAvisos: true };
  }
  if (pathname === "/admin/avisos") {
    return { modo: "volver", titulo: "Avisos", hrefVolver: "/admin/panel", usarHistorial: true, revelarTituloAlScroll: true, mostrarBusqueda: true, mostrarAvisos: false };
  }

  // 3. Flujos de creación / edición / impresión (sin campana ni distracciones)
  if (pathname.startsWith("/admin/documentos/nuevo")) {
    return { modo: "volver", titulo: "Nuevo documento", hrefVolver: "/admin/documentos", etiquetaVolver: "Documentos", mostrarBusqueda: false, mostrarAvisos: false };
  }
  const matchDocImprimir = pathname.match(/^\/admin\/documentos\/(\d+)\/imprimir$/);
  if (matchDocImprimir) {
    return { modo: "volver", titulo: "Imprimir", hrefVolver: `/admin/documentos/${matchDocImprimir[1]}`, etiquetaVolver: "Documento", mostrarBusqueda: false, mostrarAvisos: false };
  }
  if (pathname.startsWith("/admin/campanas/nueva")) {
    return { modo: "volver", titulo: "Nueva campaña", hrefVolver: "/admin/campanas", etiquetaVolver: "Campañas", mostrarBusqueda: false, mostrarAvisos: false };
  }
  if (pathname.startsWith("/admin/clientes/nuevo")) {
    return { modo: "volver", titulo: "Nuevo cliente", hrefVolver: "/admin/clientes", etiquetaVolver: "Clientes", mostrarBusqueda: false, mostrarAvisos: false };
  }
  const matchClienteEditar = pathname.match(/^\/admin\/clientes\/(\d+)\/editar$/);
  if (matchClienteEditar) {
    return { modo: "volver", titulo: "Editar cliente", hrefVolver: `/admin/clientes/${matchClienteEditar[1]}`, etiquetaVolver: "Cliente", mostrarBusqueda: false, mostrarAvisos: false };
  }
  if (pathname.startsWith("/admin/gastos/nuevo")) {
    return { modo: "volver", titulo: "Nuevo gasto", hrefVolver: "/admin/gastos", etiquetaVolver: "Gastos", mostrarBusqueda: false, mostrarAvisos: false };
  }
  const matchGastoEditar = pathname.match(/^\/admin\/gastos\/(\d+)\/editar$/);
  if (matchGastoEditar) {
    return { modo: "volver", titulo: "Editar gasto", hrefVolver: `/admin/gastos/${matchGastoEditar[1]}`, etiquetaVolver: "Gasto", mostrarBusqueda: false, mostrarAvisos: false };
  }
  if (pathname.startsWith("/admin/avisos/nuevo")) {
    return { modo: "volver", titulo: "Nuevo aviso", hrefVolver: "/admin/avisos", etiquetaVolver: "Avisos", mostrarBusqueda: false, mostrarAvisos: false };
  }

  // 4. Fichas de detalle y subpáginas
  if (/^\/admin\/documentos\/\d+$/.test(pathname)) {
    return { modo: "volver", titulo: "Documento", hrefVolver: "/admin/documentos", etiquetaVolver: "Documentos", mostrarBusqueda: true, mostrarAvisos: true };
  }
  if (/^\/admin\/campanas\/\d+$/.test(pathname)) {
    return { modo: "volver", titulo: "Campaña", hrefVolver: "/admin/campanas", etiquetaVolver: "Campañas", mostrarBusqueda: true, mostrarAvisos: true };
  }
  const matchEstadoCuenta = pathname.match(/^\/admin\/clientes\/(\d+)\/estado-cuenta$/);
  if (matchEstadoCuenta) {
    return { modo: "volver", titulo: "Estado de cuenta", hrefVolver: `/admin/clientes/${matchEstadoCuenta[1]}`, etiquetaVolver: "Cliente", mostrarBusqueda: false, mostrarAvisos: true };
  }
  if (/^\/admin\/clientes\/\d+$/.test(pathname)) {
    return { modo: "volver", titulo: "Cliente", hrefVolver: "/admin/clientes", etiquetaVolver: "Clientes", mostrarBusqueda: true, mostrarAvisos: true };
  }
  if (/^\/admin\/gastos\/\d+$/.test(pathname)) {
    return { modo: "volver", titulo: "Gasto", hrefVolver: "/admin/gastos", etiquetaVolver: "Gastos", mostrarBusqueda: true, mostrarAvisos: true };
  }
  if (/^\/admin\/avisos\/\d+$/.test(pathname)) {
    return { modo: "volver", titulo: "Aviso", hrefVolver: "/admin/avisos", etiquetaVolver: "Avisos", mostrarBusqueda: false, mostrarAvisos: false };
  }
  if (pathname.startsWith("/admin/ajustes/")) {
    const titulosAjustes: Record<string, { titulo: string; avisos: boolean }> = {
      "/admin/ajustes/empresa": { titulo: "Empresa", avisos: false },
      "/admin/ajustes/equipo": { titulo: "Equipo", avisos: true },
      "/admin/ajustes/pagos": { titulo: "Pagos", avisos: true },
      "/admin/ajustes/gmail": { titulo: "Gmail", avisos: true },
      "/admin/ajustes/avisos": { titulo: "Avisos", avisos: true },
      "/admin/ajustes/catalogo": { titulo: "Catálogo", avisos: true },
    };
    const info = titulosAjustes[pathname];
    return {
      modo: "volver",
      titulo: info?.titulo ?? "Ajustes",
      hrefVolver: "/admin/ajustes",
      etiquetaVolver: "Ajustes",
      mostrarBusqueda: false,
      mostrarAvisos: info?.avisos ?? true,
    };
  }

  return { modo: "logo", titulo: "Inicio", mostrarBusqueda: true, mostrarAvisos: true };
}

/**
 * Shell de navegación administrativa:
 * - Escritorio (md+): barra lateral fija con secciones, búsqueda ⌘K y menú de cuenta.
 * - Móvil (< md): cabecera contextual (título/volver, búsqueda, avisos) + barra inferior + cajón derecho.
 */
export function BarraLateral({
  nombre,
  rolEtiqueta,
  iniciales,
  avatarUrl = null,
  noLeidos = 0,
  vencidas90 = 0,
}: {
  nombre: string;
  rolEtiqueta: string;
  iniciales: string;
  /** Foto de perfil ya firmada (o null: iniciales). */
  avatarUrl?: string | null;
  noLeidos?: number;
  vencidas90?: number;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = createClient();
  const [abierto, setAbierto] = useState(false);

  // En los asistentes a pantalla completa móviles ya hay barra inferior de acción propia.
  const ocultarBarraInferior =
    pathname.startsWith("/admin/documentos/nuevo") || /^\/admin\/documentos\/\d+$/.test(pathname);

  useEffect(() => setAbierto(false), [pathname]);
  useEffect(() => {
    if (!abierto) return;
    const alTeclear = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [abierto]);

  async function salir() {
    await liberarDispositivo();
    await supabase.auth.signOut();
    router.push("/entrar");
    router.refresh();
  }

  const conteoDe = (e: EnlaceNav) => (e.badgeKey === "vencidas90" ? vencidas90 : 0);

  const botonPaleta = (
    <button
      type="button"
      onClick={() => {
        setAbierto(false);
        abrirPaletaComandos();
      }}
      aria-label="Abrir búsqueda rápida y comandos (Ctrl+K)"
      className="flex min-h-11 w-full items-center gap-esp2 rounded-lg border border-borde-default bg-fondo-sutil pl-esp3 pr-esp2 text-etiqueta text-texto-secundario transition-[background-color,border-color,transform] duration-rapida ease-suave hover:border-borde-fuerte hover:bg-fondo-hover active:scale-press md:min-h-10"
    >
      <Icono nombre="buscar" size={20} className="text-icono-default" />
      <span className="flex-1 text-left">Buscar…</span>
      <kbd className="font-sans text-etiqueta text-texto-secundario">⌘K</kbd>
    </button>
  );

  const itemNav = (enlace: EnlaceNav) => {
    const activo = pathname.startsWith(enlace.href);
    const conteo = conteoDe(enlace);
    return (
      <Link
        key={enlace.href}
        href={enlace.href}
        aria-current={activo ? "page" : undefined}
        className={cn(
          "flex min-h-11 items-center gap-esp3 rounded-lg px-esp3 text-cuerpo transition-colors duration-rapida ease-suave md:min-h-[42px]",
          activo ? "bg-fondo-marca-sutil text-texto-marca" : "text-texto-primario hover:bg-fondo-sutil",
        )}
      >
        <Icono nombre={enlace.icono} size={20} className={activo ? "text-icono-marca" : "text-icono-default"} />
        <span className="min-w-0 flex-1 truncate">{enlace.etiqueta}</span>
        {conteo > 0 && (
          <span
            className="tabular-nums rounded-completo bg-fondo-critico px-1.5 py-0.5 text-micro font-semibold leading-none text-texto-inverso"
            title={`${conteo} facturas vencidas 90+ días`}
          >
            {conteo > 99 ? "99+" : conteo}
          </span>
        )}
      </Link>
    );
  };

  const navegacion = (
    <nav aria-label="Navegación principal" className="flex flex-col gap-esp4">
      {SECCIONES.map((seccion, i) => (
        <div key={seccion.titulo ?? i} className="flex flex-col gap-esp1">
          {seccion.titulo && (
            <p className="text-etiqueta uppercase text-texto-secundario">{seccion.titulo}</p>
          )}
          {seccion.enlaces.map(itemNav)}
        </div>
      ))}
    </nav>
  );

  const inferior = (
    <nav aria-label="Ajustes y ayuda" className="flex flex-col gap-esp2">
      {INFERIOR.map(itemNav)}
    </nav>
  );

  const cuenta = (
    <MenuCuenta
      nombre={nombre}
      rolEtiqueta={rolEtiqueta}
      iniciales={iniciales}
      avatarUrl={avatarUrl}
      hrefCuenta="/admin/cuenta"
      onSalir={salir}
    />
  );

  return (
    <>
      {/* Escritorio */}
      <aside className="sticky top-0 hidden h-dvh w-[232px] shrink-0 flex-col gap-esp2 overflow-y-auto bg-fondo-superficie pb-esp4 pl-esp4 pr-esp4 pt-esp6 md:flex print:hidden">
        <div className="pb-esp4 pl-esp3">
          <Link href="/admin/panel" aria-label="Ir a Inicio" className="inline-flex rounded-lg outline-offset-4">
            <Logo alto={40} />
          </Link>
        </div>
        {botonPaleta}
        <div className="pt-esp4">{navegacion}</div>
        <div className="flex-1" />
        {inferior}
        <div className="h-px bg-borde-default" />
        {cuenta}
      </aside>

      {/* Móvil: cabecera contextual fija */}
      <CabeceraMovil
        config={resolverCabeceraAdmin(pathname)}
        hrefInicio="/admin/panel"
        hrefAvisos="/admin/avisos"
        noLeidos={noLeidos}
        onBuscar={abrirPaletaComandos}
        className="md:hidden print:hidden"
      />

      {/* Móvil: barra inferior de navegación rápida */}
      {!ocultarBarraInferior && (
        <nav
          aria-label="Navegación rápida móvil"
          className="fixed inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 mx-auto grid w-[calc(100%-3rem)] max-w-lg grid-cols-5 gap-esp1 rounded-[28px] border border-borde-default/70 bg-fondo-superficie/90 p-esp1 shadow-elevado backdrop-blur-md md:hidden print:hidden"
        >
          {ACCESOS_MOVIL.map((item) => {
            const activo = pathname.startsWith(item.href);
            const conteo = conteoDe(item);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={activo ? "page" : undefined}
                className={cn(
                  "relative flex min-h-12 flex-col items-center justify-center gap-esp1 rounded-[22px] py-esp1 text-etiqueta transition-[background-color,color,transform] duration-rapida ease-suave active:scale-press",
                  activo
                    ? "bg-fondo-marca-sutil text-texto-marca"
                    : "text-texto-secundario hover:bg-fondo-sutil hover:text-texto-primario",
                )}
              >
                <span className="relative">
                  <Icono nombre={item.icono} size={20} grueso={activo} className={activo ? "text-icono-marca" : "text-icono-default"} />
                  {conteo > 0 && (
                    <span
                      aria-label={`${conteo} vencidas 90+ días`}
                      className="tabular-nums absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-completo bg-fondo-critico px-esp1 text-micro font-semibold leading-none text-texto-inverso"
                    >
                      {conteo > 9 ? "9+" : conteo}
                    </span>
                  )}
                </span>
                <span className="max-w-full truncate">{item.etiqueta}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setAbierto(true)}
            aria-label="Más opciones del menú"
            aria-expanded={abierto}
            className={cn(
              "relative flex min-h-12 flex-col items-center justify-center gap-esp1 rounded-[22px] py-esp1 text-etiqueta transition-[background-color,color,transform] duration-rapida ease-suave active:scale-press",
              abierto
                ? "bg-fondo-marca-sutil text-texto-marca"
                : "text-texto-secundario hover:bg-fondo-sutil hover:text-texto-primario",
            )}
          >
            <Icono nombre="menu" size={20} grueso={abierto} className={abierto ? "text-icono-marca" : "text-icono-default"} />
            <span className="max-w-full truncate">Menú</span>
          </button>
        </nav>
      )}

      {/* Móvil: cajón lateral completo */}
      {abierto && (
        <div ref={atraparFoco} className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Menú completo">
          <button
            type="button"
            aria-label="Cerrar menú"
            onClick={() => setAbierto(false)}
            className="animate-velo-entrar absolute inset-0 bg-fondo-velo"
          />
          <aside className="animate-cajon-entrar absolute inset-y-0 right-0 flex w-[min(82vw,300px)] flex-col gap-esp2 overflow-y-auto bg-fondo-superficie px-esp4 py-esp4 pt-[max(theme(spacing.esp4),env(safe-area-inset-top))] pb-[max(theme(spacing.esp4),env(safe-area-inset-bottom))] shadow-elevado">
            <div className="flex items-center pb-esp2">
              <Link
                href="/admin/panel"
                onClick={() => setAbierto(false)}
                aria-label="Ir a Inicio"
                className="inline-flex rounded-lg pl-esp1 outline-offset-4"
              >
                <Logo alto={32} />
              </Link>
              <button
                type="button"
                onClick={() => setAbierto(false)}
                aria-label="Cerrar menú"
                className="ml-auto flex h-11 w-11 items-center justify-center rounded-lg text-icono-default transition-colors duration-rapida ease-suave hover:bg-fondo-sutil active:scale-press"
              >
                <Icono nombre="cerrar" size={20} />
              </button>
            </div>
            {botonPaleta}
            <div className="pt-esp2">{navegacion}</div>
            <div className="flex-1" />
            {inferior}
            <div className="h-px bg-borde-default" />
            {cuenta}
          </aside>
        </div>
      )}
    </>
  );
}
