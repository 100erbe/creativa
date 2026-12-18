-- =====================================================================
-- CREATIVA — Forma de pago por defecto
-- =====================================================================
-- · Un documento nuevo hereda la forma de pago de la ficha del cliente; si el
--   cliente no tiene, se usa la forma de pago marcada «por defecto».
-- · La forma por defecto inicial es «Transferencia a 14 días» (vence a dos
--   semanas). Es una forma nueva: no se tocan los días de las existentes, para
--   no recalcular el vencimiento de las facturas ya emitidas.
-- · Solo puede haber una forma de pago por defecto.
-- =====================================================================

alter table public.formas_pago
  add column if not exists por_defecto boolean not null default false;

create unique index if not exists formas_pago_una_por_defecto
  on public.formas_pago (por_defecto) where por_defecto;

insert into public.formas_pago (nombre, dias_vencimiento, texto_factura, por_defecto)
select 'Transferencia a 14 días', 14, 'Transferencia bancaria a 14 días fecha factura', true
where not exists (select 1 from public.formas_pago where por_defecto)
on conflict (nombre) do update set por_defecto = true, dias_vencimiento = 14;
