import type {
  BrandConfig,
  CatalogCategoryItem,
  CatalogProject,
  CertificationTrack,
  CustomCadFile,
  DigitalCertificate,
  GalleryPhoto,
  HeroVideoFile,
} from '../types';

const SAFE_IMAGE_DATA_URL = /^data:image\/(webp|png|jpe?g|gif);base64,/i;
const SAFE_VIDEO_DATA_URL = /^data:video\/(mp4|webm|ogg);base64,/i;
const SAFE_CAD_DATA_URL =
  /^data:(application\/(octet-stream|step|sla|x-step)|model\/(gltf-binary|gltf\+json|stl|obj)|text\/plain)(;[^,]*)?,/i;

const ALLOWED_IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp']);
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_CAD_EXTENSIONS = new Set([
  'stp',
  'step',
  'igs',
  'iges',
  'stl',
  'obj',
  '3ds',
  'gltf',
  'glb',
]);
const ALLOWED_VIDEO_EXTENSIONS = new Set(['mp4', 'mov', 'webm', 'avi', 'mkv', 'm4v', 'ogv']);

export const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB

function getExtension(fileName: string): string {
  const clean = fileName.split('?')[0].split('#')[0];
  const idx = clean.lastIndexOf('.');
  return idx >= 0 ? clean.slice(idx + 1).toLowerCase() : '';
}

/**
 * Validates that a remote URL uses HTTPS (or HTTP only on localhost for development).
 */
export function isSafeHttpUrl(raw: string | undefined | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('./') || trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function isSafeImageSrc(raw: string | undefined | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (SAFE_IMAGE_DATA_URL.test(trimmed)) return true;
  if (trimmed.startsWith('blob:')) return true;
  return isSafeHttpUrl(trimmed);
}

export function isSafeVideoSrc(raw: string | undefined | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (SAFE_VIDEO_DATA_URL.test(trimmed)) return true;
  if (trimmed.startsWith('blob:')) return true;
  return isSafeHttpUrl(trimmed);
}

export function isSafeCadSrc(raw: string | undefined | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (SAFE_CAD_DATA_URL.test(trimmed)) return true;
  if (trimmed.startsWith('blob:')) return true;
  return isSafeHttpUrl(trimmed);
}

export function isSafeEmail(raw: string | undefined | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  // Disallow control characters, query separators, and malformed addresses
  if (/[\r\n\t?&#<>]/.test(trimmed)) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export function buildSafeMailtoHref(
  email: string | undefined | null,
  subject: string,
  body: string
): string | null {
  if (!isSafeEmail(email)) return null;
  const cleanEmail = email!.trim();
  return `mailto:${cleanEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function validateImageUploadFile(file: File): void {
  const ext = getExtension(file.name);
  if (!ALLOWED_IMAGE_EXTENSIONS.has(ext) || (file.type && !ALLOWED_IMAGE_MIMES.has(file.type))) {
    throw new Error('Formato de imagen no permitido. Usa únicamente JPG, PNG o WebP.');
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('La imagen supera el límite máximo permitido (15 MB).');
  }
}

export function validateCadUploadFile(file: File): void {
  const ext = getExtension(file.name);
  if (!ALLOWED_CAD_EXTENSIONS.has(ext)) {
    throw new Error(
      'Extensión CAD no permitida. Usa .STEP, .STP, .IGES, .IGS, .STL, .OBJ, .3DS, .GLTF o .GLB.'
    );
  }
}

export function validateVideoUploadFile(file: File): void {
  const ext = getExtension(file.name);
  const validMime = !file.type || file.type.startsWith('video/');
  if (!ALLOWED_VIDEO_EXTENSIONS.has(ext) || !validMime) {
    throw new Error('Formato de video no permitido. Usa .MP4, .MOV, .WEBM, .AVI, .MKV o .M4V.');
  }
}

function sanitizeCustomCadFile(cad?: CustomCadFile | null): CustomCadFile | undefined {
  if (!cad || typeof cad !== 'object') return undefined;
  if (!isSafeCadSrc(cad.dataUrl)) return undefined;
  const next: CustomCadFile = {
    name: String(cad.name ?? 'modelo.step').slice(0, 180),
    dataUrl: cad.dataUrl.trim(),
    ...(typeof cad.sizeKb === 'number' && Number.isFinite(cad.sizeKb) ? { sizeKb: cad.sizeKb } : {}),
  };
  if (cad.fastGlbUrl && isSafeCadSrc(cad.fastGlbUrl)) {
    next.fastGlbUrl = cad.fastGlbUrl.trim();
    if (typeof cad.fastGlbSizeKb === 'number' && Number.isFinite(cad.fastGlbSizeKb)) {
      next.fastGlbSizeKb = cad.fastGlbSizeKb;
    }
  }
  if (cad.previewImageUrl && isSafeImageSrc(cad.previewImageUrl)) {
    next.previewImageUrl = cad.previewImageUrl.trim();
  }
  return next;
}

const SAFE_CATEGORY_SLUG = /^[a-z0-9][a-z0-9_-]{0,63}$/;

export function slugifyCategoryId(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function sanitizeCatalogCategories(raw: unknown): CatalogCategoryItem[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const result: CatalogCategoryItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidateId = String((item as { id?: unknown }).id ?? '')
      .trim()
      .toLowerCase();
    const label = String((item as { label?: unknown }).label ?? '')
      .trim()
      .slice(0, 64);
    if (!label || !candidateId || candidateId === 'all') continue;
    if (!SAFE_CATEGORY_SLUG.test(candidateId) || seen.has(candidateId)) continue;
    seen.add(candidateId);
    result.push({ id: candidateId, label });
  }
  return result.length > 0 ? result : undefined;
}

function sanitizeHeroVideoFile(video?: HeroVideoFile | null): HeroVideoFile | undefined {
  if (!video || typeof video !== 'object') return undefined;
  if (!isSafeVideoSrc(video.dataUrl)) return undefined;
  return {
    ...video,
    name: String(video.name ?? 'hero.webm').slice(0, 180),
    dataUrl: video.dataUrl.trim(),
  };
}

function sanitizePhoto(photo: GalleryPhoto): GalleryPhoto {
  if (!photo.imageDataUrl) return photo;
  if (!isSafeImageSrc(photo.imageDataUrl)) {
    const { imageDataUrl: _drop, ...rest } = photo;
    return rest;
  }
  return { ...photo, imageDataUrl: photo.imageDataUrl.trim() };
}

export function sanitizeProject(project: CatalogProject): CatalogProject {
  const customCadFile = sanitizeCustomCadFile(project.customCadFile);
  return {
    ...project,
    photos: Array.isArray(project.photos) ? project.photos.map(sanitizePhoto) : [],
    solidworksModules: Array.isArray(project.solidworksModules)
      ? project.solidworksModules.filter((m): m is string => typeof m === 'string')
      : [],
    tags: Array.isArray(project.tags)
      ? project.tags.filter((t): t is string => typeof t === 'string')
      : [],
    customCadFile,
  };
}

export function sanitizeCertificate(cert: DigitalCertificate): DigitalCertificate {
  if (!cert.imageDataUrl) return cert;
  if (!isSafeImageSrc(cert.imageDataUrl)) {
    const { imageDataUrl: _drop, ...rest } = cert;
    return rest;
  }
  return { ...cert, imageDataUrl: cert.imageDataUrl.trim() };
}

export function sanitizeBrandConfig(brand: Partial<BrandConfig>): Partial<BrandConfig> {
  const { adminPin: _removedPin, ...rest } = brand;
  const heroCadFile = sanitizeCustomCadFile(rest.heroCadFile);
  const heroVideoFile = sanitizeHeroVideoFile(rest.heroVideoFile);
  const catalogCategories =
    rest.catalogCategories !== undefined
      ? sanitizeCatalogCategories(rest.catalogCategories)
      : undefined;
  return {
    ...rest,
    ...(rest.heroCadFile !== undefined ? { heroCadFile } : {}),
    ...(rest.heroVideoFile !== undefined ? { heroVideoFile } : {}),
    ...(rest.catalogCategories !== undefined ? { catalogCategories } : {}),
  };
}

export function sanitizeTrack(track: CertificationTrack): CertificationTrack {
  return {
    ...track,
    code: String(track.code ?? '').trim().toUpperCase().slice(0, 32),
    title: String(track.title ?? '').trim().slice(0, 160),
    topics: Array.isArray(track.topics)
      ? track.topics.filter((t): t is string => typeof t === 'string')
      : [],
    deliverables: Array.isArray(track.deliverables)
      ? track.deliverables.filter((d): d is string => typeof d === 'string')
      : [],
  };
}

/**
 * Clears sensitive admin URL markers (?admin=1 / #admin) without reloading the page.
 */
export function clearAdminUrlMarker(): void {
  try {
    const url = new URL(window.location.href);
    let changed = false;
    if (url.searchParams.has('admin')) {
      url.searchParams.delete('admin');
      changed = true;
    }
    if (url.hash === '#admin') {
      url.hash = '';
      changed = true;
    }
    if (changed) {
      window.history.replaceState({}, '', url.toString());
    }
  } catch {
    // Ignore history API errors
  }
}

/**
 * Removes any legacy Supabase/GitHub keys from localStorage so stale tokens
 * cannot persist across browser sessions on shared machines.
 */
export function purgeLegacyLocalSecrets(): void {
  try {
    localStorage.removeItem('cadco_owner_gh_token');
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && /^sb-.*-auth-token$/i.test(k)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage access errors
  }
}
