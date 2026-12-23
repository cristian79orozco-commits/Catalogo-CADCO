-- ============================================================================
-- CADCO Catalog · Supabase Schema & Blindaje RLS (Zero-Trust Frontend)
-- Ejecuta este script completo en el SQL Editor de tu proyecto Supabase.
-- ============================================================================

-- 1. Lista blanca de administradores autorizados
--    Incluso si alguien creara una cuenta en Auth, NO podrá escribir nada
--    a menos que su auth.users.id esté registrado aquí por ti desde el dashboard.
CREATE TABLE IF NOT EXISTS public.admin_users (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin can view own admin record" ON public.admin_users;
CREATE POLICY "Admin can view own admin record"
  ON public.admin_users
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- Bloquear explícitamente cualquier escritura desde API pública en admin_users (políticas RESTRICTIVE)
DROP POLICY IF EXISTS "No public writes on admin_users" ON public.admin_users;
DROP POLICY IF EXISTS "Deny insert on admin_users" ON public.admin_users;
DROP POLICY IF EXISTS "Deny update on admin_users" ON public.admin_users;
DROP POLICY IF EXISTS "Deny delete on admin_users" ON public.admin_users;

CREATE POLICY "Deny insert on admin_users"
  ON public.admin_users
  AS RESTRICTIVE
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (false);

CREATE POLICY "Deny update on admin_users"
  ON public.admin_users
  AS RESTRICTIVE
  FOR UPDATE
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

CREATE POLICY "Deny delete on admin_users"
  ON public.admin_users
  AS RESTRICTIVE
  FOR DELETE
  TO anon, authenticated
  USING (false);

-- 2. Función verificadora segura (SECURITY DEFINER + search_path fijo + solo authenticated)
CREATE OR REPLACE FUNCTION public.is_cadco_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users
    WHERE user_id = (SELECT auth.uid())
      AND (SELECT auth.uid()) IS NOT NULL
  );
$$;

REVOKE ALL ON FUNCTION public.is_cadco_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_cadco_admin() TO authenticated;

-- 3. Tabla de Proyectos CAD
CREATE TABLE IF NOT EXISTS public.catalog_projects (
  id text PRIMARY KEY,
  code text NOT NULL,
  title text NOT NULL,
  subtitle text NOT NULL DEFAULT '',
  category text NOT NULL CHECK (category ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  quick_summary text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  model_type text NOT NULL,
  custom_cad_file jsonb,
  specs jsonb NOT NULL DEFAULT '{}'::jsonb,
  solidworks_modules jsonb NOT NULL DEFAULT '[]'::jsonb,
  tags jsonb NOT NULL DEFAULT '[]'::jsonb,
  featured boolean NOT NULL DEFAULT false,
  photos jsonb NOT NULL DEFAULT '[]'::jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.catalog_projects ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read catalog_projects" ON public.catalog_projects;
CREATE POLICY "Public read catalog_projects"
  ON public.catalog_projects
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Admin insert catalog_projects" ON public.catalog_projects;
CREATE POLICY "Admin insert catalog_projects"
  ON public.catalog_projects
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_cadco_admin());

DROP POLICY IF EXISTS "Admin update catalog_projects" ON public.catalog_projects;
CREATE POLICY "Admin update catalog_projects"
  ON public.catalog_projects
  FOR UPDATE
  TO authenticated
  USING (public.is_cadco_admin())
  WITH CHECK (public.is_cadco_admin());

DROP POLICY IF EXISTS "Admin delete catalog_projects" ON public.catalog_projects;
CREATE POLICY "Admin delete catalog_projects"
  ON public.catalog_projects
  FOR DELETE
  TO authenticated
  USING (public.is_cadco_admin());

-- 4. Tabla de Certificados Oficiales
CREATE TABLE IF NOT EXISTS public.digital_certificates (
  id text PRIMARY KEY,
  code text NOT NULL,
  title text NOT NULL,
  issuer text NOT NULL DEFAULT '',
  credential_id text NOT NULL DEFAULT '',
  issue_date text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  image_data_url text,
  sort_order integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.digital_certificates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read digital_certificates" ON public.digital_certificates;
CREATE POLICY "Public read digital_certificates"
  ON public.digital_certificates
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Admin insert digital_certificates" ON public.digital_certificates;
CREATE POLICY "Admin insert digital_certificates"
  ON public.digital_certificates
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_cadco_admin());

DROP POLICY IF EXISTS "Admin update digital_certificates" ON public.digital_certificates;
CREATE POLICY "Admin update digital_certificates"
  ON public.digital_certificates
  FOR UPDATE
  TO authenticated
  USING (public.is_cadco_admin())
  WITH CHECK (public.is_cadco_admin());

DROP POLICY IF EXISTS "Admin delete digital_certificates" ON public.digital_certificates;
CREATE POLICY "Admin delete digital_certificates"
  ON public.digital_certificates
  FOR DELETE
  TO authenticated
  USING (public.is_cadco_admin());

-- 5. Tabla de Rutas de Capacitación (CSWA / CSWP / Personalizadas)
CREATE TABLE IF NOT EXISTS public.training_tracks (
  code text PRIMARY KEY,
  title text NOT NULL,
  subtitle text NOT NULL DEFAULT '',
  level text NOT NULL DEFAULT '',
  duration text NOT NULL DEFAULT '',
  exam_format text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  topics jsonb NOT NULL DEFAULT '[]'::jsonb,
  deliverables jsonb NOT NULL DEFAULT '[]'::jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Compatibilidad si la tabla ya existía con el CHECK anterior o sin sort_order
ALTER TABLE public.training_tracks DROP CONSTRAINT IF EXISTS training_tracks_code_check;
ALTER TABLE public.training_tracks ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;

ALTER TABLE public.training_tracks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read training_tracks" ON public.training_tracks;
CREATE POLICY "Public read training_tracks"
  ON public.training_tracks
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Admin insert training_tracks" ON public.training_tracks;
CREATE POLICY "Admin insert training_tracks"
  ON public.training_tracks
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_cadco_admin());

DROP POLICY IF EXISTS "Admin update training_tracks" ON public.training_tracks;
CREATE POLICY "Admin update training_tracks"
  ON public.training_tracks
  FOR UPDATE
  TO authenticated
  USING (public.is_cadco_admin())
  WITH CHECK (public.is_cadco_admin());

DROP POLICY IF EXISTS "Admin delete training_tracks" ON public.training_tracks;
CREATE POLICY "Admin delete training_tracks"
  ON public.training_tracks
  FOR DELETE
  TO authenticated
  USING (public.is_cadco_admin());

-- 6. Tabla de Configuración de Marca y Contacto (sin PIN expuesto)
CREATE TABLE IF NOT EXISTS public.brand_config (
  id text PRIMARY KEY DEFAULT 'default',
  brand_name text NOT NULL,
  hero_badge text NOT NULL DEFAULT '',
  hero_title_prefix text NOT NULL DEFAULT '',
  hero_title_highlight text NOT NULL DEFAULT '',
  hero_title_suffix text NOT NULL DEFAULT '',
  hero_subtitle text NOT NULL DEFAULT '',
  contact_title text NOT NULL DEFAULT '',
  contact_subtitle text NOT NULL DEFAULT '',
  contact_email text NOT NULL DEFAULT '',
  whatsapp_number text NOT NULL DEFAULT '',
  hero_cad_file jsonb,
  hero_video_file jsonb,
  hero_showcase_mode text NOT NULL DEFAULT 'auto',
  section_copy jsonb,
  catalog_categories jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Compatibilidad para permitir categorías dinámicas en instalaciones previas
ALTER TABLE public.catalog_projects DROP CONSTRAINT IF EXISTS catalog_projects_category_check;
ALTER TABLE public.catalog_projects
  ADD CONSTRAINT catalog_projects_category_check
  CHECK (category ~ '^[a-z0-9][a-z0-9_-]{0,63}$');

ALTER TABLE public.brand_config ADD COLUMN IF NOT EXISTS hero_cad_file jsonb;
ALTER TABLE public.brand_config ADD COLUMN IF NOT EXISTS hero_video_file jsonb;
ALTER TABLE public.brand_config ADD COLUMN IF NOT EXISTS hero_showcase_mode text NOT NULL DEFAULT 'auto';
ALTER TABLE public.brand_config ADD COLUMN IF NOT EXISTS section_copy jsonb;
ALTER TABLE public.brand_config ADD COLUMN IF NOT EXISTS catalog_categories jsonb;

ALTER TABLE public.brand_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read brand_config" ON public.brand_config;
CREATE POLICY "Public read brand_config"
  ON public.brand_config
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Admin insert brand_config" ON public.brand_config;
CREATE POLICY "Admin insert brand_config"
  ON public.brand_config
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_cadco_admin());

DROP POLICY IF EXISTS "Admin update brand_config" ON public.brand_config;
CREATE POLICY "Admin update brand_config"
  ON public.brand_config
  FOR UPDATE
  TO authenticated
  USING (public.is_cadco_admin())
  WITH CHECK (public.is_cadco_admin());

DROP POLICY IF EXISTS "Admin delete brand_config" ON public.brand_config;
CREATE POLICY "Admin delete brand_config"
  ON public.brand_config
  FOR DELETE
  TO authenticated
  USING (public.is_cadco_admin());

-- 7. Activar Supabase Realtime para sincronización instantánea entre PC, móvil y clientes
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'catalog_projects'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.catalog_projects;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'digital_certificates'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.digital_certificates;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'training_tracks'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.training_tracks;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'brand_config'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.brand_config;
  END IF;
END $$;

-- 8. Bucket de Supabase Storage para modelos 3D (.GLB/.STEP/.STL) y videos optimizados del Hero
--    Incluye límite de 50 MB y lista blanca de MIME seguros (bloquea HTML/SVG/JS).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'cadco-media',
  'cadco-media',
  true,
  52428800,
  ARRAY[
    'model/gltf-binary',
    'model/gltf+json',
    'model/stl',
    'application/step',
    'application/octet-stream',
    'text/plain',
    'video/mp4',
    'video/webm',
    'image/webp',
    'image/png',
    'image/jpeg'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Public read cadco-media" ON storage.objects;
CREATE POLICY "Public read cadco-media"
  ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'cadco-media');

DROP POLICY IF EXISTS "Admin upload cadco-media" ON storage.objects;
CREATE POLICY "Admin upload cadco-media"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'cadco-media' AND public.is_cadco_admin());

DROP POLICY IF EXISTS "Admin update cadco-media" ON storage.objects;
CREATE POLICY "Admin update cadco-media"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (bucket_id = 'cadco-media' AND public.is_cadco_admin())
  WITH CHECK (bucket_id = 'cadco-media' AND public.is_cadco_admin());

DROP POLICY IF EXISTS "Admin delete cadco-media" ON storage.objects;
CREATE POLICY "Admin delete cadco-media"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (bucket_id = 'cadco-media' AND public.is_cadco_admin());

-- 9. Heartbeat automático (keep-alive) con escritura controlada para evitar pausa de 7 días
--    Guarda una sola fila ('default') y solo permite actualizarla como máximo cada 6 horas
--    vía RPC SECURITY DEFINER (mantiene el blindaje Zero-Trust sin exponer datos ni escrituras libres).
CREATE TABLE IF NOT EXISTS public.system_heartbeat (
  id text PRIMARY KEY DEFAULT 'default' CHECK (id = 'default'),
  last_ping_at timestamptz NOT NULL DEFAULT now(),
  ping_count bigint NOT NULL DEFAULT 1
);

INSERT INTO public.system_heartbeat (id, last_ping_at, ping_count)
VALUES ('default', now(), 1)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.system_heartbeat ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "No direct writes on system_heartbeat" ON public.system_heartbeat;
CREATE POLICY "No direct writes on system_heartbeat"
  ON public.system_heartbeat
  AS RESTRICTIVE
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

CREATE OR REPLACE FUNCTION public.ping_keep_alive()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.system_heartbeat%ROWTYPE;
BEGIN
  UPDATE public.system_heartbeat
  SET last_ping_at = now(),
      ping_count = ping_count + 1
  WHERE id = 'default'
    AND last_ping_at < now() - interval '6 hours'
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    SELECT * INTO v_row FROM public.system_heartbeat WHERE id = 'default';
    RETURN jsonb_build_object(
      'ok', true,
      'updated', false,
      'last_ping_at', v_row.last_ping_at,
      'ping_count', v_row.ping_count
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'updated', true,
    'last_ping_at', v_row.last_ping_at,
    'ping_count', v_row.ping_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ping_keep_alive() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ping_keep_alive() TO anon, authenticated;

-- 10. Principio de menor privilegio (Defense-in-Depth en GRANTs de tablas)
--     Elimina TRUNCATE, TRIGGER, REFERENCES y escrituras de anon a nivel de motor SQL.
REVOKE ALL ON TABLE
  public.admin_users,
  public.brand_config,
  public.catalog_projects,
  public.digital_certificates,
  public.training_tracks,
  public.system_heartbeat
FROM anon, authenticated;

GRANT SELECT ON TABLE
  public.brand_config,
  public.catalog_projects,
  public.digital_certificates,
  public.training_tracks
TO anon, authenticated;

GRANT INSERT, UPDATE, DELETE ON TABLE
  public.brand_config,
  public.catalog_projects,
  public.digital_certificates,
  public.training_tracks
TO authenticated;

GRANT SELECT ON TABLE public.admin_users TO authenticated;

-- Revocar ejecución pública de trigger interno si existe en el proyecto
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON p.pronamespace = n.oid
    WHERE n.nspname = 'public' AND p.proname = 'rls_auto_enable'
  ) THEN
    REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
  END IF;
END $$;
