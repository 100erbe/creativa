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
-- PENDIENTE antes de aplicar (confirmar con el cliente):
--   · IVA de AB-003: 720 € sobre 3.600 € (20 %); al 21 % serían 756 €.
--   · NIF de Montañez (cliente_documento vacío).
--   · Número y título del documento entregado a Montañez, si existe.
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

do $$
begin
  if (select count(*) from public.documentos d join public.series s on s.id = d.serie_id
       where s.codigo = 'FR') <> 3 then
    raise exception 'Se esperaban 3 documentos en la serie FR';
  end if;
end $$;

alter table public.documentos enable trigger trg_proteger_documento;

commit;
