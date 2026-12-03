-- =============================================================================
-- Alpha Partners Perú S.A.C. — 03_storage.sql · Bucket privado para fotos de obra
-- Ejecutar en el SQL Editor DESPUÉS de 01_schema.sql.
-- Ruta de cada foto: <uid del residente>/<timestamp>-<archivo>  (la arma el frontend)
-- NOTA: no se probó en el Postgres local (Storage es propio de Supabase). Verificar en el proyecto.
-- =============================================================================

insert into storage.buckets (id, name, public)
values ('fotos-obra', 'fotos-obra', false)
on conflict (id) do nothing;

-- Subir: cada usuario autenticado solo en su propia carpeta
create policy fotos_obra_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos-obra' and (storage.foldername(name))[1] = auth.uid()::text);

-- Ver: Gerencia y Finanzas ven todas; cada residente solo las suyas
create policy fotos_obra_select on storage.objects for select to authenticated
  using (bucket_id = 'fotos-obra'
         and (public.is_staff() or (storage.foldername(name))[1] = auth.uid()::text));

-- Sin políticas de update/delete: las fotos de evidencia no se modifican ni se borran.
