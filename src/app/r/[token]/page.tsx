import { notFound } from "next/navigation";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { cargarEstadoCuenta } from "@/lib/estado-cuenta-datos";
import { HojaEstadoCuenta } from "@/components/admin/hoja-estado-cuenta";
import { Logo } from "@/components/ui/logo";
import { Icono } from "@/components/ui/iconos";
import { euros, fechaNumerica } from "@/lib/formato";
import { formatearIban } from "@/lib/documentos";

export const dynamic = "force-dynamic";

const TOKEN_HEX = /^[0-9a-f]{32}$/;

/**
 * Enlace público temporal (sin login) enviado al cliente en una reclamación por WhatsApp:
 * muestra su estado de cuenta actualizado y permite descargar en 1 clic los PDF de las facturas.
 */
export default async function PaginaReclamacionPublica({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ imprimir?: string }>;
}) {
  const { token } = await params;
  const soloHoja = (await searchParams).imprimir === "1";
  if (!TOKEN_HEX.test(token)) notFound();

  const admin = crearClienteAdmin();
  if (!admin) notFound();

  const { data: enlace } = await admin
    .from("enlaces_reclamacion")
    .select("id, cliente_id, documentos, activo, expira_en, vistas")
    .eq("token", token)
    .maybeSingle();

  if (!enlace || !enlace.activo || new Date(enlace.expira_en).getTime() < Date.now()) {
    notFound();
  }

  const datos = await cargarEstadoCuenta(admin, enlace.cliente_id);
  if (!datos) notFound();

  if (!soloHoja) {
    await admin
      .from("enlaces_reclamacion")
      .update({ vistas: (enlace.vistas ?? 0) + 1, ultima_vista_en: new Date().toISOString() })
      .eq("id", enlace.id);
  }

  if (soloHoja) {
    return (
      <div className="bg-documento-papel">
        <HojaEstadoCuenta d={datos} />
      </div>
    );
  }

  const idsPermitidos = new Set(enlace.documentos ?? []);
  const facturasEnlace = datos.estado.lineas.filter((l) => idsPermitidos.has(l.id));

  return (
    <main className="min-h-dvh bg-fondo-lienzo px-esp4 py-esp6">
      <div className="mx-auto flex max-w-4xl flex-col gap-esp5">
        <header className="flex flex-wrap items-center justify-between gap-esp4 rounded-xl border border-borde-default bg-fondo-superficie px-esp5 py-esp4">
          <div className="flex items-center gap-esp3">
            <Logo alto={36} />
            <div>
              <p className="text-xs text-texto-terciario">Estado de cuenta y facturas</p>
              <h1 className="text-lg font-bold text-texto-primario">{datos.cliente.razonSocial}</h1>
            </div>
          </div>
          <a
            href={`/r/${token}/pdf?archivo=estado`}
            className="inline-flex h-10 items-center justify-center gap-esp2 rounded-lg bg-fondo-marca px-esp4 text-sm font-medium text-texto-sobre-marca hover:bg-fondo-marca-hover"
          >
            <Icono nombre="descargar" size={16} />
            Descargar estado de cuenta (PDF)
          </a>
        </header>

        <section className="flex flex-col gap-esp3 rounded-xl border border-borde-default bg-fondo-superficie px-esp5 py-esp4">
          <div className="flex flex-wrap items-baseline justify-between gap-esp2">
            <div>
              <h2 className="text-sm font-semibold text-texto-primario">Documentos incluidos</h2>
              <p className="text-xs text-texto-terciario">
                Enlace válido hasta el {fechaNumerica(enlace.expira_en.slice(0, 10))}.
              </p>
            </div>
            <p className="tabular-nums text-sm text-texto-secundario">
              Total vencido:{" "}
              <strong className="text-base font-bold text-texto-critico">
                {euros(datos.estado.totalAReclamar)}
              </strong>
            </p>
          </div>

          {facturasEnlace.length > 0 && (
            <ul className="flex flex-col divide-y divide-borde-default rounded-lg border border-borde-default">
              {facturasEnlace.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center justify-between gap-esp3 px-esp4 py-esp3 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-texto-primario">{f.numero}</p>
                    <p className="tabular-nums text-xs text-texto-terciario">
                      Emitida el {fechaNumerica(f.fecha)} · vencimiento {fechaNumerica(f.vencimiento)} · pendiente{" "}
                      <strong className="text-texto-primario">{euros(f.saldo)}</strong>
                    </p>
                  </div>
                  <a
                    href={`/r/${token}/pdf?archivo=${f.id}`}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-borde-campo bg-fondo-superficie px-esp3 text-xs font-medium text-texto-primario hover:bg-fondo-sutil"
                  >
                    <Icono nombre="descargar" size={14} />
                    Descargar PDF
                  </a>
                </li>
              ))}
            </ul>
          )}

          {datos.cuenta && (
            <div className="rounded-lg bg-fondo-sutil px-esp4 py-esp3 text-xs text-texto-secundario">
              <p className="font-semibold text-texto-primario">Datos bancarios para transferencia</p>
              <p className="mt-0.5 tabular-nums">
                {datos.cuenta.banco} · IBAN <strong className="text-texto-primario">{formatearIban(datos.cuenta.iban)}</strong>
              </p>
            </div>
          )}
        </section>

        <div className="overflow-x-auto pb-esp4">
          <HojaEstadoCuenta d={datos} />
        </div>
      </div>
    </main>
  );
}
