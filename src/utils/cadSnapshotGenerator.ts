import * as OV from 'online-3d-viewer';
import type { CustomCadFile } from '../types';
import {
  fetchFastGlbWithCache,
  fetchRawCadWithCache,
  getCadCacheKey,
  getCachedGlb,
  getGlbFileName,
  getMemoryGlbSync,
} from './cadCacheService';

type StudioFace = 'posx' | 'negx' | 'posy' | 'negy' | 'posz' | 'negz';

interface ThreeLikeMaterial {
  isMaterial?: boolean;
  metalness?: number;
  roughness?: number;
  roughnessMap?: unknown;
  metalnessMap?: unknown;
  envMapIntensity?: number;
  needsUpdate?: boolean;
}

interface ThreeLikeObject {
  isMesh?: boolean;
  material?: ThreeLikeMaterial | ThreeLikeMaterial[];
  traverse?: (cb: (obj: ThreeLikeObject) => void) => void;
}

const PREVIEW_WIDTH = 960;
const PREVIEW_HEIGHT = 600;
const PREVIEW_QUALITY = 0.86;

let cachedStudioEnvUrls: string[] | null = null;

// In-memory cache of generated preview object URLs (for instant zero-WebGL re-renders)
const memoryPreviewUrlCache = new Map<string, string>();
const inflightPreviewPromises = new Map<string, Promise<string | null>>();

// Strict FIFO queue (max 1 offscreen WebGL context at a time to protect mobile GPUs)
let queueTail: Promise<void> = Promise.resolve();

/**
 * Generates a procedural 6-face studio cubemap (offscreen data URLs)
 * to give CAD models SolidWorks-style metallic reflections without network dependencies.
 */
export function getStudioEnvironmentUrls(): string[] {
  if (cachedStudioEnvUrls) return cachedStudioEnvUrls;

  const size = 256;
  const faces: StudioFace[] = ['posx', 'negx', 'posy', 'negy', 'posz', 'negz'];

  cachedStudioEnvUrls = faces.map((face) => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    if (face === 'posy') {
      const grad = ctx.createRadialGradient(
        size * 0.5,
        size * 0.5,
        size * 0.08,
        size * 0.5,
        size * 0.5,
        size * 0.72
      );
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.45, '#eef2f7');
      grad.addColorStop(1, '#b8c3d1');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    } else if (face === 'negy') {
      const grad = ctx.createRadialGradient(
        size * 0.5,
        size * 0.5,
        size * 0.05,
        size * 0.5,
        size * 0.5,
        size * 0.75
      );
      grad.addColorStop(0, '#6a7482');
      grad.addColorStop(1, '#363d47');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, size);
      grad.addColorStop(0, '#c8d2df');
      grad.addColorStop(0.28, '#f8fafc');
      grad.addColorStop(0.48, '#9aa5b4');
      grad.addColorStop(0.55, '#667180');
      grad.addColorStop(1, '#3c434e');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      if (face === 'posx' || face === 'posz') {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.fillRect(size * 0.18, size * 0.12, size * 0.28, size * 0.26);
      }
    }

    return canvas.toDataURL('image/png');
  });

  return cachedStudioEnvUrls;
}

function enhancePbrStudioMaterials(scene: ThreeLikeObject | undefined) {
  if (!scene?.traverse) return;

  scene.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];

    for (const mat of materials) {
      if (!mat || !mat.isMaterial) continue;

      if (typeof mat.envMapIntensity === 'number') {
        mat.envMapIntensity = 1.3;
      }

      const hasPbrMaps = Boolean(mat.roughnessMap || mat.metalnessMap);
      if (!hasPbrMaps && mat.metalness === 0 && mat.roughness === 1) {
        mat.metalness = 0.62;
        mat.roughness = 0.28;
      } else if (!hasPbrMaps && typeof mat.roughness === 'number' && mat.roughness > 0.85) {
        mat.roughness = 0.36;
      }

      mat.needsUpdate = true;
    }
  });
}

export function applyStudioToneMapping(viewer: OV.Viewer) {
  try {
    const internal = viewer as unknown as {
      renderer?: { toneMapping?: number; toneMappingExposure?: number };
      scene?: ThreeLikeObject;
      Render?: () => void;
    };
    if (internal.renderer) {
      internal.renderer.toneMapping = 4; // ACESFilmicToneMapping
      internal.renderer.toneMappingExposure = 1.1;
    }
    enhancePbrStudioMaterials(internal.scene);
    internal.Render?.();
  } catch {
    // Keep default render if internal viewer hooks are unavailable
  }
}

export function getPreviewFileName(originalName: string): string {
  const base = (originalName || 'modelo-cad')
    .replace(/\.[^.]+$/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
  return `${base || 'modelo-cad'}-preview.webp`;
}

/**
 * Composites an active online-3d-viewer WebGL frame onto a CADCO Obsidian Studio
 * 16:10 canvas and exports it as an optimized .webp Blob.
 */
export async function compositeViewerToWebpBlob(
  viewer: OV.Viewer,
  width = PREVIEW_WIDTH,
  height = PREVIEW_HEIGHT,
  quality = PREVIEW_QUALITY
): Promise<Blob | null> {
  try {
    const internal = viewer as unknown as {
      renderer?: { domElement?: HTMLCanvasElement };
      Render?: () => void;
    };
    const glCanvas = internal.renderer?.domElement;
    if (!glCanvas || glCanvas.width === 0 || glCanvas.height === 0) {
      return null;
    }

    // Force synchronous render right before reading pixels (works even without preserveDrawingBuffer)
    internal.Render?.();

    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    const ctx = out.getContext('2d');
    if (!ctx) return null;

    // CADCO Obsidian Studio background gradient (matches CustomCadFileViewer 1:1)
    ctx.fillStyle = '#0b0e13';
    ctx.fillRect(0, 0, width, height);

    const bgGrad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.42,
      width * 0.04,
      width * 0.5,
      height * 0.48,
      width * 0.65
    );
    bgGrad.addColorStop(0, '#3a424d');
    bgGrad.addColorStop(0.55, '#1d232c');
    bgGrad.addColorStop(1, '#0b0e13');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Subtle CADCO teal ambient rim glow
    const tealGlow = ctx.createRadialGradient(
      width * 0.5,
      height * 0.45,
      width * 0.05,
      width * 0.5,
      height * 0.45,
      width * 0.45
    );
    tealGlow.addColorStop(0, 'rgba(91, 181, 185, 0.09)');
    tealGlow.addColorStop(1, 'rgba(91, 181, 185, 0)');
    ctx.fillStyle = tealGlow;
    ctx.fillRect(0, 0, width, height);

    // Subtle contact floor shadow
    const shadowGrad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.84,
      width * 0.02,
      width * 0.5,
      height * 0.84,
      width * 0.34
    );
    shadowGrad.addColorStop(0, 'rgba(0, 0, 0, 0.45)');
    shadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = shadowGrad;
    ctx.fillRect(0, height * 0.68, width, height * 0.32);

    // Draw WebGL frame proportionally centered with slight breathing margin
    const srcRatio = glCanvas.width / glCanvas.height;
    const dstRatio = width / height;
    const padFactor = 0.94;
    let drawW = width * padFactor;
    let drawH = height * padFactor;
    if (srcRatio > dstRatio) {
      drawH = drawW / srcRatio;
    } else {
      drawW = drawH * srcRatio;
    }
    const drawX = (width - drawW) / 2;
    const drawY = (height - drawH) / 2;

    ctx.drawImage(glCanvas, drawX, drawY, drawW, drawH);

    return await new Promise<Blob | null>((resolve) => {
      out.toBlob((blob) => resolve(blob), 'image/webp', quality);
    });
  } catch {
    return null;
  }
}

async function resolveCadBufferForPreview(
  cadFile: CustomCadFile,
  onStage?: (stage: string) => void
): Promise<{ buffer: ArrayBuffer; fileName: string } | null> {
  const memHit = getMemoryGlbSync(cadFile);
  if (memHit) {
    return { buffer: memHit, fileName: getGlbFileName(cadFile.name) };
  }

  const idbHit = await getCachedGlb(cadFile);
  if (idbHit) {
    return { buffer: idbHit.buffer, fileName: getGlbFileName(cadFile.name) };
  }

  if (cadFile.fastGlbUrl) {
    try {
      onStage?.('Descargando modelo 3D rápido…');
      const glbBuffer = await fetchFastGlbWithCache(cadFile);
      return { buffer: glbBuffer, fileName: getGlbFileName(cadFile.name) };
    } catch {
      // Fallback to raw CAD file below
    }
  }

  try {
    onStage?.('Descargando archivo CAD…');
    const rawBuffer = await fetchRawCadWithCache(cadFile);
    return { buffer: rawBuffer, fileName: cadFile.name || 'modelo.step' };
  } catch {
    return null;
  }
}

async function renderOffscreenPreviewBlob(
  cadFile: CustomCadFile,
  onStage?: (stage: string) => void
): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;

  const resolved = await resolveCadBufferForPreview(cadFile, onStage);
  if (!resolved) return null;

  onStage?.('Renderizando vista previa 3D…');

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-10000px';
  host.style.top = '0';
  host.style.width = `${PREVIEW_WIDTH}px`;
  host.style.height = `${PREVIEW_HEIGHT}px`;
  host.style.pointerEvents = 'none';
  host.style.opacity = '0';
  host.setAttribute('aria-hidden', 'true');

  const canvas = document.createElement('canvas');
  canvas.style.display = 'block';
  canvas.style.width = `${PREVIEW_WIDTH}px`;
  canvas.style.height = `${PREVIEW_HEIGHT}px`;
  host.appendChild(canvas);
  document.body.appendChild(host);

  let viewer: OV.Viewer | null = null;
  let modelLoader: OV.ThreeModelLoader | null = null;

  try {
    viewer = new OV.Viewer();
    viewer.Init(canvas);
    viewer.Resize(PREVIEW_WIDTH, PREVIEW_HEIGHT);
    viewer.SetBackgroundColor(new OV.RGBAColor(0, 0, 0, 0));
    viewer.SetEdgeSettings(new OV.EdgeSettings(false, new OV.RGBColor(30, 41, 59), 25));
    viewer.SetEnvironmentMapSettings(new OV.EnvironmentSettings(getStudioEnvironmentUrls(), false));

    modelLoader = new OV.ThreeModelLoader();
    const file = new File([resolved.buffer], resolved.fileName, {
      type: 'application/octet-stream',
    });
    const inputFiles = OV.InputFilesFromFileObjects([file]);
    const settings = new OV.ImportSettings();
    settings.defaultColor = new OV.RGBColor(196, 203, 212);
    settings.defaultLineColor = new OV.RGBColor(51, 65, 85);

    const activeViewer = viewer;
    const blob = await new Promise<Blob | null>((resolve) => {
      let settled = false;
      const done = (val: Blob | null) => {
        if (settled) return;
        settled = true;
        resolve(val);
      };

      const timeout = setTimeout(() => done(null), 30000);

      modelLoader!.LoadModel(inputFiles, settings, {
        onLoadStart: () => {},
        onFileListProgress: () => {},
        onFileLoadProgress: () => {},
        onImportStart: () => {},
        onVisualizationStart: () => {},
        onModelFinished: (_importResult: unknown, threeObject: unknown) => {
          try {
            activeViewer.SetMainObject(threeObject);
            const boundingSphere = activeViewer.GetBoundingSphere(() => true);
            activeViewer.AdjustClippingPlanesToSphere(boundingSphere);
            activeViewer.SetUpVector(OV.Direction.Y, false);
            activeViewer.FitSphereToWindow(boundingSphere, false);
            applyStudioToneMapping(activeViewer);
            // Allow one animation frame so env map textures bind cleanly
            requestAnimationFrame(() => {
              void compositeViewerToWebpBlob(
                activeViewer,
                PREVIEW_WIDTH,
                PREVIEW_HEIGHT,
                PREVIEW_QUALITY
              ).then((result) => {
                clearTimeout(timeout);
                done(result);
              });
            });
          } catch {
            clearTimeout(timeout);
            done(null);
          }
        },
        onTextureLoaded: () => {
          try {
            activeViewer.Render();
          } catch {
            // Ignore
          }
        },
        onLoadError: () => {
          clearTimeout(timeout);
          done(null);
        },
      });
    });

    return blob;
  } catch {
    return null;
  } finally {
    try {
      modelLoader?.Destroy();
    } catch {
      // Ignore cleanup errors
    }
    try {
      viewer?.Destroy();
    } catch {
      // Ignore WebGL teardown errors
    }
    host.remove();
  }
}

/**
 * Generates a studio-lit 16:10 .webp preview screenshot of any CustomCadFile.
 * Runs through a strict single-context FIFO queue so mobile GPUs never run out of WebGL contexts.
 */
export function captureCadFilePreviewBlob(
  cadFile: CustomCadFile,
  onStage?: (stage: string) => void
): Promise<Blob | null> {
  return new Promise<Blob | null>((resolve) => {
    queueTail = queueTail
      .then(async () => {
        const result = await renderOffscreenPreviewBlob(cadFile, onStage);
        resolve(result);
      })
      .catch(() => {
        resolve(null);
      });
  });
}

export function getMemoryPreviewUrlSync(cadFile?: CustomCadFile): string | null {
  if (!cadFile) return null;
  if (cadFile.previewImageUrl) return cadFile.previewImageUrl;
  return memoryPreviewUrlCache.get(getCadCacheKey(cadFile)) ?? null;
}

/**
 * Lazily generates and caches an in-memory object URL screenshot of a 3D CAD model
 * when no permanent `previewImageUrl` has been stored yet.
 */
export function getOrGeneratePreviewObjectUrl(cadFile: CustomCadFile): Promise<string | null> {
  if (cadFile.previewImageUrl) {
    return Promise.resolve(cadFile.previewImageUrl);
  }
  const key = getCadCacheKey(cadFile);
  const cached = memoryPreviewUrlCache.get(key);
  if (cached) {
    return Promise.resolve(cached);
  }
  const inflight = inflightPreviewPromises.get(key);
  if (inflight) {
    return inflight;
  }

  const promise = captureCadFilePreviewBlob(cadFile)
    .then((blob) => {
      if (!blob) return null;
      const url = URL.createObjectURL(blob);
      memoryPreviewUrlCache.set(key, url);
      return url;
    })
    .finally(() => {
      inflightPreviewPromises.delete(key);
    });

  inflightPreviewPromises.set(key, promise);
  return promise;
}
