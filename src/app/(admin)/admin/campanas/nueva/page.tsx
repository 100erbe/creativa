import { createClient } from "@/lib/supabase/server";
import { lanzarSiError } from "@/lib/supabase/consulta";
import { CabeceraPagina } from "@/components/ui/cabecera-pagina";
import { FormularioCampana } from "./formulario-campana";
import { EnlaceVolver } from "@/components/shared/detail-layout";

export const dynamic = "force-dynamic";

export default async function PaginaNuevaCampana({
  searchParams,
}: {
  searchParams: Promise<{ cliente?: string; documento?: string }>;
}) {
  const { cliente, documento } = await searchParams;
  const supabase = await createClient();

  const [resClientes, resDocs] = await Promise.all([
    supabase
      .from("clientes")
      .select("id, razon_social, nombre_comercial")
      .eq("activo", true)
      .order("razon_social"),
    supabase
      .from("documentos")
      .select("id, cliente_id, tipo, estado, numero_completo, fecha, total, campana_id")
      .in("tipo", ["factura", "presupuesto", "albaran"])
      .neq("estado", "anulado")
      .order("fecha", { ascending: false })
      .order("id", { ascending: false })
      .limit(500),
  ]);
  lanzarSiError(resClientes, resDocs);

  const documentos = (resDocs.data ?? []).map((d) => ({
    ...d,
    total: Number(d.total),
  }));
  const documentoInicialId = Number(documento) || undefined;
  const docInicial = documentoInicialId ? documentos.find((d) => d.id === documentoInicialId) : undefined;
  const clienteInicialId = docInicial?.cliente_id ?? (Number(cliente) || undefined);

  return (
    <div className="flex max-w-2xl flex-col gap-esp5">
      <CabeceraPagina
        antes={
          <EnlaceVolver href="/admin/campanas" etiqueta="Campañas" />
        }
        titulo="Nueva campaña"
        subtitulo={
          <>
            Crea la campaña y luego marca sus puntos en el mapa. Puedes vincularla a una factura o presupuesto existente
            ahora o más adelante.
          </>
        }
      />
      <FormularioCampana
        clientes={resClientes.data ?? []}
        documentos={documentos}
        clienteInicialId={clienteInicialId}
        documentoInicialId={docInicial?.id}
      />
    </div>
  );
}
