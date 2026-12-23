import { supabase } from '../lib/supabase';

const STORAGE_BUCKET = 'cadco-media';

export interface StorageUploadResult {
  url: string | null;
  error: string | null;
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header.match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
  const binary = atob(base64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

function sanitizeFileName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/-+/g, '-')
    .toLowerCase();
}

function getContentTypeForFile(fileName: string, fallbackType: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'glb') return 'model/gltf-binary';
  if (ext === 'gltf') return 'model/gltf+json';
  if (ext === 'step' || ext === 'stp') return 'application/step';
  if (ext === 'igs' || ext === 'iges') return 'application/octet-stream';
  if (ext === 'stl') return 'model/stl';
  if (ext === 'obj') return 'text/plain';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'mp4') return 'video/mp4';
  if (ext === 'webm') return 'video/webm';
  const cleanFallback = (fallbackType || '').split(';')[0].trim().toLowerCase();
  return cleanFallback || 'application/octet-stream';
}

function formatStorageError(err: unknown): string {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message?: unknown }).message ?? '')
        : '';
  const lower = message.toLowerCase();
  if (lower.includes('row-level security') || lower.includes('unauthorized') || lower.includes('jwt')) {
    return 'Sesión de administrador expirada o sin permisos para subir archivos.';
  }
  if (lower.includes('payload too large') || lower.includes('maximum allowed size')) {
    return 'El archivo supera el límite permitido de 50 MB en Storage.';
  }
  if (lower.includes('mime') || lower.includes('content type')) {
    return `Formato MIME rechazado por Storage: ${message}`;
  }
  return message || 'No se pudo subir el archivo a Supabase Storage.';
}

/**
 * Uploads a binary Blob to Supabase Storage and returns either the public CDN URL
 * or a human-readable error message (never swallows upload errors silently).
 */
export async function uploadBlobToSupabaseStorageDetailed(
  blob: Blob,
  folder: 'models' | 'hero-models' | 'hero-videos' | 'previews',
  fileName: string
): Promise<StorageUploadResult> {
  if (!supabase) {
    return { url: null, error: 'Supabase no está configurado en este entorno.' };
  }

  try {
    const safeName = sanitizeFileName(fileName || 'asset');
    const path = `${folder}/${Date.now()}-${safeName}`;
    const contentType = getContentTypeForFile(safeName, blob.type);
    const buffer = await blob.arrayBuffer();

    const { error: uploadError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(path, buffer, {
        contentType,
        cacheControl: '31536000',
        upsert: true,
      });

    if (uploadError) {
      return { url: null, error: formatStorageError(uploadError) };
    }

    const { data } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(path);
    if (!data?.publicUrl) {
      return { url: null, error: 'No se pudo obtener la URL pública del archivo subido.' };
    }
    return { url: data.publicUrl, error: null };
  } catch (err) {
    return { url: null, error: formatStorageError(err) };
  }
}

/**
 * Uploads a binary Blob (e.g. compiled fast .glb preview or .webp thumbnail) to Supabase Storage
 * and returns its public CDN URL with long-lived cache headers.
 */
export async function uploadBlobToSupabaseStorage(
  blob: Blob,
  folder: 'models' | 'hero-models' | 'hero-videos' | 'previews',
  fileName: string
): Promise<string | null> {
  const result = await uploadBlobToSupabaseStorageDetailed(blob, folder, fileName);
  return result.url;
}

/**
 * Uploads a Base64 Data URL (3D CAD model or optimized Hero video) to the
 * Supabase Storage `cadco-media` bucket and returns its public CDN URL or error.
 */
export async function uploadMediaToSupabaseStorageDetailed(
  dataUrl: string,
  folder: 'models' | 'hero-models' | 'hero-videos' | 'previews',
  fileName: string
): Promise<StorageUploadResult> {
  if (!supabase) {
    return { url: null, error: 'Supabase no está configurado en este entorno.' };
  }
  if (!dataUrl.startsWith('data:')) {
    return { url: dataUrl, error: null };
  }

  try {
    const blob = dataUrlToBlob(dataUrl);
    return await uploadBlobToSupabaseStorageDetailed(blob, folder, fileName);
  } catch (err) {
    return { url: null, error: formatStorageError(err) };
  }
}

/**
 * Uploads a Base64 Data URL (3D CAD model or optimized Hero video) to the
 * Supabase Storage `cadco-media` bucket and returns its public CDN URL.
 * Returns null gracefully if Supabase is unconfigured or the bucket is not yet created,
 * allowing callers to fall back to inline Data URLs without breaking existing records.
 */
export async function uploadMediaToSupabaseStorage(
  dataUrl: string,
  folder: 'models' | 'hero-models' | 'hero-videos' | 'previews',
  fileName: string
): Promise<string | null> {
  const result = await uploadMediaToSupabaseStorageDetailed(dataUrl, folder, fileName);
  return result.url;
}
