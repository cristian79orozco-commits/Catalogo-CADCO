import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as OV from 'online-3d-viewer';
import { Layers, RotateCcw, Zap } from 'lucide-react';
import type { CustomCadFile } from '../../types';
import {
  exportOvModelToGlb,
  fetchFastGlbWithCache,
  fetchRawCadWithCache,
  formatMb,
  getCachedGlb,
  getGlbFileName,
  getMemoryGlbSync,
  isOcctCadFile,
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
  const [loadSource, setLoadSource] = useState<LoadSource>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const [loadedBytes, setLoadedBytes] = useState(0);
  const [totalBytes, setTotalBytes] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [showSpeedBadge, setShowSpeedBadge] = useState(false);

  const handleRetry = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    let badgeTimer: ReturnType<typeof setTimeout> | null = null;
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

          setLoadSource(source);
          setPhase('ready');

          if (source !== 'raw-cad' && !clean) {
            setShowSpeedBadge(true);
            badgeTimer = setTimeout(() => {
              if (!disposed) setShowSpeedBadge(false);
            }, 3200);
          }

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
        onLoadError: (importError: { message?: string | null }) => {
          if (disposed) return;
          setErrorMessage(
            importError?.message || 'No se pudo procesar la geometría de este archivo 3D.'
          );
          setPhase('error');
        },
      });
    };

    const runFastPath = async () => {
      setErrorMessage(null);
      setLoadedBytes(0);
      setTotalBytes(0);
      setPercent(null);
      setShowSpeedBadge(false);

      // 1. Synchronous L1 memory cache hit (< 10ms)
      const memHit = getMemoryGlbSync(cadFile);
      if (memHit) {
        setLoadSource('memory-glb');
        setPhase('visualizing');
        loadBufferIntoViewer(memHit, getGlbFileName(cadFile.name), 'memory-glb', false);
        return;
      }

      setPhase('checking');

      // 2. Persistent L2 IndexedDB cache hit (~100-350ms, skips network & WASM)
      const idbHit = await getCachedGlb(cadFile);
      if (disposed) return;
      if (idbHit) {
        setLoadSource(idbHit.source);
        setPhase('visualizing');
        loadBufferIntoViewer(idbHit.buffer, getGlbFileName(cadFile.name), idbHit.source, false);
        return;
      }

      // 3. Pre-compiled CDN fast .glb (instant first visit for all clients)
      if (cadFile.fastGlbUrl) {
        try {
          setPhase('downloading');
          setLoadSource('cdn-glb');
          const glbBuffer = await fetchFastGlbWithCache(cadFile, (p) => {
            if (disposed) return;
            setLoadedBytes(p.loadedBytes);
            setTotalBytes(p.totalBytes);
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
        setLoadSource('raw-cad');
        const rawBuffer = await fetchRawCadWithCache(cadFile, (p) => {
          if (disposed) return;
          setLoadedBytes(p.loadedBytes);
          setTotalBytes(p.totalBytes);
          setPercent(p.percent);
        });
        if (disposed) return;
        const alreadyGlb = getGlbFileName(cadFile.name).toLowerCase() === cadFile.name.toLowerCase();
        if (alreadyGlb) {
          void saveCachedGlb(cadFile, rawBuffer);
        }
        loadBufferIntoViewer(rawBuffer, cadFile.name || 'modelo.step', 'raw-cad', !alreadyGlb);
      } catch (err) {
        if (disposed) return;
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'No se pudo descargar el modelo 3D. Verifica tu conexión.'
        );
        setPhase('error');
      }
    };

    void runFastPath();

    return () => {
      disposed = true;
      if (badgeTimer) clearTimeout(badgeTimer);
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
  const isRawOcct = loadSource === 'raw-cad' && isOcctCadFile(cadFile);

  const phaseTitle =
    phase === 'checking'
      ? 'Verificando caché 3D…'
      : phase === 'downloading'
        ? loadSource === 'cdn-glb'
          ? 'Descargando modelo rápido…'
          : 'Descargando archivo CAD…'
        : phase === 'parsing'
          ? isRawOcct
            ? 'Procesando sólidos B-Rep…'
            : 'Preparando geometría 3D…'
          : 'Generando vista PBR…';

  const progressSubtitle =
    phase === 'downloading' && loadedBytes > 0
      ? totalBytes > 0
        ? `${formatMb(loadedBytes)} / ${formatMb(totalBytes)} MB${percent !== null ? ` · ${percent}%` : ''}`
        : `${formatMb(loadedBytes)} MB recibidos`
      : phase === 'parsing' && isRawOcct
        ? 'Primera carga: preparando caché local instantánea'
        : phase === 'visualizing'
          ? 'Aplicando iluminación de estudio'
          : cadFile.name;

  const speedBadgeLabel =
    loadSource === 'memory-glb' || loadSource === 'idb-glb'
      ? 'Caché instantánea'
      : loadSource === 'cdn-glb'
        ? 'GLB rápido'
        : null;

  return (
    <div className="relative h-full w-full overflow-hidden rounded-xl bg-[radial-gradient(ellipse_at_50%_42%,#3a424d_0%,#1d232c_55%,#0b0e13_100%)]">
      {/* Subtle studio floor contact glow */}
      <div className="pointer-events-none absolute inset-x-10 bottom-4 h-10 rounded-full bg-black/45 blur-xl" />

      {/* Live WebGL Viewer Container */}
      <div
        ref={containerRef}
        className={`absolute inset-0 z-10 h-full w-full overflow-hidden transition-opacity duration-300 [&_canvas]:block [&_canvas]:!h-full [&_canvas]:!w-full ${
          phase === 'ready' ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* CADCO Branded Progressive Loading Stage */}
      {isLoading && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#050608]/95 p-4">
          {posterUrl && (
            <img
              src={posterUrl}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full scale-105 object-cover opacity-25 blur-sm"
            />
          )}
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(91,181,185,0.12)_0%,rgba(5,6,8,0.88)_72%)]" />

          <div className="relative w-full max-w-xs rounded-2xl border border-[#5bb5b9]/25 bg-[#0b0e13]/90 p-5 text-center shadow-[0_20px_50px_-15px_rgba(0,0,0,0.8)] backdrop-blur-md">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-[#5bb5b9]/35 bg-[#5bb5b9]/10">
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-[#5bb5b9]/25 border-t-[#5bb5b9]" />
            </div>

            <h4 className="font-display text-sm font-semibold text-white">{phaseTitle}</h4>
            <p className="mt-1 truncate font-mono-tech text-[11px] text-[#5bb5b9]">
              {progressSubtitle}
            </p>

            {/* Progress Track */}
            <div className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              {phase === 'downloading' && percent !== null ? (
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#5bb5b9] to-[#2dd4bf] transition-[width] duration-150 ease-out"
                  style={{ width: `${Math.max(4, percent)}%` }}
                />
              ) : (
                <div className="h-full w-1/3 animate-pulse rounded-full bg-gradient-to-r from-[#5bb5b9]/40 via-[#5bb5b9] to-[#2dd4bf]" />
              )}
            </div>

            <p className="mt-2.5 text-[10px] text-slate-400">
              {cadFile.name}
            </p>
          </div>
        </div>
      )}

      {/* Error Recovery Overlay */}
      {phase === 'error' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#050608]/95 p-4">
          <div className="w-full max-w-xs rounded-2xl border border-white/15 bg-[#0b0e13]/95 p-5 text-center backdrop-blur-md">
            <h4 className="font-display text-sm font-semibold text-white">
              Error al cargar el modelo 3D
            </h4>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              {errorMessage || 'Verifica tu conexión e intenta nuevamente.'}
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

      {/* Transient Speed Cache Indicator */}
      {!clean && phase === 'ready' && showSpeedBadge && speedBadgeLabel && (
        <div className="pointer-events-none absolute top-3 right-3 z-20 inline-flex items-center gap-1 rounded-full border border-[#5bb5b9]/35 bg-black/75 px-2.5 py-1 font-mono-tech text-[10px] text-[#2dd4bf] backdrop-blur-sm">
          <Zap className="h-3 w-3" />
          <span>{speedBadgeLabel}</span>
        </div>
      )}

      {/* Bottom Controls */}
      {!clean && phase === 'ready' && (
        <>
          <div className="pointer-events-none absolute bottom-3 left-3 z-20 max-w-[65%] truncate rounded-lg border border-white/15 bg-black/75 px-3 py-1 font-mono-tech text-[11px] text-[#5bb5b9] backdrop-blur-sm">
            Archivo 3D: {cadFile.name}
          </div>

          <button
            type="button"
            onClick={() => setShowEdges((prev) => !prev)}
            className={`absolute right-3 bottom-3 z-20 inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium backdrop-blur-sm transition ${
              showEdges
                ? 'border-[#5bb5b9] bg-[#5bb5b9]/20 text-[#5bb5b9]'
                : 'border-white/15 bg-black/70 text-slate-200 hover:border-[#5bb5b9]/60 hover:text-white'
            }`}
            title="Mostrar u ocultar aristas CAD"
          >
            <Layers className="h-3.5 w-3.5" />
            Aristas
          </button>
        </>
      )}
    </div>
  );
};
