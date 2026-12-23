---
trigger: always_on
description: >-
  Regla obligatoria de ciberseguridad y blindaje para CADCO (Admin Studio, Supabase Auth,
  RLS, Storage, CSP, sanitización de datos y cero secretos en frontend). Aplica en toda
  edición, nueva función o refactorización del catálogo.
---

# Regla de Ciberseguridad y Blindaje — CADCO

> Toda modificación, nueva vista, formulario, endpoint, migración SQL o actualización de dependencias en **CADCO** debe cumplir obligatoriamente estas reglas para evitar regresiones de seguridad.

## 1. Autenticación y Sesiones de Admin Studio
1. **Cero sugerencias ni autocompletado en login:**
   - Prohibido poner correos de ejemplo reales o ficticios (`admin@cadco.com`), pistas del proveedor (`"Tu contraseña de Supabase"`), o habilitar autocompletado en el login de `AdminStudioModal`.
   - Mantener `autoComplete="off"` en el `<form>`, `type="text" inputMode="email"`, `name` neutros (`cadco-admin-identity` / `cadco-admin-secret`), `autoComplete="new-password"`, `data-lpignore="true"`, `data-1p-ignore="true"`, `spellCheck={false}` y mensajes de error genéricos anti-enumeración.
2. **Prohibido salir de Admin Studio con la sesión abierta:**
   - Cualquier intento de cierre (`X`, `Escape`, clic en el fondo o `onClose`) con `isAdminAuthenticated === true` **debe** interceptarse y mostrar el diálogo de confirmación que obliga a cerrar sesión (`logoutAdmin()`) antes de volver al catálogo.
   - Al cerrar sesión o salir: revocar sesión en Supabase Auth (`signOut`), limpiar credenciales y borradores locales, limpiar `?admin=1`/`#admin` de la URL (`clearAdminUrlMarker()`) y borrar tokens en memoria (`githubToken`).
3. **Sesión temporal y verificada en servidor:**
   - La sesión de Supabase Auth en `src/lib/supabase.ts` **debe** almacenarse en `sessionStorage` (nunca `localStorage`), ejecutando `purgeLegacyLocalSecrets()` al iniciar.
   - Validar siempre la sesión activa con `supabase.auth.getUser()` (JWT verificado en servidor) y mantener `subscribeToAdminAuthChanges()` activo en `src/App.tsx`.
   - Mantener el cierre automático por inactividad (15 min) y el bloqueo temporal en UI tras 5 intentos fallidos.
   - **Prohibido** activar Captcha en Supabase Auth sin integrar antes el widget/token correspondiente en `AdminStudioModal.tsx` (evita auto-bloqueo del administrador).

## 2. Cero Secretos y Cero Backdoors en el Cliente
1. **Prohibido el PIN hardcodeado:** Nunca reintroducir `adminPin` fijo ni autenticación de respaldo en cliente (`authenticateAdmin()` debe seguir fallando cerrado devolviendo `false`).
2. **Tokens externos solo en memoria:** Cualquier token personal (como `githubToken`) debe vivir únicamente en estado de memoria (Zustand), nunca en `localStorage`, y borrarse al cerrar sesión.
3. **Variables de entorno:** Nunca incluir ni commitear `.env`, `service_role` o `sb_secret_`. Solo `VITE_SUPABASE_URL` y la clave pública/anon en cliente.

## 3. Supabase (RLS, Funciones, Permisos y Storage)
1. **RLS y menor privilegio (`supabase/schema.sql`):**
   - Toda tabla en `public` debe tener **RLS habilitado**.
   - Mantener `GRANT` mínimos: `anon` solo `SELECT` en tablas públicas del catálogo; `0` privilegios directos en `admin_users` y `system_heartbeat`; sin `TRUNCATE`, `TRIGGER` ni `REFERENCES` para `anon`/`authenticated`.
   - Políticas de escritura en `admin_users` y `system_heartbeat` deben permanecer `AS RESTRICTIVE` con `false`.
   - Usar siempre `(SELECT auth.uid())` en políticas RLS para evitar re-evaluación por fila (`auth_rls_initplan`).
2. **Funciones `SECURITY DEFINER`:**
   - Fijar siempre `SET search_path = public` (o `pg_catalog`).
   - `public.is_cadco_admin()`: ejecutable **solo** por `authenticated` (revocada a `PUBLIC` y `anon`).
   - Triggers internos como `public.rls_auto_enable()`: revocados a `PUBLIC`, `anon` y `authenticated`.
   - Excepción única documentada: `public.ping_keep_alive()` permanece ejecutable por `anon` para `.github/workflows/keep-supabase-alive.yml` (solo actualiza 1 fila como máximo cada 6 horas).
3. **Supabase Storage (`cadco-media`):**
   - Conservar `file_size_limit = 52428800` (50 MB) y `allowed_mime_types` sin tipos ejecutables o riesgosos (`text/html`, `image/svg+xml`, `application/javascript`).

## 4. Protección Frontend, Validación de Archivos y CSP
1. **Sanitización centralizada (`src/utils/security.ts`):**
   - Toda entrada de snapshots (`localStorage`, `catalog-live.json`, importación `.json`) debe pasar por `sanitizeProject`, `sanitizeCertificate`, `sanitizeTrack` y `sanitizeBrandConfig` (bloquea `javascript:`, `data:text/html`, `data:image/svg+xml` y elimina `adminPin`).
   - Toda subida de imágenes, modelos 3D y videos debe validarse con `validateImageUploadFile`, `validateCadUploadFile` y `validateVideoUploadFile` (además del filtro MIME en `convertImageToWebp`).
   - Construir enlaces `mailto:` únicamente con `buildSafeMailtoHref()`.
2. **Enlaces externos y HTML seguro:**
   - Todo enlace `target="_blank"` debe llevar `rel="noopener noreferrer"`.
   - Prohibido introducir `dangerouslySetInnerHTML`, `eval()` o `new Function()`.
3. **Cabeceras en `index.html`:**
   - Mantener `<meta name="referrer" content="strict-origin-when-cross-origin" />` y la política `<meta http-equiv="Content-Security-Policy" ... />` (`object-src 'none'`, `base-uri 'self'`, `form-action 'self'`), actualizando únicamente dominios estrictamente necesarios y verificando que los visores 3D/WASM sigan cargando.

## 5. Verificación Obligatoria Antes de Entregar o Subir Cambios
1. Verificar `npx tsc --noEmit`, `npm run lint` (0 errores) y `npm run build`.
2. Si se tocó `supabase/schema.sql` o la BD, ejecutar `get_issues` en Supabase para confirmar **0 regresiones** de seguridad o rendimiento.
3. No ejecutar `npm audit fix --force` si degrada `online-3d-viewer` u otras dependencias críticas sin pruebas de regresión.
4. Confirmar que no se filtren secretos en `git status` ni en el bundle `dist/`.
