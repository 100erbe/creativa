-- =====================================================================
-- CREATIVA — Desglose de fabricación e instalación en documentos y margen
--   1. documentos.desglosar_fab_inst: muestra líneas fabricacion_instalacion
--      como dos filas (Fabricación + Instalación) en pantalla, PDF y margen.
--   2. lineas_documento.coste_fabricacion / coste_instalacion: costes internos
--      separados (nunca visibles para el cliente).
--   3. calcular_linea, proteger_lineas y trg_lineas_recalcular permiten
--      corregir cualquiera de los tres costes internos sin tocar importes.
--   4. anadir_linea rellena precio_fabricacion/precio_instalacion y
--      coste_fabricacion/coste_instalacion desde la tarifa/catálogo.
--   5. duplicar_documento y convertir_documento copian desglosar_fab_inst
--      y los costes desglosados.
-- =====================================================================

alter table public.documentos
  add column if not exists desglosar_fab_inst boolean not null default false;

comment on column public.documentos.desglosar_fab_inst is
  'Si es true, las líneas con alcance fabricacion_instalacion se muestran desglosadas en Fabricación e Instalación (pantalla, PDF y margen).';

alter table public.lineas_documento
  add column if not exists coste_fabricacion numeric(10,4) check (coste_fabricacion >= 0),
  add column if not exists coste_instalacion numeric(10,4) check (coste_instalacion >= 0);

comment on column public.lineas_documento.coste_fabricacion is
  'Coste interno unitario de fabricación (€ por unidad_venta). Nunca visible para el cliente.';
comment on column public.lineas_documento.coste_instalacion is
  'Coste interno unitario de instalación (€ por unidad_venta). Nunca visible para el cliente.';

-- 1. Permitir editar costes internos en facturas emitidas sin recalcular importes
create or replace function public.calcular_linea()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
BEGIN
  IF TG_OP = 'UPDATE'
     AND (to_jsonb(NEW) - 'coste_unitario' - 'coste_fabricacion' - 'coste_instalacion')
       = (to_jsonb(OLD) - 'coste_unitario' - 'coste_fabricacion' - 'coste_instalacion') THEN
    RETURN NEW;
  END IF;
  IF NEW.unidad IN ('m2','ml') AND NEW.ancho_cm IS NOT NULL THEN
    NEW.cantidad := cantidad_facturable(NEW.unidad, NEW.piezas, NEW.ancho_cm, NEW.alto_cm, NEW.minimo_por_pieza);
  ELSE
    NEW.cantidad := NEW.piezas;
  END IF;
  NEW.importe := round(NEW.cantidad * (NEW.precio_unitario + NEW.recargo_acabados)
                       * (1 - NEW.descuento_pct / 100), 2);
  RETURN NEW;
END $function$;

create or replace function public.proteger_lineas()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
DECLARE v_estado estado_documento; v_tipo tipo_documento;
BEGIN
  IF TG_OP = 'UPDATE'
     AND (to_jsonb(NEW) - 'coste_unitario' - 'coste_fabricacion' - 'coste_instalacion')
       = (to_jsonb(OLD) - 'coste_unitario' - 'coste_fabricacion' - 'coste_instalacion') THEN
    RETURN NEW;
  END IF;
  SELECT estado, tipo INTO v_estado, v_tipo FROM documentos
   WHERE id = COALESCE(NEW.documento_id, OLD.documento_id);
  IF v_tipo IN ('factura','rectificativa') AND v_estado <> 'borrador' THEN
    RAISE EXCEPTION 'La factura ya está emitida: no se pueden modificar sus líneas. Emite una factura rectificativa.';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $function$;

create or replace function public.trg_lineas_recalcular()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
BEGIN
  IF TG_OP = 'UPDATE'
     AND (to_jsonb(NEW) - 'coste_unitario' - 'coste_fabricacion' - 'coste_instalacion')
       = (to_jsonb(OLD) - 'coste_unitario' - 'coste_fabricacion' - 'coste_instalacion') THEN
    RETURN NULL;
  END IF;
  PERFORM recalcular_documento(COALESCE(NEW.documento_id, OLD.documento_id));
  IF TG_OP = 'UPDATE' AND NEW.documento_id <> OLD.documento_id THEN
    PERFORM recalcular_documento(OLD.documento_id);
  END IF;
  RETURN NULL;
END $function$;

-- 2. anadir_linea guarda también el desglose de precio y coste (fabricación / instalación)
create or replace function public.anadir_linea(
  p_documento integer,
  p_producto integer,
  p_formato integer,
  p_alcance alcance_servicio,
  p_piezas numeric default 1,
  p_ancho_cm numeric default null,
  p_alto_cm numeric default null,
  p_precio numeric default null,
  p_descuento numeric default 0,
  p_descripcion text default null,
  p_artista text default null
)
 returns integer
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
DECLARE
    v_cliente INT; v_unidad unidad_venta; v_min NUMERIC; v_iva NUMERIC; v_nombre TEXT;
    v_formato TEXT; v_cant NUMERIC; v_precio NUMERIC; v_orden INT; v_id INT;
    v_precio_fab NUMERIC; v_precio_inst NUMERIC;
    v_coste_fab NUMERIC; v_coste_inst NUMERIC; v_coste NUMERIC;
BEGIN
    SELECT cliente_id INTO v_cliente FROM documentos WHERE id = p_documento;
    IF v_cliente IS NULL THEN RAISE EXCEPTION 'Documento % no existe', p_documento; END IF;

    SELECT unidad_venta, pedido_minimo, iva_pct, COALESCE(descripcion_factura, nombre)
      INTO v_unidad, v_min, v_iva, v_nombre
      FROM productos WHERE id = p_producto;
    IF v_unidad IS NULL THEN RAISE EXCEPTION 'Producto % no existe', p_producto; END IF;

    SELECT nombre INTO v_formato FROM formatos WHERE id = p_formato AND producto_id = p_producto;

    IF v_unidad IN ('m2','ml') AND p_ancho_cm IS NOT NULL THEN
        v_cant := cantidad_facturable(v_unidad, p_piezas, p_ancho_cm, p_alto_cm, v_min);
    ELSE
        v_cant := p_piezas;
    END IF;

    IF p_alcance = 'fabricacion' THEN
        v_precio_fab := COALESCE(p_precio, precio_unitario(p_producto, p_formato, v_cliente, v_cant, 'fabricacion'));
        v_precio_inst := NULL;
        v_precio := v_precio_fab;
        v_coste_fab := coste_unitario_catalogo(p_producto, p_formato, 'fabricacion');
        v_coste_inst := NULL;
        v_coste := v_coste_fab;
    ELSIF p_alcance = 'instalacion' THEN
        v_precio_fab := NULL;
        v_precio_inst := COALESCE(p_precio, precio_unitario(p_producto, p_formato, v_cliente, v_cant, 'instalacion'));
        v_precio := v_precio_inst;
        v_coste_fab := NULL;
        v_coste_inst := coste_unitario_catalogo(p_producto, p_formato, 'instalacion');
        v_coste := v_coste_inst;
    ELSE
        v_precio_fab := precio_unitario(p_producto, p_formato, v_cliente, v_cant, 'fabricacion');
        v_precio_inst := precio_unitario(p_producto, p_formato, v_cliente, v_cant, 'instalacion');
        IF p_precio IS NULL THEN
            v_precio := precio_unitario(p_producto, p_formato, v_cliente, v_cant, p_alcance);
        ELSE
            v_precio := p_precio;
            -- Si el precio manual difiere de la suma de tarifa, repartir proporcionalmente (si suma > 0)
            IF (COALESCE(v_precio_fab, 0) + COALESCE(v_precio_inst, 0)) > 0
               AND abs(v_precio - (COALESCE(v_precio_fab, 0) + COALESCE(v_precio_inst, 0))) > 0.0001 THEN
                v_precio_fab := round(v_precio * COALESCE(v_precio_fab, 0) / (COALESCE(v_precio_fab, 0) + COALESCE(v_precio_inst, 0)), 4);
                v_precio_inst := round(v_precio - v_precio_fab, 4);
            END IF;
        END IF;
        v_coste_fab := coste_unitario_catalogo(p_producto, p_formato, 'fabricacion');
        v_coste_inst := coste_unitario_catalogo(p_producto, p_formato, 'instalacion');
        v_coste := coste_unitario_catalogo(p_producto, p_formato, p_alcance);
    END IF;

    SELECT COALESCE(max(orden), 0) + 1 INTO v_orden FROM lineas_documento WHERE documento_id = p_documento;

    INSERT INTO lineas_documento (
        documento_id, orden, producto_id, formato_id, articulo, descripcion, artista, alcance, unidad,
        piezas, ancho_cm, alto_cm, minimo_por_pieza,
        precio_fabricacion, precio_instalacion, precio_unitario,
        descuento_pct, iva_pct,
        coste_fabricacion, coste_instalacion, coste_unitario
    ) VALUES (
        p_documento, v_orden, p_producto, p_formato, v_formato,
        COALESCE(NULLIF(trim(p_descripcion), ''), v_nombre || COALESCE(' · ' || v_formato, '')),
        NULLIF(trim(p_artista), ''),
        p_alcance, v_unidad, p_piezas, p_ancho_cm, p_alto_cm,
        CASE WHEN v_unidad = 'm2' THEN v_min END,
        v_precio_fab, v_precio_inst, v_precio,
        COALESCE(p_descuento, 0), v_iva,
        v_coste_fab, v_coste_inst, v_coste
    ) RETURNING id INTO v_id;

    RETURN v_id;
END $function$;

-- 3. duplicar_documento y convertir_documento copian desglosar_fab_inst y costes desglosados
create or replace function public.duplicar_documento(p_origen integer, p_fecha date default current_date)
 returns integer
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
    o documentos%rowtype;
    v_nuevo int;
begin
    select * into o from documentos where id = p_origen;
    if o.id is null then
        raise exception 'Documento % no existe', p_origen;
    end if;

    insert into documentos (
        tipo, serie_id, estado, fecha, cliente_id, campana, campana_id, descripcion,
        regimen_iva, motivo_exencion, forma_pago_id, plazo_dias, texto_forma_pago, cuenta_cobro_id, iban_cobro,
        descuento_global_pct, descuento_global_texto, descuento_global_importe, retencion_pct,
        desglosar_fab_inst, notas_internas, notas_cliente, creado_por
    ) values (
        o.tipo, o.serie_id, 'borrador', p_fecha, o.cliente_id, o.campana, o.campana_id, o.descripcion,
        o.regimen_iva, o.motivo_exencion, o.forma_pago_id, o.plazo_dias,
        case when o.forma_pago_id is null then o.texto_forma_pago end,
        o.cuenta_cobro_id,
        case when o.cuenta_cobro_id is null then o.iban_cobro end,
        o.descuento_global_pct, o.descuento_global_texto, o.descuento_global_importe, o.retencion_pct,
        o.desglosar_fab_inst, o.notas_internas, o.notas_cliente, o.creado_por
    ) returning id into v_nuevo;

    insert into lineas_documento (
        documento_id, orden, producto_id, formato_id, articulo, descripcion, artista, alcance,
        unidad, piezas, ancho_cm, alto_cm, minimo_por_pieza,
        precio_fabricacion, precio_instalacion, precio_unitario,
        acabados, recargo_acabados, descuento_pct, iva_pct,
        coste_fabricacion, coste_instalacion, coste_unitario
    )
    select
        v_nuevo, orden, producto_id, formato_id, articulo, descripcion, artista, alcance,
        unidad, piezas, ancho_cm, alto_cm, minimo_por_pieza,
        precio_fabricacion, precio_instalacion, precio_unitario,
        acabados, recargo_acabados, descuento_pct, iva_pct,
        coste_fabricacion, coste_instalacion, coste_unitario
    from lineas_documento where documento_id = p_origen order by orden;

    return v_nuevo;
end $function$;

create or replace function public.convertir_documento(
  p_origen integer,
  p_tipo tipo_documento,
  p_motivo text default null,
  p_causa text default null
)
 returns integer
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare o documentos%rowtype; v_nuevo int; v_signo int := 1; v_rectificado numeric; v_rectificativas text;
        v_causa text;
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
    v_signo := -1;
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
    retencion_pct, desglosar_fab_inst, documento_origen_id, motivo_rectificacion, causa_rectificacion
  ) values (
    p_tipo, (select id from series where tipo = p_tipo and por_defecto), o.cliente_id, o.campana,
    o.descripcion, o.campana_id, o.regimen_iva, o.motivo_exencion, o.forma_pago_id, o.cuenta_cobro_id,
    o.descuento_global_pct, o.descuento_global_texto, o.descuento_global_importe,
    o.retencion_pct, o.desglosar_fab_inst, o.id,
    case when p_tipo = 'rectificativa'
         then coalesce(nullif(trim(p_motivo), ''), 'Rectifica la factura ' || o.numero_completo) end,
    v_causa
  ) returning id into v_nuevo;

  insert into lineas_documento (
    documento_id, orden, producto_id, formato_id, articulo, descripcion, artista, alcance, unidad,
    piezas, ancho_cm, alto_cm, minimo_por_pieza, precio_fabricacion, precio_instalacion, precio_unitario,
    acabados, recargo_acabados, descuento_pct, iva_pct,
    coste_fabricacion, coste_instalacion, coste_unitario
  )
  select
    v_nuevo, orden, producto_id, formato_id, articulo, descripcion, artista, alcance, unidad,
    piezas * v_signo, ancho_cm, alto_cm, minimo_por_pieza, precio_fabricacion, precio_instalacion, precio_unitario,
    acabados, recargo_acabados, descuento_pct, iva_pct,
    coste_fabricacion, coste_instalacion, coste_unitario
  from lineas_documento where documento_id = p_origen order by orden;

  return v_nuevo;
end $function$;
