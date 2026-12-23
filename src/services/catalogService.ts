import { supabase } from '../lib/supabase';
import { DEFAULT_CATALOG_CATEGORIES, DEFAULT_SECTION_COPY, resolveCatalogCategories } from '../data/catalogData';
import { uploadMediaToSupabaseStorageDetailed } from './storageService';
import type {
  BrandConfig,
  CatalogCategoryItem,
  CatalogProject,
  CertificationTrack,
  CustomCadFile,
  DigitalCertificate,
  HeroShowcaseMode,
  HeroVideoFile,
  SectionCopyConfig,
} from '../types';

export interface RemoteCatalogSnapshot {
  projects: CatalogProject[];
  certificates: DigitalCertificate[];
  trainingTracks: CertificationTrack[];
  brandConfig: BrandConfig | null;
  hasRemoteData: boolean;
}

interface ProjectRow {
  id: string;
  code: string;
  title: string;
  subtitle: string;
  category: CatalogProject['category'];
  quick_summary: string;
  description: string;
  model_type: CatalogProject['modelType'];
  custom_cad_file: CatalogProject['customCadFile'] | null;
  specs: CatalogProject['specs'];
  solidworks_modules: string[];
  tags: string[];
  featured: boolean;
  photos: CatalogProject['photos'];
  sort_order?: number;
}

interface CertificateRow {
  id: string;
  code: string;
  title: string;
  issuer: string;
  credential_id: string;
  issue_date: string;
  description: string;
  image_data_url: string | null;
  sort_order?: number;
}

interface TrainingTrackRow {
  code: CertificationTrack['code'];
  title: string;
  subtitle: string;
  level: string;
  duration: string;
  exam_format: string;
  description: string;
  topics: string[];
  deliverables: string[];
  sort_order?: number;
}

interface BrandConfigRow {
  id: string;
  brand_name: string;
  hero_badge: string;
  hero_title_prefix: string;
  hero_title_highlight: string;
  hero_title_suffix: string;
  hero_subtitle: string;
  contact_title: string;
  contact_subtitle: string;
  contact_email: string;
  whatsapp_number: string;
  hero_cad_file?: CustomCadFile | null;
  hero_video_file?: HeroVideoFile | null;
  hero_showcase_mode?: HeroShowcaseMode | null;
  section_copy?: Partial<SectionCopyConfig> | null;
  catalog_categories?: CatalogCategoryItem[] | null;
}

function mapProjectToRow(project: CatalogProject, sortOrder = 0): ProjectRow {
  return {
    id: project.id,
    code: project.code,
    title: project.title,
    subtitle: project.subtitle,
    category: project.category,
    quick_summary: project.quickSummary,
    description: project.description,
    model_type: project.modelType,
    custom_cad_file: project.customCadFile ?? null,
    specs: project.specs,
    solidworks_modules: project.solidworksModules,
    tags: project.tags,
    featured: Boolean(project.featured),
    photos: project.photos,
    sort_order: sortOrder,
  };
}

function mapRowToProject(row: ProjectRow): CatalogProject {
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    subtitle: row.subtitle,
    category: row.category,
    quickSummary: row.quick_summary,
    description: row.description,
    modelType: row.model_type,
    ...(row.custom_cad_file ? { customCadFile: row.custom_cad_file } : {}),
    specs: row.specs,
    solidworksModules: row.solidworks_modules ?? [],
    tags: row.tags ?? [],
    featured: Boolean(row.featured),
    photos: row.photos ?? [],
  };
}

function mapCertificateToRow(cert: DigitalCertificate, sortOrder = 0): CertificateRow {
  return {
    id: cert.id,
    code: cert.code,
    title: cert.title,
    issuer: cert.issuer,
    credential_id: cert.credentialId,
    issue_date: cert.issueDate,
    description: cert.description,
    image_data_url: cert.imageDataUrl ?? null,
    sort_order: sortOrder,
  };
}

function mapRowToCertificate(row: CertificateRow): DigitalCertificate {
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    issuer: row.issuer,
    credentialId: row.credential_id,
    issueDate: row.issue_date,
    description: row.description,
    ...(row.image_data_url ? { imageDataUrl: row.image_data_url } : {}),
  };
}

function mapTrackToRow(track: CertificationTrack, sortOrder = 0): TrainingTrackRow {
  return {
    code: track.code,
    title: track.title,
    subtitle: track.subtitle,
    level: track.level,
    duration: track.duration,
    exam_format: track.examFormat,
    description: track.description,
    topics: track.topics,
    deliverables: track.deliverables,
    sort_order: sortOrder,
  };
}

function mapRowToTrack(row: TrainingTrackRow): CertificationTrack {
  return {
    code: row.code,
    title: row.title,
    subtitle: row.subtitle,
    level: row.level,
    duration: row.duration,
    examFormat: row.exam_format,
    description: row.description,
    topics: row.topics ?? [],
    deliverables: row.deliverables ?? [],
  };
}

function mapBrandToRow(config: BrandConfig): BrandConfigRow {
  return {
    id: 'default',
    brand_name: config.brandName,
    hero_badge: config.heroBadge,
    hero_title_prefix: config.heroTitlePrefix,
    hero_title_highlight: config.heroTitleHighlight,
    hero_title_suffix: config.heroTitleSuffix,
    hero_subtitle: config.heroSubtitle,
    contact_title: config.contactTitle,
    contact_subtitle: config.contactSubtitle,
    contact_email: config.contactEmail,
    whatsapp_number: config.whatsappNumber,
    hero_cad_file: config.heroCadFile ?? null,
    hero_video_file: config.heroVideoFile ?? null,
    hero_showcase_mode: config.heroShowcaseMode ?? 'auto',
    section_copy: {
      ...DEFAULT_SECTION_COPY,
      ...(config.sectionCopy ?? {}),
    },
    catalog_categories: resolveCatalogCategories(config.catalogCategories),
  };
}

function mapRowToBrand(row: BrandConfigRow): BrandConfig {
  return {
    brandName: row.brand_name,
    heroBadge: row.hero_badge,
    heroTitlePrefix: row.hero_title_prefix,
    heroTitleHighlight: row.hero_title_highlight,
    heroTitleSuffix: row.hero_title_suffix,
    heroSubtitle: row.hero_subtitle,
    contactTitle: row.contact_title,
    contactSubtitle: row.contact_subtitle,
    contactEmail: row.contact_email,
    whatsappNumber: row.whatsapp_number,
    ...(row.hero_cad_file ? { heroCadFile: row.hero_cad_file } : {}),
    ...(row.hero_video_file ? { heroVideoFile: row.hero_video_file } : {}),
    heroShowcaseMode: row.hero_showcase_mode ?? 'auto',
    sectionCopy: {
      ...DEFAULT_SECTION_COPY,
      ...(row.section_copy ?? {}),
    },
    catalogCategories:
      row.catalog_categories && row.catalog_categories.length > 0
        ? resolveCatalogCategories(row.catalog_categories)
        : DEFAULT_CATALOG_CATEGORIES,
  };
}

export async function fetchCatalogFromSupabase(): Promise<RemoteCatalogSnapshot | null> {
  if (!supabase) return null;

  const [projectsRes, certsRes, tracksRes, brandRes] = await Promise.all([
    supabase
      .from('catalog_projects')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('updated_at', { ascending: false }),
    supabase
      .from('digital_certificates')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('updated_at', { ascending: false }),
    supabase.from('training_tracks').select('*'),
    supabase.from('brand_config').select('*').eq('id', 'default').maybeSingle(),
  ]);

  if (projectsRes.error) throw projectsRes.error;
  if (certsRes.error) throw certsRes.error;
  if (tracksRes.error) throw tracksRes.error;
  if (brandRes.error) throw brandRes.error;

  const rawTrackRows = [...((tracksRes.data ?? []) as TrainingTrackRow[])].sort(
    (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)
  );
  const projects = ((projectsRes.data ?? []) as ProjectRow[]).map(mapRowToProject);
  const certificates = ((certsRes.data ?? []) as CertificateRow[]).map(mapRowToCertificate);
  const trainingTracks = rawTrackRows.map(mapRowToTrack);
  const brandConfig = brandRes.data ? mapRowToBrand(brandRes.data as BrandConfigRow) : null;

  const hasRemoteData =
    projects.length > 0 ||
    certificates.length > 0 ||
    trainingTracks.length > 0 ||
    brandConfig !== null;

  return {
    projects,
    certificates,
    trainingTracks,
    brandConfig,
    hasRemoteData,
  };
}

async function resolveProjectStorageMedia(project: CatalogProject): Promise<CatalogProject> {
  if (!project.customCadFile) return project;
  let nextCad = project.customCadFile;

  if (nextCad.dataUrl.startsWith('data:')) {
    const upload = await uploadMediaToSupabaseStorageDetailed(
      nextCad.dataUrl,
      'models',
      nextCad.name
    );
    if (!upload.url) {
      throw new Error(upload.error || 'No se pudo subir el modelo 3D a Supabase Storage.');
    }
    nextCad = { ...nextCad, dataUrl: upload.url };
  }

  if (nextCad.previewImageUrl?.startsWith('data:')) {
    const previewUpload = await uploadMediaToSupabaseStorageDetailed(
      nextCad.previewImageUrl,
      'previews',
      `${project.id || 'modelo'}-preview.webp`
    );
    if (previewUpload.url) {
      nextCad = { ...nextCad, previewImageUrl: previewUpload.url };
    }
  }

  if (nextCad === project.customCadFile) return project;
  return { ...project, customCadFile: nextCad };
}

async function resolveBrandStorageMedia(config: BrandConfig): Promise<BrandConfig> {
  let nextConfig = config;

  if (config.heroCadFile?.dataUrl.startsWith('data:')) {
    const upload = await uploadMediaToSupabaseStorageDetailed(
      config.heroCadFile.dataUrl,
      'hero-models',
      config.heroCadFile.name
    );
    if (!upload.url) {
      throw new Error(upload.error || 'No se pudo subir el modelo 3D del Hero a Supabase Storage.');
    }
    nextConfig = {
      ...nextConfig,
      heroCadFile: { ...config.heroCadFile, dataUrl: upload.url },
    };
  }

  if (config.heroVideoFile?.dataUrl.startsWith('data:')) {
    const upload = await uploadMediaToSupabaseStorageDetailed(
      config.heroVideoFile.dataUrl,
      'hero-videos',
      config.heroVideoFile.name
    );
    if (upload.url) {
      nextConfig = {
        ...nextConfig,
        heroVideoFile: { ...config.heroVideoFile, dataUrl: upload.url },
      };
    }
  }

  return nextConfig;
}

export async function upsertProjectInSupabase(
  project: CatalogProject,
  sortOrder = 0
): Promise<CatalogProject> {
  if (!supabase) return project;
  const normalized = await resolveProjectStorageMedia(project);
  const { error } = await supabase
    .from('catalog_projects')
    .upsert({ ...mapProjectToRow(normalized, sortOrder), updated_at: new Date().toISOString() });
  if (error) throw error;
  return normalized;
}

export async function deleteProjectInSupabase(projectId: string) {
  if (!supabase) return;
  const { error } = await supabase.from('catalog_projects').delete().eq('id', projectId);
  if (error) throw error;
}

export async function upsertCertificateInSupabase(cert: DigitalCertificate, sortOrder = 0) {
  if (!supabase) return;
  const { error } = await supabase
    .from('digital_certificates')
    .upsert({ ...mapCertificateToRow(cert, sortOrder), updated_at: new Date().toISOString() });
  if (error) throw error;
}

export async function deleteCertificateInSupabase(certId: string) {
  if (!supabase) return;
  const { error } = await supabase.from('digital_certificates').delete().eq('id', certId);
  if (error) throw error;
}

async function upsertTrackRowsSafe(rows: Array<TrainingTrackRow & { updated_at: string }>) {
  if (!supabase || rows.length === 0) return;
  const { error } = await supabase.from('training_tracks').upsert(rows);
  if (!error) return;

  // Fallback si la columna sort_order aún no existe en la instancia remota de Supabase
  const msg = String(error.message ?? '').toLowerCase();
  if (error.code === '42703' || error.code === 'PGRST204' || msg.includes('sort_order')) {
    const legacyRows = rows.map(({ sort_order: _omit, ...rest }) => rest);
    const { error: retryError } = await supabase.from('training_tracks').upsert(legacyRows);
    if (retryError) throw retryError;
    return;
  }

  throw error;
}

export async function upsertTrainingTrackInSupabase(track: CertificationTrack, sortOrder = 0) {
  if (!supabase) return;
  await upsertTrackRowsSafe([
    { ...mapTrackToRow(track, sortOrder), updated_at: new Date().toISOString() },
  ]);
}

export async function syncTrainingTracksInSupabase(tracks: CertificationTrack[]) {
  if (!supabase) return;
  const { data: existingRows, error: fetchError } = await supabase
    .from('training_tracks')
    .select('code');
  if (fetchError) throw fetchError;

  const activeCodes = new Set(tracks.map((t) => t.code));
  const removedCodes = (existingRows ?? [])
    .map((r) => String((r as { code: string }).code))
    .filter((code) => !activeCodes.has(code));

  if (removedCodes.length > 0) {
    const { error: deleteError } = await supabase
      .from('training_tracks')
      .delete()
      .in('code', removedCodes);
    if (deleteError) throw deleteError;
  }

  if (tracks.length > 0) {
    const now = new Date().toISOString();
    const rows = tracks.map((track, idx) => ({
      ...mapTrackToRow(track, idx),
      updated_at: now,
    }));
    await upsertTrackRowsSafe(rows);
  }
}

async function upsertBrandRowSafe(row: BrandConfigRow & { updated_at: string }) {
  if (!supabase) return;
  const { error } = await supabase.from('brand_config').upsert(row);
  if (!error) return;

  // Fallback si las columnas section_copy o catalog_categories aún no existen en la instancia remota
  const msg = String(error.message ?? '').toLowerCase();
  if (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    msg.includes('section_copy') ||
    msg.includes('catalog_categories')
  ) {
    const legacyRow = { ...row };
    if (msg.includes('catalog_categories')) {
      delete legacyRow.catalog_categories;
    } else if (msg.includes('section_copy')) {
      delete legacyRow.section_copy;
    } else {
      delete legacyRow.section_copy;
      delete legacyRow.catalog_categories;
    }
    const { error: retryError } = await supabase.from('brand_config').upsert(legacyRow);
    if (retryError) throw retryError;
    return;
  }

  throw error;
}

export async function upsertBrandConfigInSupabase(config: BrandConfig): Promise<BrandConfig> {
  if (!supabase) return config;
  const normalized = await resolveBrandStorageMedia(config);
  await upsertBrandRowSafe({ ...mapBrandToRow(normalized), updated_at: new Date().toISOString() });
  return normalized;
}

export async function seedSnapshotToSupabase(snapshot: {
  projects: CatalogProject[];
  certificates: DigitalCertificate[];
  trainingTracks: CertificationTrack[];
  brandConfig: BrandConfig;
}) {
  if (!supabase) throw new Error('Supabase no está configurado.');

  const now = new Date().toISOString();

  if (snapshot.projects.length > 0) {
    const resolvedProjects = await Promise.all(
      snapshot.projects.map((p) => resolveProjectStorageMedia(p))
    );
    const projectRows = resolvedProjects.map((p, idx) => ({
      ...mapProjectToRow(p, idx),
      updated_at: now,
    }));
    const { error } = await supabase.from('catalog_projects').upsert(projectRows);
    if (error) throw error;
  }

  if (snapshot.certificates.length > 0) {
    const certRows = snapshot.certificates.map((c, idx) => ({
      ...mapCertificateToRow(c, idx),
      updated_at: now,
    }));
    const { error } = await supabase.from('digital_certificates').upsert(certRows);
    if (error) throw error;
  }

  if (snapshot.trainingTracks.length > 0) {
    const trackRows = snapshot.trainingTracks.map((t, idx) => ({
      ...mapTrackToRow(t, idx),
      updated_at: now,
    }));
    await upsertTrackRowsSafe(trackRows);
  }

  const resolvedBrand = await resolveBrandStorageMedia(snapshot.brandConfig);
  await upsertBrandRowSafe({ ...mapBrandToRow(resolvedBrand), updated_at: now });
}

export async function signInAdminWithSupabase(
  email: string,
  password: string
): Promise<{ email: string }> {
  if (!supabase) {
    throw new Error('El servicio de autenticación no está disponible.');
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !password) {
    throw new Error('Ingresa correo y contraseña válidos.');
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: normalizedEmail,
    password,
  });

  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes('rate limit') || msg.includes('too many requests')) {
      throw new Error('Demasiados intentos. Espera un momento antes de volver a intentar.');
    }
    // Generic message prevents account enumeration & hides backend implementation details
    throw new Error('Credenciales incorrectas o acceso no autorizado.');
  }

  const user = data.user;
  if (!user) {
    throw new Error('Credenciales incorrectas o acceso no autorizado.');
  }

  const { data: adminRow, error: adminCheckError } = await supabase
    .from('admin_users')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (adminCheckError || !adminRow) {
    await supabase.auth.signOut().catch(() => {});
    throw new Error('Credenciales incorrectas o acceso no autorizado.');
  }

  return { email: user.email ?? normalizedEmail };
}

export async function signOutAdminFromSupabase() {
  if (!supabase) return;
  try {
    await supabase.auth.signOut({ scope: 'global' });
  } catch {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  }
}

export async function checkCurrentAdminSession(): Promise<{
  isAdmin: boolean;
  email: string | null;
}> {
  if (!supabase) return { isAdmin: false, email: null };

  // Server-verified JWT check (never trust unverified local storage alone)
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return { isAdmin: false, email: null };
  }

  const { data: adminRow, error: adminError } = await supabase
    .from('admin_users')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (adminError || !adminRow) {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    return { isAdmin: false, email: null };
  }

  return { isAdmin: true, email: user.email ?? null };
}

export function subscribeToAdminAuthChanges(onInvalidated: () => void): () => void {
  if (!supabase) return () => {};
  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') {
      onInvalidated();
    }
  });
  return () => {
    subscription.unsubscribe();
  };
}

export function subscribeToCatalogRealtime(onRemoteChange: () => void): () => void {
  if (!supabase) return () => {};

  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  const triggerDebounced = () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      onRemoteChange();
    }, 250);
  };

  const channel = supabase
    .channel('cadco-catalog-realtime')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'catalog_projects' },
      triggerDebounced
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'digital_certificates' },
      triggerDebounced
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'training_tracks' },
      triggerDebounced
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'brand_config' },
      triggerDebounced
    )
    .subscribe();

  return () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    void supabase?.removeChannel(channel);
  };
}
