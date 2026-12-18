-- =====================================================================
-- CREATIVA — Formas de pago alineadas con la ficha del cliente
-- =====================================================================
-- · Las formas de pago pueden vencer «el día N del mes siguiente», como el
--   vencimiento de la ficha del cliente (formas_pago.vencimiento_dia_mes).
--   Si está puesto, manda sobre dias_vencimiento.
-- · Catálogo con los mismos plazos que ofrece la ficha del cliente
--   (contado, 15, 30, 60, 90 días y día 30 del mes siguiente) y las formas
--   habituales: recibo domiciliado, pagaré, confirming, efectivo, tarjeta, Bizum.
-- · La forma por defecto pasa de 14 a 15 días, como el plazo de la ficha.
--   No se cambian los días de las formas ya usadas en facturas.
-- =====================================================================

alter table public.formas_pago
  add column if not exists vencimiento_dia_mes smallint
    check (vencimiento_dia_mes between 1 and 31);

comment on column public.formas_pago.vencimiento_dia_mes is
  'Vence «día N del mes siguiente» (1–31; si el mes no lo tiene, último día). Si está puesto, manda sobre dias_vencimiento.';

-- Vencimiento automático: cliente > forma de pago (día del mes o días) > texto > ajuste general.
create or replace function public.vencimiento_automatico(
  p_fecha date, p_cliente integer, p_forma_pago integer, p_texto text,
  out venc date, out origen text)
returns record
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare v_dias int; v_dia_mes int;
begin
  select dias_vencimiento, vencimiento_dia_mes into v_dias, v_dia_mes from clientes where id = p_cliente;
  if v_dia_mes is not null then venc := dia_del_mes_siguiente(p_fecha, v_dia_mes); origen := 'cliente'; return; end if;
  if v_dias is not null then venc := p_fecha + v_dias; origen := 'cliente'; return; end if;

  select dias_vencimiento, vencimiento_dia_mes into v_dias, v_dia_mes from formas_pago where id = p_forma_pago;
  if v_dia_mes is not null then venc := dia_del_mes_siguiente(p_fecha, v_dia_mes); origen := 'forma_pago'; return; end if;
  if v_dias is not null then venc := p_fecha + v_dias; origen := 'forma_pago'; return; end if;

  if p_texto ilike '%recepci%' then
    venc := p_fecha + coalesce((select dias_vencimiento from formas_pago where id = 1), 15);
    origen := 'texto'; return;
  end if;
  if p_texto ~* '90 d[ií]as' then venc := p_fecha + 90; origen := 'texto'; return; end if;

  select vencimiento_defecto_dias, vencimiento_defecto_dia_mes into v_dias, v_dia_mes from empresa where id = 1;
  venc := case when v_dia_mes is not null then dia_del_mes_siguiente(p_fecha, v_dia_mes)
               else p_fecha + coalesce(v_dias, 30) end;
  origen := 'general';
end $$;

-- Al cambiar los días o el día del mes de una forma de pago se recalculan los vencimientos automáticos.
drop trigger if exists recalcular_vencimientos_forma_pago on public.formas_pago;
create trigger recalcular_vencimientos_forma_pago
  after update of dias_vencimiento, vencimiento_dia_mes on public.formas_pago
  for each row
  when (old.dias_vencimiento is distinct from new.dias_vencimiento
        or old.vencimiento_dia_mes is distinct from new.vencimiento_dia_mes)
  execute function tg_recalcular_vencimientos();

-- La forma por defecto creada en 0057 (sin uso todavía) pasa a 15 días.
update public.formas_pago
   set nombre = 'Transferencia a 15 días', dias_vencimiento = 15,
       texto_factura = 'Transferencia bancaria a 15 días fecha factura'
 where nombre = 'Transferencia a 14 días'
   and not exists (select 1 from public.formas_pago where nombre = 'Transferencia a 15 días');

insert into public.formas_pago (nombre, dias_vencimiento, vencimiento_dia_mes, texto_factura) values
  ('Transferencia al contado',               0, null, 'Transferencia bancaria al contado'),
  ('Transferencia a 60 días',               60, null, 'Transferencia bancaria a 60 días fecha factura'),
  ('Transferencia a 90 días',               90, null, 'Transferencia bancaria a 90 días fecha factura'),
  ('Transferencia día 30 del mes siguiente', 30,   30, 'Transferencia bancaria {plazo}'),
  ('Recibo domiciliado SEPA a 30 días',     30, null, 'Recibo domiciliado (SEPA) a 30 días fecha factura'),
  ('Pagaré a 60 días',                      60, null, 'Pagaré a 60 días fecha factura'),
  ('Confirming a 90 días',                  90, null, 'Confirming a 90 días fecha factura'),
  ('Efectivo',                               0, null, 'Pago en efectivo'),
  ('Tarjeta',                                0, null, 'Pago con tarjeta'),
  ('Bizum',                                  0, null, 'Pago por Bizum')
on conflict (nombre) do nothing;
