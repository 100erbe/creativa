-- =====================================================================
-- CREATIVA — «A la recepción» vence el mismo día de la factura (18/12/2026)
-- =====================================================================
-- · «Transferencia a la recepción» pasa de 15 a 0 días.
-- · Facturas emitidas de enero a noviembre de 2026 «a la recepción»:
--   el vencimiento pasa a ser la fecha de emisión. Se excluyen las de pago
--   fraccionado (anticipo + resto aplazado), que tienen su propia fecha.
-- · Las de diciembre conservan su vencimiento (se fija como fecha propia la
--   que dependía de la forma de pago, para que el recálculo no la mueva).
-- Copia de los valores anteriores: backup/vencimientos_recepcion_antes_2026-12-18.csv
-- =====================================================================

-- Diciembre: se congela el vencimiento automático que dependía de la forma de pago.
update public.documentos
   set vencimiento_origen = 'fecha'
 where tipo = 'factura' and estado <> 'borrador'
   and fecha >= '2026-12-01'
   and forma_pago_id = (select id from public.formas_pago where nombre = 'Transferencia a la recepción')
   and vencimiento_origen = 'forma_pago';

-- Enero–noviembre: vence el día de emisión.
update public.documentos
   set fecha_vencimiento = fecha,
       vencimiento_origen = case when vencimiento_origen = 'texto' then 'texto' else 'fecha' end
 where tipo = 'factura' and estado <> 'borrador'
   and fecha between '2026-01-01' and '2026-11-30'
   and (forma_pago_id = (select id from public.formas_pago where nombre = 'Transferencia a la recepción')
        or texto_forma_pago ilike '%recepci%')
   and coalesce(vencimiento_origen, '') <> 'plazo'
   and texto_forma_pago !~* '(resto|50 ?%|prepago)';

-- La forma de pago vence al contado (dispara el recálculo de los vencimientos automáticos).
update public.formas_pago
   set dias_vencimiento = 0
 where nombre = 'Transferencia a la recepción';
