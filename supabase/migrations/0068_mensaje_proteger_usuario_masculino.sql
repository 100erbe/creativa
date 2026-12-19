-- =====================================================================
-- 0068 · Mensaje del trigger proteger_campos_usuario en masculino
-- Solo cambia el texto del error («Solo un administrador…»); la lógica
-- es idéntica a la de 0024. El trigger sigue apuntando a esta función.
-- =====================================================================

create or replace function proteger_campos_usuario()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  -- auth.uid() nulo = clave de servicio o SQL del panel: sin restricción.
  if auth.uid() is not null and not public.es_admin()
     and (new.rol, new.activo, new.email, new.id) is distinct from (old.rol, old.activo, old.email, old.id) then
    raise exception 'Solo un administrador puede cambiar el rol, el estado o el email de una cuenta.';
  end if;
  return new;
end;
$$;
