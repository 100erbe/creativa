-- =====================================================================
-- CREATIVA — Abonos: compensación o reembolso en vez de forma de pago (19/12/2026)
-- =====================================================================
-- Una rectificativa en negativo (abono) no la paga el cliente: lo que hay que
-- decir es cómo se le devuelve el importe.
--   · compensacion → se descuenta de la factura rectificada (si está pendiente)
--                    o de las próximas facturas.
--   · reembolso    → se le devuelve por transferencia; fecha_vencimiento es la
--                    fecha prevista del reembolso.
-- La rectificativa nueva (abono total o parcial) ya no copia la forma de pago ni
-- la cuenta de cobro de la factura, y propone reembolso si la factura tiene algún
-- cobro y compensación si no. «Solo datos» (importe 0) no lleva liquidación.
-- Las rectificativas existentes no se tocan: liquidacion_abono queda NULL.
-- =====================================================================

alter table public.documentos
  add column if not exists liquidacion_abono text
    check (liquidacion_abono is null or liquidacion_abono in ('compensacion', 'reembolso'));

comment on column public.documentos.liquidacion_abono is
  'Abonos (rectificativas en negativo): compensacion o reembolso. NULL en las anteriores al 19/12/2026.';

create or replace function public.convertir_documento(
  p_origen integer,
  p_tipo tipo_documento,
  p_motivo text default null,
  p_causa text default null,
  p_modo text default null
)
 returns integer
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare o documentos%rowtype; v_nuevo int; v_signo int := 1; v_rectificado numeric; v_rectificativas text;
        v_causa text; v_modo text; v_liquidacion text;
begin
  select * into o from documentos where id = p_origen for update;
  if o.id is null then raise exception 'El documento % no existe', p_origen; end if;

  if p_tipo = 'rectificativa' then
    if o.tipo <> 'factura' or o.estado = 'borrador' then
      raise exception 'Solo se rectifican facturas emitidas';
    end if;
    v_causa := coalesce(p_causa, 'R1');
    if v_causa not in ('R1', 'R2', 'R3', 'R4', 'R5') then
      raise exception 'Causa de rectificación no válida (%)', v_causa;
    end if;
    v_modo := coalesce(p_modo, 'total');
    if v_modo not in ('total', 'diferencias', 'datos') then
      raise exception 'Tipo de rectificación no válido (%)', v_modo;
    end if;
    -- Ya hay un borrador: se devuelve tal cual (sus líneas pueden estar ya editadas).
    select id into v_nuevo from documentos
     where documento_origen_id = o.id and tipo = 'rectificativa' and estado = 'borrador'
     order by id limit 1;
    if v_nuevo is not null then
      update documentos set
        motivo_rectificacion = coalesce(nullif(trim(p_motivo), ''), motivo_rectificacion),
        causa_rectificacion  = coalesce(p_causa, causa_rectificacion)
      where id = v_nuevo;
      return v_nuevo;
    end if;
    select coalesce(sum(total), 0), string_agg(numero_completo, ', ' order by id)
      into v_rectificado, v_rectificativas
      from documentos
     where documento_origen_id = o.id and tipo = 'rectificativa' and estado <> 'borrador';
    if v_rectificativas is not null and o.total + v_rectificado <= 0.005 then
      raise exception 'La factura % ya está rectificada por completo (%)', o.numero_completo, v_rectificativas;
    end if;
    v_signo := case when v_modo = 'datos' then 1 else -1 end;
    -- Abono: no hay forma de pago del cliente, sino cómo se le devuelve. Si la factura ya está
    -- cobrada (algo), se propone el reembolso; si no, compensarlo con ella o con las próximas.
    if v_modo <> 'datos' then
      v_liquidacion := case when coalesce((select sum(importe) from cobros where documento_id = o.id), 0) > 0.005
                            then 'reembolso' else 'compensacion' end;
    end if;
  elsif p_tipo = 'factura' then
    if o.tipo not in ('presupuesto', 'albaran') then
      raise exception 'Solo los presupuestos y albaranes se convierten en factura';
    end if;
    if o.estado = 'borrador' then
      raise exception 'Emite el documento antes de convertirlo en factura';
    end if;
    if o.estado::text in ('facturado', 'anulado', 'sustituido') then
      raise exception 'El documento % ya está %', o.numero_completo, o.estado;
    end if;
    if exists (select 1 from documentos where documento_origen_id = o.id and tipo = 'presupuesto' and estado = 'borrador') then
      raise exception 'Hay una versión nueva de este presupuesto en borrador: emítela o elimínala antes de facturar';
    end if;
    select id into v_nuevo from documentos
     where documento_origen_id = o.id and tipo = 'factura' and estado = 'borrador'
     order by id limit 1;
    if v_nuevo is not null then return v_nuevo; end if;
  else
    raise exception 'Conversión no válida (%)', p_tipo;
  end if;

  insert into documentos (
    tipo, serie_id, cliente_id, campana, descripcion, campana_id, regimen_iva, motivo_exencion,
    forma_pago_id, cuenta_cobro_id, descuento_global_pct, descuento_global_texto, descuento_global_importe,
    retencion_pct, desglosar_fab_inst, documento_origen_id, motivo_rectificacion, causa_rectificacion,
    modo_rectificacion, liquidacion_abono
  ) values (
    p_tipo, (select id from series where tipo = p_tipo and por_defecto), o.cliente_id, o.campana,
    o.descripcion, o.campana_id, o.regimen_iva, o.motivo_exencion,
    case when v_liquidacion is not null then null else o.forma_pago_id end,
    case when v_liquidacion is not null then null else o.cuenta_cobro_id end,
    o.descuento_global_pct,
    case when v_modo in ('diferencias', 'datos') and o.descuento_global_importe is not null
         then null else o.descuento_global_texto end,
    case when v_modo in ('diferencias', 'datos') then null else o.descuento_global_importe end,
    o.retencion_pct, o.desglosar_fab_inst, o.id,
    case when p_tipo = 'rectificativa'
         then coalesce(nullif(trim(p_motivo), ''), 'Rectifica la factura ' || o.numero_completo) end,
    v_causa,
    v_modo,
    v_liquidacion
  ) returning id into v_nuevo;

  insert into lineas_documento (
    documento_id, orden, producto_id, formato_id, articulo, descripcion, artista, alcance, unidad,
    piezas, ancho_cm, alto_cm, minimo_por_pieza, precio_fabricacion, precio_instalacion, precio_unitario,
    acabados, recargo_acabados, descuento_pct, iva_pct,
    coste_fabricacion, coste_instalacion, coste_unitario
  )
  select
    v_nuevo, orden, producto_id, formato_id, articulo, descripcion, artista, alcance, unidad,
    case when unidad in ('m2', 'ml') and ancho_cm is not null then piezas
         else coalesce(nullif(cantidad, 0), piezas) end * v_signo,
    ancho_cm, alto_cm, minimo_por_pieza,
    case when v_modo = 'datos' then 0 else precio_fabricacion end,
    case when v_modo = 'datos' then 0 else precio_instalacion end,
    case when v_modo = 'datos' then 0 else precio_unitario end,
    acabados,
    case when v_modo = 'datos' then 0 else recargo_acabados end,
    descuento_pct, iva_pct,
    case when v_modo in ('diferencias', 'datos') then 0 else coste_fabricacion end,
    case when v_modo in ('diferencias', 'datos') then 0 else coste_instalacion end,
    case when v_modo in ('diferencias', 'datos') then 0 else coste_unitario end
  from lineas_documento where documento_id = p_origen order by orden;

  return v_nuevo;
end $function$;

revoke all on function public.convertir_documento(integer, tipo_documento, text, text, text) from public, anon;
grant execute on function public.convertir_documento(integer, tipo_documento, text, text, text) to authenticated, service_role;
