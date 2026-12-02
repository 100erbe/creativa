-- 0051 — Línea de descuento global editable en el borrador: texto propio e importe fijo.
--
-- · descuento_global_texto: texto de la línea (vacío = «Descuento X %»).
-- · descuento_global_importe: importe fijo en € (positivo). Si está puesto manda sobre el %:
--   recalcular_documento deriva de él el % (con 6 decimales) para que todo lo que reparte el
--   descuento por línea o por tipo de IVA (vistas, PDF, libro AEAT, margen) siga cuadrando.
-- · descuento_global_pct pasa a NUMERIC(9,6) para guardar ese % exacto (hay que rehacer las vistas
--   que lo leen: Postgres no deja cambiar el tipo de una columna usada por una vista).

begin;

drop view if exists v_margen_documentos;
drop view if exists v_margen_lineas;
drop view if exists v_resumen_iva_trimestral;
drop trigger if exists trg_documentos_totales on documentos;  -- se crea de nuevo más abajo

alter table documentos alter column descuento_global_pct type numeric(9,6);
alter table documentos
  add column if not exists descuento_global_texto   text,
  add column if not exists descuento_global_importe numeric(12,2)
    check (descuento_global_importe is null or descuento_global_importe >= 0);

create view v_margen_lineas with (security_invoker = on) as
 SELECT l.id AS linea_id,
    l.documento_id,
    d.tipo,
    d.estado,
    d.fecha,
    d.cliente_id,
    l.producto_id,
    l.formato_id,
    l.descripcion,
    l.unidad,
    l.cantidad,
    round(l.importe * (1::numeric - d.descuento_global_pct / 100::numeric), 2) AS base_neta,
    l.coste_unitario,
    round(l.cantidad * l.coste_unitario, 2) AS coste_total,
    round(l.importe * (1::numeric - d.descuento_global_pct / 100::numeric), 2) - round(l.cantidad * l.coste_unitario, 2) AS beneficio
   FROM lineas_documento l
     JOIN documentos d ON d.id = l.documento_id;

create view v_margen_documentos with (security_invoker = on) as
 SELECT d.id AS documento_id,
    d.tipo,
    d.estado,
    d.fecha,
    d.cliente_id,
    d.base_imponible,
    count(m.linea_id) AS lineas,
    count(m.linea_id) FILTER (WHERE m.coste_unitario IS NULL) AS lineas_sin_coste,
    COALESCE(sum(m.base_neta) FILTER (WHERE m.coste_unitario IS NULL), 0::numeric) AS base_sin_coste,
    COALESCE(sum(m.base_neta) FILTER (WHERE m.coste_unitario IS NOT NULL), 0::numeric) AS base_con_coste,
    COALESCE(sum(m.coste_total), 0::numeric) AS coste_total,
    COALESCE(sum(m.beneficio), 0::numeric) AS beneficio,
        CASE
            WHEN COALESCE(sum(m.base_neta) FILTER (WHERE m.coste_unitario IS NOT NULL), 0::numeric) <> 0::numeric THEN round(100::numeric * sum(m.beneficio) / sum(m.base_neta) FILTER (WHERE m.coste_unitario IS NOT NULL), 1)
            ELSE NULL::numeric
        END AS margen_pct
   FROM documentos d
     LEFT JOIN v_margen_lineas m ON m.documento_id = d.id
  GROUP BY d.id;

create view v_resumen_iva_trimestral with (security_invoker = on) as
 SELECT d.anio AS ejercicio,
    EXTRACT(quarter FROM d.fecha)::integer AS trimestre,
    l.iva_pct,
    round(sum(l.importe * (1::numeric - d.descuento_global_pct / 100::numeric)), 2) AS base_imponible,
    round(sum(l.importe * (1::numeric - d.descuento_global_pct / 100::numeric) *
        CASE
            WHEN d.regimen_iva = ANY (ARRAY['intracomunitario'::regimen_iva, 'exento'::regimen_iva]) THEN 0::numeric
            ELSE l.iva_pct
        END / 100::numeric), 2) AS cuota_iva,
    count(DISTINCT d.id) AS num_facturas
   FROM documentos d
     JOIN lineas_documento l ON l.documento_id = d.id
  WHERE (d.tipo = ANY (ARRAY['factura'::tipo_documento, 'rectificativa'::tipo_documento])) AND (d.estado <> ALL (ARRAY['borrador'::estado_documento, 'anulado'::estado_documento]))
  GROUP BY d.anio, (EXTRACT(quarter FROM d.fecha)::integer), l.iva_pct
  ORDER BY d.anio, (EXTRACT(quarter FROM d.fecha)::integer), l.iva_pct;

-- Mismos permisos que tenían las vistas.
revoke all on v_margen_lineas, v_margen_documentos, v_resumen_iva_trimestral from public, anon, authenticated;
grant all on v_margen_lineas, v_margen_documentos to authenticated, service_role;
grant all on v_resumen_iva_trimestral to anon, authenticated, service_role;

-- Totales: el importe fijo (si lo hay) manda; si no, el %.
create or replace function public.recalcular_documento(p_doc integer)
 returns void
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare d documentos%rowtype; v_suma numeric; v_iva numeric; v_dto numeric; v_pct numeric; v_factor numeric;
begin
  select * into d from documentos where id = p_doc;
  select coalesce(sum(importe), 0) into v_suma from lineas_documento where documento_id = p_doc;

  if d.descuento_global_importe is not null then
    -- Mismo signo que la suma (en una rectificativa las líneas van en negativo) y nunca más que la suma.
    v_dto := sign(v_suma) * least(d.descuento_global_importe, abs(v_suma));
    v_pct := case when v_suma = 0 then 0 else round(v_dto / v_suma * 100, 6) end;
  else
    v_pct := d.descuento_global_pct;
    v_dto := round(v_suma * v_pct / 100, 2);
  end if;
  v_factor := case when v_suma = 0 then 1 else 1 - v_dto / v_suma end;

  -- IVA por tipo, redondeado por tipo (como exige el desglose de la factura)
  select coalesce(sum(round(b * iva / 100, 2)), 0) into v_iva
    from (select l.iva_pct as iva, sum(l.importe) * v_factor as b
            from lineas_documento l where l.documento_id = p_doc group by l.iva_pct) t;
  if d.regimen_iva in ('intracomunitario','exento') then v_iva := 0; end if;

  update documentos set
    descuento_global_pct = v_pct,
    suma_lineas          = v_suma,
    importe_descuento    = v_dto,
    base_imponible       = v_suma - v_dto,
    cuota_iva            = v_iva,
    importe_retencion    = round((v_suma - v_dto) * retencion_pct / 100, 2),
    total                = (v_suma - v_dto) + v_iva - round((v_suma - v_dto) * retencion_pct / 100, 2)
  where id = p_doc;
end $function$;

create or replace function public.trg_cabecera_recalcular()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  if (new.descuento_global_pct, new.descuento_global_importe, new.retencion_pct, new.regimen_iva)
     is distinct from (old.descuento_global_pct, old.descuento_global_importe, old.retencion_pct, old.regimen_iva) then
    perform recalcular_documento(new.id);
  end if;
  return null;
end $function$;

drop trigger if exists trg_documentos_totales on documentos;
create trigger trg_documentos_totales
  after update of descuento_global_pct, descuento_global_importe, retencion_pct, regimen_iva on documentos
  for each row execute function trg_cabecera_recalcular();

-- Convertir y duplicar copian también el texto y el importe fijo del descuento.
do $$
declare v_def text; v_nueva text;
begin
  v_def := pg_get_functiondef('convertir_documento(integer,tipo_documento,text,text)'::regprocedure);
  v_nueva := replace(replace(v_def,
    'cuenta_cobro_id, descuento_global_pct, retencion_pct,',
    'cuenta_cobro_id, descuento_global_pct, descuento_global_texto, descuento_global_importe, retencion_pct,'),
    'o.descuento_global_pct, o.retencion_pct, o.id,',
    'o.descuento_global_pct, o.descuento_global_texto, o.descuento_global_importe, o.retencion_pct, o.id,');
  if v_nueva = v_def or position('o.descuento_global_texto' in v_nueva) = 0 then
    raise exception 'convertir_documento: no se ha podido añadir el descuento editable';
  end if;
  execute v_nueva;

  v_def := pg_get_functiondef('duplicar_documento(integer,date)'::regprocedure);
  v_nueva := replace(replace(v_def,
    'descuento_global_pct, retencion_pct, notas_internas,',
    'descuento_global_pct, descuento_global_texto, descuento_global_importe, retencion_pct, notas_internas,'),
    'o.descuento_global_pct, o.retencion_pct, o.notas_internas,',
    'o.descuento_global_pct, o.descuento_global_texto, o.descuento_global_importe, o.retencion_pct, o.notas_internas,');
  if v_nueva = v_def or position('o.descuento_global_texto' in v_nueva) = 0 then
    raise exception 'duplicar_documento: no se ha podido añadir el descuento editable';
  end if;
  execute v_nueva;
end $$;

commit;
