import React, { useEffect, useRef, useState } from 'react';
import type { CustomCadFile } from '../../types';
import { CadcoHexMark } from '../common/CadcoHexMark';
import {
  getMemoryPreviewUrlSync,
  getOrGeneratePreviewObjectUrl,
} from '../../utils/cadSnapshotGenerator';

interface CadPreviewThumbnailProps {
  cadFile: CustomCadFile;
  alt: string;
  className?: string;
  fallback: React.ReactNode;
}

/**
 * Displays a studio-lit 3D screenshot cover for a project with a CustomCadFile.
 * Uses the persisted CDN `previewImageUrl` when available (0ms, zero WebGL),
 * and otherwise generates a crisp offscreen .webp snapshot lazily when entering the viewport.
 */
export const CadPreviewThumbnail: React.FC<CadPreviewThumbnailProps> = ({
  cadFile,
  alt,
  className = '',
  fallback,
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const [generatedState, setGeneratedState] = useState<{
    key: string;
    url: string | null;
    failed: boolean;
  } | null>(null);

  const cadKey = `${cadFile.fastGlbUrl ?? cadFile.dataUrl}::${cadFile.name}`;
  const syncUrl = getMemoryPreviewUrlSync(cadFile);
  const activeState = generatedState?.key === cadKey ? generatedState : null;
  const previewUrl = cadFile.previewImageUrl ?? syncUrl ?? activeState?.url ?? null;
  const failed = !previewUrl && Boolean(activeState?.failed);

  useEffect(() => {
    if (cadFile.previewImageUrl || getMemoryPreviewUrlSync(cadFile)) {
      return;
    }

    let cancelled = false;
    let started = false;

    const triggerCapture = () => {
      if (started || cancelled) return;
      started = true;
      void getOrGeneratePreviewObjectUrl(cadFile).then((url) => {
        if (cancelled) return;
        setGeneratedState({
          key: cadKey,
          url: url ?? null,
          failed: !url,
        });
      });
    };

    const el = hostRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      triggerCapture();
      return () => {
        cancelled = true;
      };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          triggerCapture();
        }
      },
      { rootMargin: '160px' }
    );
    observer.observe(el);

    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [cadFile, cadKey]);

  if (failed && !previewUrl) {
    return <>{fallback}</>;
  }

  return (
    <div
      ref={hostRef}
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      className={`cadco-protected-media relative h-full w-full overflow-hidden bg-[radial-gradient(ellipse_at_50%_42%,#3a424d_0%,#1d232c_55%,#0b0e13_100%)] select-none ${className}`}
    >
      {previewUrl ? (
        <img
          src={previewUrl}
          alt={alt}
          loading="lazy"
          draggable={false}
          onContextMenu={(e) => e.preventDefault()}
          onDragStart={(e) => e.preventDefault()}
          onError={() => {
            if (!cadFile.previewImageUrl) {
              setGeneratedState({ key: cadKey, url: null, failed: true });
            }
          }}
          className="pointer-events-none h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#5db8bb]/30 bg-[#5db8bb]/10">
            <CadcoHexMark className="h-5 w-5 animate-pulse" variant="solid" />
          </div>
          <span className="font-mono-tech text-[10px] tracking-wide text-slate-300/80">
            Cargando vista 3D…
          </span>
        </div>
      )}
    </div>
  );
};
