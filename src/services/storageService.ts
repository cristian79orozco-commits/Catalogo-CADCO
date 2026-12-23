import { supabase } from '../lib/supabase';

const STORAGE_BUCKET = 'cadco-media';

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
    .toLowerCase();
}

function getContentTypeForFile(fileName: string, fallbackType: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'glb') return 'model/gltf-binary';
  if (ext === 'gltf') return 'model/gltf+json';
  if (ext === 'step' || ext === 'stp') return 'application/step';
  if (ext === 'stl') return 'model/stl';
  if (ext === 'obj') return 'text/plain;charset=utf-8';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  return fallbackType || 'application/octet-stream';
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
  if (!supabase) return null;

  try {
    const safeName = sanitizeFileName(fileName || 'asset');
    const path = `${folder}/${Date.now()}-${safeName}`;
    const contentType = getContentTypeForFile(safeName, blob.type);

    const { error: uploadError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(path, blob, {
        contentType,
        cacheControl: '31536000',
        upsert: true,
      });

    if (uploadError) {
      return null;
    }

    const { data } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(path);
    return data?.publicUrl ?? null;
  } catch {
    return null;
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
  if (!supabase || !dataUrl.startsWith('data:')) {
    return null;
  }

  try {
    const blob = dataUrlToBlob(dataUrl);
    return await uploadBlobToSupabaseStorage(blob, folder, fileName);
  } catch {
    return null;
  }
}
