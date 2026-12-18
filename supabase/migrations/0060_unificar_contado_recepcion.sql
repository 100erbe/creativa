-- =====================================================================
-- CREATIVA — Formas de pago duplicadas
-- =====================================================================
-- «Transferencia al contado» (0 días) hace lo mismo que «Transferencia a la
-- recepción», que desde 0059 también vence el día de emisión. Se queda la de
-- la recepción (la usan las facturas emitidas) y se borra la de contado, que
-- no usa ningún documento ni cliente.
-- =====================================================================

delete from public.formas_pago f
 where f.nombre = 'Transferencia al contado'
   and not exists (select 1 from public.documentos d where d.forma_pago_id = f.id)
   and not exists (select 1 from public.clientes c where c.forma_pago_id = f.id);
