import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as OV from 'online-3d-viewer';
import { Layers, RotateCcw } from 'lucide-react';
import type { CustomCadFile } from '../../types';
import { CadcoHexMark } from '../common/CadcoHexMark';
import {
  exportOvModelToGlb,
  fetchFastGlbWithCache,
  fetchRawCadWithCache,
  getCachedGlb,
  getGlbFileName,
  getMemoryGlbSync,
  saveCachedGlb,
} from '../../utils/cadCacheService';

interface CustomCadFileViewerProps {
  cadFile: CustomCadFile;
  clean?: boolean;
  posterUrl?: string;
}

type StudioFace = 'posx' | 'negx' | 'posy' | 'negy' | 'posz' | 'negz';
type LoadPhase = 'checking' | 'downloading' | 'parsing' | 'visualizing' | 'ready' | 'error';
type LoadSource = 'memory-glb' | 'idb-glb' | 'cdn-glb' | 'raw-cad' | null;

let cachedStudioEnvUrls: string[] | null = null;

/**
 * Generates a procedural 6-face studio cubemap (offscreen data URLs)
 * to give CAD models SolidWorks-style metallic reflections without network dependencies.
 */
function getStudioEnvironmentUrls(): string[] {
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

function applyStudioToneMapping(viewer: OV.Viewer) {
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

export const CustomCadFileViewer: React.FC<CustomCadFileViewerProps> = ({
  cadFile,
  clean = false,
  posterUrl,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<OV.Viewer | null>(null);

  const [showEdges, setShowEdges] = useState(false);
  const [phase, setPhase] = useState<LoadPhase>('checking');
  const [percent, setPercent] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const handleRetry = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    let cacheTimer: ReturnType<typeof setTimeout> | null = null;

    // Reset container safely
    container.innerHTML = '';
    const canvas = document.createElement('canvas');
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    container.appendChild(canvas);

    const viewer = new OV.Viewer();
    viewer.Init(canvas);
    viewer.Resize(container.clientWidth || 1, container.clientHeight || 1);
    viewer.SetBackgroundColor(new OV.RGBAColor(0, 0, 0, 0));
    viewer.SetEdgeSettings(new OV.EdgeSettings(false, new OV.RGBColor(30, 41, 59), 25));
    viewer.SetEnvironmentMapSettings(new OV.EnvironmentSettings(getStudioEnvironmentUrls(), false));
    viewerRef.current = viewer;

    const modelLoader = new OV.ThreeModelLoader();

    // Use ResizeObserver instead of leaky global window resize listeners
    const resizeObserver = new ResizeObserver(() => {
      if (disposed || !container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w > 0 && h > 0) {
        viewer.Resize(w, h);
      }
    });
    resizeObserver.observe(container);

    const loadBufferIntoViewer = (
      buffer: ArrayBuffer,
      fileName: string,
      source: Exclude<LoadSource, null>,
      shouldCacheGlb: boolean
    ) => {
      if (disposed) return;

      const file = new File([buffer], fileName, { type: 'application/octet-stream' });
      const inputFiles = OV.InputFilesFromFileObjects([file]);
      const settings = new OV.ImportSettings();
      settings.defaultColor = new OV.RGBColor(196, 203, 212);
      settings.defaultLineColor = new OV.RGBColor(51, 65, 85);

      modelLoader.LoadModel(inputFiles, settings, {
        onLoadStart: () => {
          if (!disposed && source === 'raw-cad') {
            setPhase('parsing');
          }
        },
        onFileListProgress: () => {},
        onFileLoadProgress: () => {},
        onImportStart: () => {
          if (!disposed && source !== 'memory-glb') {
            setPhase('parsing');
          }
        },
        onVisualizationStart: () => {
          if (!disposed && source !== 'memory-glb') {
            setPhase('visualizing');
          }
        },
        onModelFinished: (importResult: { model: unknown }, threeObject: unknown) => {
          if (disposed) return;

          viewer.SetMainObject(threeObject);
          const boundingSphere = viewer.GetBoundingSphere(() => true);
          viewer.AdjustClippingPlanesToSphere(boundingSphere);
          viewer.SetUpVector(OV.Direction.Y, false);
          viewer.FitSphereToWindow(boundingSphere, false);
          applyStudioToneMapping(viewer);

          setPhase('ready');

          // Persist compiled binary .glb in background idle time so future opens skip WASM entirely
          if (shouldCacheGlb && importResult?.model) {
            const ovModel = importResult.model;
            const runCache = () => {
              if (disposed) return;
              void exportOvModelToGlb(ovModel).then((glbBuffer) => {
                if (glbBuffer && !disposed) {
                  void saveCachedGlb(cadFile, glbBuffer);
                }
              });
            };
            cacheTimer = setTimeout(() => {
              if (disposed) return;
              if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
                (
                  window as Window & {
                    requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number;
                  }
                ).requestIdleCallback(runCache, { timeout: 4000 });
              } else {
                runCache();
              }
            }, 900);
          }
        },
        onTextureLoaded: () => {
          if (!disposed) viewer.Render();
        },
        onLoadError: () => {
          if (disposed) return;
          setErrorMessage('No se pudo mostrar la vista 3D en este momento.');
          setPhase('error');
        },
      });
    };

    const runFastPath = async () => {
      setErrorMessage(null);
      setPercent(null);

      // 1. Synchronous L1 memory cache hit (< 10ms)
      const memHit = getMemoryGlbSync(cadFile);
      if (memHit) {
        setPhase('visualizing');
        loadBufferIntoViewer(memHit, getGlbFileName(cadFile.name), 'memory-glb', false);
        return;
      }

      setPhase('checking');

      // 2. Persistent L2 IndexedDB cache hit (~100-350ms, skips network & WASM)
      const idbHit = await getCachedGlb(cadFile);
      if (disposed) return;
      if (idbHit) {
        setPhase('visualizing');
        loadBufferIntoViewer(idbHit.buffer, getGlbFileName(cadFile.name), idbHit.source, false);
        return;
      }

      // 3. Pre-compiled CDN fast .glb (instant first visit for all clients)
      if (cadFile.fastGlbUrl) {
        try {
          setPhase('downloading');
          const glbBuffer = await fetchFastGlbWithCache(cadFile, (p) => {
            if (disposed) return;
            setPercent(p.percent);
          });
          if (disposed) return;
          loadBufferIntoViewer(glbBuffer, getGlbFileName(cadFile.name), 'cdn-glb', false);
          return;
        } catch {
          // Graceful fallback to original CAD file if fastGlbUrl is temporarily unavailable
        }
      }

      // 4. Fallback: stream original CAD file with real-time progress, then cache compiled GLB
      try {
        setPhase('downloading');
        const rawBuffer = await fetchRawCadWithCache(cadFile, (p) => {
          if (disposed) return;
          setPercent(p.percent);
        });
        if (disposed) return;
        const alreadyGlb = getGlbFileName(cadFile.name).toLowerCase() === cadFile.name.toLowerCase();
        if (alreadyGlb) {
          void saveCachedGlb(cadFile, rawBuffer);
        }
        loadBufferIntoViewer(rawBuffer, cadFile.name || 'modelo.step', 'raw-cad', !alreadyGlb);
      } catch {
        if (disposed) return;
        setErrorMessage('No se pudo cargar la vista 3D. Verifica tu conexión e inténtalo nuevamente.');
        setPhase('error');
      }
    };

    void runFastPath();

    return () => {
      disposed = true;
      if (cacheTimer) clearTimeout(cacheTimer);
      resizeObserver.disconnect();
      try {
        modelLoader.Destroy();
      } catch {
        // Ignore cleanup errors during rapid unmount
      }
      viewerRef.current = null;
      try {
        viewer.Destroy();
      } catch {
        // Ignore WebGL context teardown errors
      }
    };
  }, [cadFile, clean, reloadNonce]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    try {
      viewer.SetEdgeSettings(new OV.EdgeSettings(showEdges, new OV.RGBColor(30, 41, 59), 25));
    } catch {
      // Ignore if viewer not yet ready
    }
  }, [showEdges]);

  const isLoading = phase !== 'ready' && phase !== 'error';

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className="cadco-protected-media relative h-full w-full overflow-hidden rounded-xl bg-[radial-gradient(ellipse_at_50%_42%,#3a424d_0%,#1d232c_55%,#0b0e13_100%)] select-none"
    >
      {/* Subtle studio floor contact glow */}
      <div className="pointer-events-none absolute inset-x-10 bottom-4 h-10 rounded-full bg-black/45 blur-xl" />

      {/* Live WebGL Viewer Container */}
      <div
        ref={containerRef}
        className={`absolute inset-0 z-10 h-full w-full overflow-hidden transition-opacity duration-300 [&_canvas]:block [&_canvas]:!h-full [&_canvas]:!w-full ${
          phase === 'ready' ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* CADCO Branded Progressive Loading Stage (clean client-facing copy only) */}
      {isLoading && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#050505]/95 p-4">
          {posterUrl && (
            <img
              src={posterUrl}
              alt=""
              aria-hidden="true"
              draggable={false}
              className="pointer-events-none absolute inset-0 h-full w-full scale-105 object-cover opacity-20 blur-sm"
            />
          )}
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(93,184,187,0.12)_0%,rgba(5,5,5,0.9)_72%)]" />

          <div className="relative w-full max-w-[260px] rounded-2xl border border-[#5db8bb]/30 bg-[#0b0e13]/92 p-6 text-center shadow-[0_20px_50px_-15px_rgba(0,0,0,0.85)] backdrop-blur-md">
            <div className="mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-xl border border-[#5db8bb]/35 bg-[#5db8bb]/10">
              <CadcoHexMark className="h-7 w-7 animate-pulse" variant="solid" />
            </div>

            <h4 className="font-display text-sm font-semibold tracking-tight text-[#edecf2]">
              Preparando vista 3D…
            </h4>

            {/* Progress Track */}
            <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              {phase === 'downloading' && percent !== null ? (
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#5bb5b9] to-[#2dd4bf] transition-[width] duration-150 ease-out"
                  style={{ width: `${Math.max(6, percent)}%` }}
                />
              ) : (
                <div className="h-full w-2/5 animate-pulse rounded-full bg-gradient-to-r from-[#5bb5b9]/40 via-[#5db8bb] to-[#2dd4bf]" />
              )}
            </div>

            {phase === 'downloading' && percent !== null && (
              <p className="mt-2 font-mono-tech text-[11px] text-[#5db8bb]">{percent}%</p>
            )}
          </div>
        </div>
      )}

      {/* Error Recovery Overlay */}
      {phase === 'error' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#050505]/95 p-4">
          <div className="w-full max-w-xs rounded-2xl border border-white/15 bg-[#0b0e13]/95 p-6 text-center backdrop-blur-md">
            <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-[#21232f]/60">
              <CadcoHexMark className="h-6 w-6 opacity-70" variant="outline" />
            </div>
            <h4 className="font-display text-sm font-semibold text-[#edecf2]">
              Vista 3D no disponible
            </h4>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              {errorMessage || 'Verifica tu conexión e inténtalo nuevamente.'}
            </p>
            <button
              type="button"
              onClick={handleRetry}
              className="cadco-btn-primary mt-4 h-9 px-4 text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reintentar
            </button>
          </div>
        </div>
      )}

      {/* Minimal Client-Facing Edge Toggle */}
      {!clean && phase === 'ready' && (
        <button
          type="button"
          onClick={() => setShowEdges((prev) => !prev)}
          className={`absolute right-3 bottom-3 z-20 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium backdrop-blur-sm transition ${
            showEdges
              ? 'border-[#5db8bb] bg-[#5db8bb]/20 text-[#5db8bb]'
              : 'border-white/15 bg-[#050505]/75 text-[#edecf2] hover:border-[#5db8bb]/60 hover:text-[#5db8bb]'
          }`}
          title="Mostrar u ocultar aristas"
        >
          <Layers className="h-3.5 w-3.5" />
          Aristas
        </button>
      )}
    </div>
  );
};
