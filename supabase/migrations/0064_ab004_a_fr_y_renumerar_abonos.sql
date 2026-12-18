-- =====================================================================
-- CREATIVA — AB-004/26 pasa a FR-004/26 y se renumeran los abonos (18/12/2026)
-- =====================================================================
-- · AB-004/26 (EX-CENTRIS PRODUCTIONS S.L.) era un abono recibido mal
--   anotado: la rectificativa ABVR26 nº 36 de 15/06/2026, que rectifica la
--   factura 2026/RECUP/120 (devolución de 9.893 vasos + transporte).
--   Misma regla que Montañez (0060): factura ordinaria en la serie FR,
--   FR-004/26, con fecha 15/06/2026 (el Excel ponía 2025 por error),
--   base 2.129,14 € + IVA 21 % 447,12 € = 2.576,26 €, NIF B-65737165.
-- · Los abonos reales se renumeran desde 1:
--   AB-005→AB-001, AB-006→AB-002, AB-007→AB-003, AB-008→AB-004 (/26).
-- Copia de los valores anteriores: backup/abonos_rinumerazione_antes_2026-12-18.csv
-- =====================================================================

alter table public.documentos disable trigger trg_proteger_documento;
alter table public.lineas_documento disable trigger trg_proteger_lineas;

-- AB-004 → FR-004/26
update public.documentos d
   set tipo                 = 'factura',
       serie_id             = s.id,
       anio                 = 2026,
       numero               = 4,
       numero_completo      = public.formatear_numero(s.id, 2026, 4),
       fecha                = '2026-06-15',
       cliente_documento    = 'B-65737165',
       causa_rectificacion  = null,
       motivo_rectificacion = null,
       revisar              = false,
       notas_internas       = concat_ws(E'\n', d.notas_internas,
         'Antes AB-004/26 (abono R1, fecha 15/06/2025, 0 €). Reclasificada el 18/12/2026 con la regla de Montañez: '
         || 'abono recibido mal anotado, rectificativa ABVR26 nº 36 de 15/06/2026 sobre 2026/RECUP/120.'),
       actualizado_en       = now()
  from public.series s
 where s.codigo = 'FR' and d.id = 350
   and d.numero_completo = 'AB-004/26' and d.tipo = 'rectificativa';

update public.lineas_documento
   set precio_unitario = 2129.14,
       descripcion     = 'Devolución vasos CUP50/2 (9.893 uds) y transporte · Cantos de Nur'
 where id = 615 and documento_id = 350;

update public.contadores_serie set ultimo = 4
 where serie_id = (select id from public.series where codigo = 'FR') and anio = 2026;

-- Renumeración de abonos (en orden, cada hueco ya está libre)
update public.documentos d
   set numero          = m.nuevo,
       numero_completo = public.formatear_numero(d.serie_id, 2026, m.nuevo),
       notas_internas  = concat_ws(E'\n', d.notas_internas,
         'Antes ' || d.numero_completo || '. Renumerado el 18/12/2026: la serie de abonos reales empieza en el antiguo AB-005.'),
       actualizado_en  = now()
  from (values (351, 'AB-005/26', 1), (352, 'AB-006/26', 2), (353, 'AB-007/26', 3), (409, 'AB-008/26', 4)) as m(id, antes, nuevo)
 where d.id = m.id and d.numero_completo = m.antes and d.tipo = 'rectificativa';

update public.contadores_serie set ultimo = 4
 where serie_id = (select id from public.series where codigo = 'AB') and anio = 2026;

do $$
begin
  if (select (numero_completo, fecha, base_imponible, cuota_iva, total) from public.documentos where id = 350)
     is distinct from ('FR-004/26'::text, '2026-06-15'::date, 2129.14::numeric, 447.12::numeric, 2576.26::numeric) then
    raise exception 'FR-004/26 no cuadra';
  end if;
  if (select string_agg(numero_completo, ',' order by numero) from public.documentos
       where serie_id = (select id from public.series where codigo = 'AB'))
     is distinct from 'AB-001/26,AB-002/26,AB-003/26,AB-004/26' then
    raise exception 'La serie AB no ha quedado 001–004';
  end if;
end $$;

alter table public.lineas_documento enable trigger trg_proteger_lineas;
alter table public.documentos enable trigger trg_proteger_documento;
