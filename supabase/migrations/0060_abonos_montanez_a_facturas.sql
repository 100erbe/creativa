-- =====================================================================
-- CREATIVA — AB-001/002/003/26 (Montañez) pasan a ser facturas ordinarias
-- =====================================================================
-- Los tres «abonos» del 21/01/2026 a MONTAÑEZ SONIDO E ILUM. PRO S.L.
-- (4.840 €, 2.420 €, 4.320 €, ya cobrados) son en realidad facturas
-- ordinarias con IVA repercutido: el cliente los tituló «abono» por error.
--
-- No entran en la serie FAC: los PDF firmados prueban que FAC 005.26 es
-- KREA (29/01/2026), así que nunca ocuparon un número de esa serie.
-- Se crea una serie de facturas aparte (FR, «Facturas de reembolso»),
-- inactiva para que no se use en facturas nuevas, y los tres documentos
-- pasan a FR-001/26, FR-002/26 y FR-003/26 conservando fecha e importes,
-- de modo que el IVA sigue en el 1T 2026 como en el libro contable.
-- En el libro registro AEAT pasan de R1 a F1.
--
-- · Se completa el NIF del destinatario (B-92695113, Registro Mercantil
--   vía infonif/iberinform), que faltaba en los tres documentos.
-- · No se conoce el número ni el título del documento original: se usa
--   la numeración FR y el número anterior queda en notas_internas.
-- · IVA de AB-003: el Excel ponía 720 € sobre 3.600 € (20 %, tipo
--   inexistente). Se mantiene el importe cobrado (4.320 €) con el IVA al
--   21 % incluido: base 3.570,25 € + IVA 749,75 €. La diferencia de
--   +29,75 € de IVA frente al 303 del 1T la regulariza el gestor.
-- Copia de los valores anteriores: backup/abonos_montanez_antes_2026-12-18.csv
-- =====================================================================

begin;

insert into public.series (codigo, tipo, nombre, prefijo, digitos, sufijo_anual, por_defecto, activa)
values ('FR', 'factura', 'Facturas de reembolso (antiguos abonos mal titulados)', 'FR-', 3, true, false, false);

insert into public.contadores_serie (serie_id, anio, ultimo)
select id, 2026, 3 from public.series where codigo = 'FR';

-- Cambio puntual de datos fiscales de documentos emitidos: se desactiva
-- solo durante esta transacción el bloqueo de trg_proteger_documento.
alter table public.documentos disable trigger trg_proteger_documento;

update public.documentos d
   set tipo                 = 'factura',
       serie_id             = s.id,
       numero               = m.nuevo,
       numero_completo      = public.formatear_numero(s.id, 2026, m.nuevo),
       cliente_documento    = 'B-92695113',
       causa_rectificacion  = null,
       motivo_rectificacion = null,
       revisar              = false,
       notas_internas       = concat_ws(E'\n', d.notas_internas,
         'Antes ' || d.numero_completo || ' (abono R1). Reclasificada como factura ordinaria el 18/12/2026: '
         || 'el cliente confirma que era una factura titulada «abono» por error.'),
       actualizado_en       = now()
  from public.series s,
       (values (177, 'AB-001/26', 1), (348, 'AB-002/26', 2), (349, 'AB-003/26', 3)) as m(id, antes, nuevo)
 where s.codigo = 'FR'
   and d.id = m.id
   and d.numero_completo = m.antes      -- seguridad: solo si siguen siendo esos abonos
   and d.tipo = 'rectificativa';

-- FR-003/26: 4.320 € con IVA al 21 % incluido.
alter table public.lineas_documento disable trigger trg_proteger_lineas;

update public.lineas_documento
   set precio_unitario = 3570.25
 where id = 614 and documento_id = 349 and precio_unitario = 3600;

alter table public.lineas_documento enable trigger trg_proteger_lineas;

update public.documentos
   set notas_internas = notas_internas || E'\n'
         || 'IVA corregido: el Excel ponía 3.600 + 720 (20 %). Se deja el cobrado, 4.320 €, con IVA 21 % incluido.'
 where id = 349;

do $$
begin
  if (select (base_imponible, cuota_iva, total) from public.documentos where id = 349)
     is distinct from (3570.25::numeric, 749.75::numeric, 4320.00::numeric) then
    raise exception 'FR-003/26 no cuadra: se esperaba 3.570,25 + 749,75 = 4.320';
  end if;
  if (select count(*) from public.documentos d join public.series s on s.id = d.serie_id
       where s.codigo = 'FR') <> 3 then
    raise exception 'Se esperaban 3 documentos en la serie FR';
  end if;
end $$;

alter table public.documentos enable trigger trg_proteger_documento;

commit;
