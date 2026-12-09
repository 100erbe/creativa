-- =====================================================================
-- CREATIVA — Cuenta bancaria por defecto en documentos y emisión
-- =====================================================================
-- · Al emitir un documento sin cuenta elegida ni IBAN propio, se usa:
--     cuenta activa del cliente > cuenta activa por defecto > primera activa.
-- · Se rellenan los documentos existentes (borradores y facturas/presupuestos
--   emitidos sin IBAN) con el mismo criterio, respetando los IBAN ya guardados.
-- =====================================================================

create or replace function public.emitir_documento(p_doc integer, p_fecha date default null)
returns text
language plpgsql
set search_path = public, pg_temp
as $$
declare d documentos%rowtype; c clientes%rowtype; v_anio int; v_num int; v_ult date; v_venc date; v_texto text;
        v_otra text; o documentos%rowtype; v_rectificado numeric; v_rectificativas text;
        v_origen text; v_auto record; v_cuenta_id int;
begin
  select * into d from documentos where id = p_doc for update;
  if d.id is null then raise exception 'No se ha encontrado el documento (%)', p_doc; end if;
  if d.estado <> 'borrador' then raise exception 'El documento ya está emitido (%)', d.numero_completo; end if;
  if not exists (select 1 from lineas_documento where documento_id = p_doc) then
    raise exception 'El documento no tiene líneas';
  end if;

  if d.tipo = 'factura' and d.forma_pago_id is null then
    raise exception 'Elige una forma de pago antes de emitir la factura';
  end if;

  if d.documento_origen_id is not null then
    select * into o from documentos where id = d.documento_origen_id for update;
  end if;

  -- Una factura que viene de un presupuesto/albarán: el origen no puede tener ya otra factura emitida.
  if d.tipo = 'factura' and o.id is not null then
    select numero_completo into v_otra from documentos
     where documento_origen_id = o.id and tipo = 'factura'
       and estado <> 'borrador' and id <> p_doc
     limit 1;
    if v_otra is not null then
      raise exception 'Este documento ya se facturó en la factura %', v_otra;
    end if;
  end if;

  -- Versión nueva de un presupuesto: la anterior tiene que seguir viva.
  if d.tipo = 'presupuesto' and o.tipo = 'presupuesto' and o.estado::text in ('facturado', 'anulado', 'sustituido') then
    raise exception 'El presupuesto % ya está %: esta versión no se puede emitir', o.numero_completo, o.estado;
  end if;

  -- Rectificativa de una factura: lo ya rectificado más esta no puede superar el total de la factura.
  if d.tipo = 'rectificativa' and o.tipo = 'factura' then
    select coalesce(sum(total), 0), string_agg(numero_completo, ', ' order by id)
      into v_rectificado, v_rectificativas
      from documentos
     where documento_origen_id = o.id and tipo = 'rectificativa'
       and estado <> 'borrador' and id <> p_doc;
    if o.total + v_rectificado + d.total < -0.005 then
      if o.total + v_rectificado <= 0.005 then
        raise exception 'La factura % ya está rectificada por completo (%): esta rectificativa no se puede emitir',
          o.numero_completo, v_rectificativas;
      end if;
      raise exception 'Esta rectificativa (% €) supera lo que queda por rectificar de la factura % (total % €%). Máximo rectificable: -% €',
        to_char(d.total, 'FM999999990.00'), o.numero_completo, to_char(o.total, 'FM999999990.00'),
        case when v_rectificativas is not null
             then ', ya rectificado ' || to_char(-v_rectificado, 'FM999999990.00') || ' € en ' || v_rectificativas
             else '' end,
        to_char(o.total + v_rectificado, 'FM999999990.00');
    end if;
  end if;

  d.fecha := coalesce(p_fecha, d.fecha);
  v_anio := extract(year from d.fecha);
  -- Las facturas de una serie deben ir en orden de fecha
  if d.tipo in ('factura','rectificativa') then
    select max(fecha) into v_ult from documentos
     where serie_id = d.serie_id and anio = v_anio and estado <> 'borrador';
    if v_ult is not null and d.fecha < v_ult then
      raise exception 'La fecha % es anterior a la última factura de la serie (%)', d.fecha, v_ult;
    end if;
  end if;
  insert into contadores_serie (serie_id, anio, ultimo) values (d.serie_id, v_anio, 1)
  on conflict (serie_id, anio) do update set ultimo = contadores_serie.ultimo + 1
  returning ultimo into v_num;

  select * into c from clientes where id = d.cliente_id;

  -- Vencimiento: plazo del borrador > fecha manual > ficha del cliente > forma de pago > ajuste general.
  if d.plazo_dias is not null then
    v_venc := d.fecha + d.plazo_dias; v_origen := 'plazo';
  elsif d.fecha_vencimiento is not null then
    v_venc := d.fecha_vencimiento; v_origen := 'fecha';
  else
    select * into v_auto from vencimiento_automatico(d.fecha, d.cliente_id, d.forma_pago_id, null);
    v_venc := v_auto.venc; v_origen := v_auto.origen;
    -- La forma de pago imprime la fecha («antes del dd/mm/aaaa»): queda fija, como la factura.
    if exists (select 1 from formas_pago where id = d.forma_pago_id and texto_factura like '%{plazo}%') then
      v_origen := 'fecha';
    end if;
  end if;

  v_texto := coalesce(
    d.texto_forma_pago,
    (select replace(
              texto_factura,
              '{plazo}',
              case when d.plazo_dias is not null then 'a ' || d.plazo_dias || ' días fecha factura'
                   else 'antes del ' || to_char(v_venc, 'DD/MM/YYYY') end)
       from formas_pago where id = d.forma_pago_id));

  -- Cuenta de cobro: la del documento > la activa del cliente > por defecto activa > primera activa.
  if d.cuenta_cobro_id is not null then
    v_cuenta_id := d.cuenta_cobro_id;
  elsif d.iban_cobro is null then
    v_cuenta_id := coalesce(
      (select cb.id from cuentas_bancarias cb where cb.id = c.cuenta_cobro_id and cb.activa),
      (select cb.id from cuentas_bancarias cb where cb.activa and cb.por_defecto order by cb.id limit 1),
      (select cb.id from cuentas_bancarias cb where cb.activa order by cb.id limit 1)
    );
  end if;

  update documentos set
    fecha = d.fecha, anio = v_anio, numero = v_num,
    numero_completo = formatear_numero(d.serie_id, v_anio, v_num),
    estado = 'emitido',
    cliente_razon_social = c.razon_social, cliente_documento = c.numero_documento,
    cliente_direccion = c.direccion, cliente_cp = c.codigo_postal, cliente_municipio = c.municipio,
    cliente_provincia = c.provincia, cliente_pais = c.pais,
    fecha_vencimiento = v_venc,
    vencimiento_origen = case when d.tipo in ('factura', 'rectificativa') then v_origen end,
    valido_hasta = case when d.tipo = 'presupuesto'
        then coalesce(d.valido_hasta, d.fecha + (select validez_presupuesto_dias from empresa where id = 1)) end,
    texto_forma_pago = v_texto,
    cuenta_cobro_id = coalesce(d.cuenta_cobro_id, v_cuenta_id),
    iban_cobro = coalesce(d.iban_cobro, (select iban from cuentas_bancarias where id = coalesce(d.cuenta_cobro_id, v_cuenta_id)))
  where id = p_doc;

  -- Ahora sí: el origen queda facturado (factura) o sustituido (versión nueva del presupuesto).
  if d.tipo = 'factura' and o.tipo in ('presupuesto', 'albaran') then
    update documentos set estado = 'facturado' where id = o.id;
  elsif d.tipo = 'presupuesto' and o.tipo = 'presupuesto' then
    update documentos set estado = 'sustituido' where id = o.id;
  end if;

  return formatear_numero(d.serie_id, v_anio, v_num);
end $$;

-- ---------------------------------------------------------------------
-- Relleno de documentos existentes sin cuenta/IBAN (proteger_documento lo permite)
-- ---------------------------------------------------------------------

-- 1. Facturas y presupuestos emitidos sin IBAN: asigna cuenta por defecto si falta y congela el IBAN.
with resuelta as (
  select
    d.id,
    coalesce(
      d.cuenta_cobro_id,
      (select cb.id from cuentas_bancarias cb where cb.id = c.cuenta_cobro_id and cb.activa),
      (select cb.id from cuentas_bancarias cb where cb.activa and cb.por_defecto order by cb.id limit 1),
      (select cb.id from cuentas_bancarias cb where cb.activa order by cb.id limit 1)
    ) as cuenta_id
  from documentos d
  join clientes c on c.id = d.cliente_id
  where d.estado <> 'borrador'
    and d.tipo in ('factura', 'presupuesto')
    and d.iban_cobro is null
)
update documentos d
set
  cuenta_cobro_id = coalesce(d.cuenta_cobro_id, r.cuenta_id),
  iban_cobro = cb.iban
from resuelta r
join cuentas_bancarias cb on cb.id = r.cuenta_id
where d.id = r.id
  and r.cuenta_id is not null;

-- 2. Borradores sin cuenta ni IBAN propio: precarga la cuenta por defecto (el IBAN se congela al emitir).
with resuelta as (
  select
    d.id,
    coalesce(
      (select cb.id from cuentas_bancarias cb where cb.id = c.cuenta_cobro_id and cb.activa),
      (select cb.id from cuentas_bancarias cb where cb.activa and cb.por_defecto order by cb.id limit 1),
      (select cb.id from cuentas_bancarias cb where cb.activa order by cb.id limit 1)
    ) as cuenta_id
  from documentos d
  join clientes c on c.id = d.cliente_id
  where d.estado = 'borrador'
    and d.cuenta_cobro_id is null
    and d.iban_cobro is null
)
update documentos d
set cuenta_cobro_id = r.cuenta_id
from resuelta r
where d.id = r.id
  and r.cuenta_id is not null;
