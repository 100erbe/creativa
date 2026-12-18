-- =====================================================================
-- CREATIVA — Revisión de seguridad (18/12/2026). Solo permisos y una restricción:
-- no borra ni cambia datos (salvo dar caducidad a enlaces de campaña que no la tuvieran).
--
--   1. El rol `anon` (sin sesión) pierde todo permiso sobre tablas, vistas y secuencias
--      de `public`. Hasta ahora solo lo frenaba la RLS; las páginas públicas
--      (/c/[token], /r/[token]) usan funciones SECURITY DEFINER o la service_role key,
--      nunca tablas directamente.
--   2. Como `anon` ya no puede leer ninguna tabla, tampoco necesita es_admin() ni
--      es_usuario_activo() (0029 se las dejó para que sus consultas devolvieran 0 filas
--      en vez de «permission denied»; ahora fallan antes, al no tener permiso sobre la tabla).
--   3. tg_recalcular_vencimientos() es una función de trigger: nadie debe poder llamarla.
--      El trigger se sigue ejecutando igual (los triggers no comprueban EXECUTE).
--   4. Enlaces de campaña para el cliente: la caducidad pasa a ser obligatoria
--      (60 días por defecto, como ya hace la app al crearlos o renovarlos).
-- =====================================================================

-- 1. Tablas, vistas y secuencias: fuera `anon`, también para las que se creen en adelante.
revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges for role postgres in schema public revoke all on tables    from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;

-- 2. Funciones de las políticas RLS: solo con sesión.
revoke execute on function es_admin()          from anon;
revoke execute on function es_usuario_activo() from anon;

-- 3. Función de trigger: no se llama por la API.
revoke execute on function tg_recalcular_vencimientos() from public, anon, authenticated;

-- 4. Caducidad obligatoria de los enlaces de campaña.
update enlaces_cliente
   set expira_en = creado_en + interval '60 days'
 where expira_en is null;

alter table enlaces_cliente
  alter column expira_en set default (now() + interval '60 days'),
  alter column expira_en set not null;
