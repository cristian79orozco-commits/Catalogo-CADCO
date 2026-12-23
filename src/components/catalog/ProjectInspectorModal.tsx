import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Box,
  Check,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Layers,
  Link2,
  MessageCircle,
  MessageSquare,
  RotateCw,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import type { CatalogProject } from '../../types';
import { useCatalogStore } from '../../store/useCatalogStore';
import { buildProjectQuoteMessage, buildWhatsAppUrl } from '../../utils/whatsapp';
import { R3FCadViewer } from '../viewers/R3FCadViewer';
import { CustomCadFileViewer } from '../viewers/CustomCadFileViewer';
import { ZoomableTechnicalStage } from '../gallery/ZoomableTechnicalStage';

interface ProjectInspectorModalProps {
  project: CatalogProject;
  onClose: () => void;
}

export const ProjectInspectorModal: React.FC<ProjectInspectorModalProps> = ({ project, onClose }) => {
  const isExploded = useCatalogStore((s) => s.isExploded);
  const toggleExploded = useCatalogStore((s) => s.toggleExploded);
  const isWireframe = useCatalogStore((s) => s.isWireframe);
  const toggleWireframe = useCatalogStore((s) => s.toggleWireframe);
  const autoRotate = useCatalogStore((s) => s.autoRotate);
  const toggleAutoRotate = useCatalogStore((s) => s.toggleAutoRotate);
  const activePhotoIndex = useCatalogStore((s) => s.activePhotoIndex);
  const setActivePhotoIndex = useCatalogStore((s) => s.setActivePhotoIndex);
  const copiedProjectId = useCatalogStore((s) => s.copiedProjectId);
  const markLinkCopied = useCatalogStore((s) => s.markLinkCopied);
  const setActiveView = useCatalogStore((s) => s.setActiveView);
  const brandName = useCatalogStore((s) => s.brandConfig.brandName);
  const whatsappNumber = useCatalogStore((s) => s.brandConfig.whatsappNumber);

  const projectShareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?proyecto=${encodeURIComponent(project.id)}`
      : undefined;
  const projectWhatsappUrl = buildWhatsAppUrl(
    whatsappNumber,
    buildProjectQuoteMessage(brandName, project, projectShareUrl)
  );

  const [viewMode, setViewMode] = useState<'3d' | 'photos'>(
    activePhotoIndex > 0 ? 'photos' : '3d'
  );
  const [hasMounted3D, setHasMounted3D] = useState(activePhotoIndex === 0);

  const coverPosterUrl = project.photos[0]?.imageDataUrl;
  const currentPhoto = project.photos[activePhotoIndex] ?? project.photos[0];
  const isCopied = copiedProjectId === project.id;

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight' && viewMode === 'photos' && project.photos.length > 0) {
        setActivePhotoIndex((activePhotoIndex + 1) % project.photos.length);
      } else if (e.key === 'ArrowLeft' && viewMode === 'photos' && project.photos.length > 0) {
        setActivePhotoIndex((activePhotoIndex - 1 + project.photos.length) % project.photos.length);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activePhotoIndex, onClose, project.photos.length, setActivePhotoIndex, viewMode]);

  const handleCopyShareLink = async () => {
    const url = new URL(window.location.href);
    url.searchParams.set('proyecto', project.id);
    try {
      await navigator.clipboard.writeText(url.toString());
    } catch {
      // Clipboard fallback
    }
    markLinkCopied(project.id);
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/85 p-2 backdrop-blur-md sm:p-5">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="flex max-h-[92dvh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[#5db8bb]/30 bg-[#0b0e13] shadow-2xl"
      >
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#070a0f]/80 px-4 py-3.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="shrink-0 rounded-md border border-[#5db8bb]/40 bg-[#5db8bb]/10 px-2.5 py-1 font-mono-tech text-xs font-semibold text-[#5db8bb]">
              {project.code}
            </span>
            <div className="min-w-0">
              <h2 className="truncate font-display text-base font-bold text-[#edecf2] sm:text-xl">
                {project.title}
              </h2>
              <p className="truncate text-xs text-slate-400">{project.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyShareLink}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#edecf2] transition hover:border-[#5db8bb]/55 hover:text-[#5db8bb]"
            >
              {isCopied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="text-emerald-400">Enlace Copiado</span>
                </>
              ) : (
                <>
                  <Share2 className="h-3.5 w-3.5 text-[#5db8bb]" />
                  <span>Compartir</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar inspección"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 text-slate-400 transition hover:border-white/30 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Main Content Split */}
        <div className="grid flex-1 overflow-y-auto lg:grid-cols-12">
          {/* Left: Interactive 3D + Quick Photo Viewer */}
          <div className="flex flex-col border-b border-white/10 bg-[#070a0f] lg:col-span-7 lg:border-r lg:border-b-0">
            {/* Mode Switcher Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
              <div className="grid w-full grid-cols-2 rounded-lg border border-white/10 bg-[#0b0e13] p-0.5 sm:inline-flex sm:w-auto">
                <button
                  type="button"
                  onClick={() => {
                    setHasMounted3D(true);
                    setViewMode('3d');
                  }}
                  className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                    viewMode === '3d'
                      ? 'bg-[#5db8bb] text-slate-950'
                      : 'text-slate-400 hover:text-[#edecf2]'
                  }`}
                >
                  <Box className="h-3.5 w-3.5 shrink-0" />
                  <span>Vista 3D</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('photos')}
                  className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                    viewMode === 'photos'
                      ? 'bg-[#5db8bb] text-slate-950'
                      : 'text-slate-400 hover:text-[#edecf2]'
                  }`}
                >
                  <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                  <span>Planos ({project.photos.length})</span>
                </button>
              </div>
            </div>

            {/* Viewport */}
            <div className="relative h-[340px] sm:h-[430px] lg:flex-1">
              {/* Keep 3D viewer mounted once opened for instant 0ms tab switching */}
              {hasMounted3D && (
                <div
                  className={
                    viewMode === '3d'
                      ? 'relative h-full w-full'
                      : 'pointer-events-none invisible absolute inset-0 h-full w-full'
                  }
                  aria-hidden={viewMode !== '3d'}
                >
                  {project.customCadFile ? (
                    <CustomCadFileViewer
                      cadFile={project.customCadFile}
                      posterUrl={coverPosterUrl}
                    />
                  ) : (
                    <>
                      <R3FCadViewer
                        modelType={project.modelType}
                        exploded={isExploded}
                        wireframe={isWireframe}
                        autoRotate={autoRotate}
                      />

                      {/* 3D Toolbar Overlay */}
                      <div className="absolute right-3 bottom-3 flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={toggleExploded}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium backdrop-blur-md transition ${
                            isExploded
                              ? 'border-[#5bb5b9] bg-[#5bb5b9] text-slate-950'
                              : 'border-white/15 bg-black/70 text-slate-200 hover:border-[#5bb5b9]/50'
                          }`}
                        >
                          <Layers className="h-3.5 w-3.5" />
                          Vista Explosionada
                        </button>
                        <button
                          type="button"
                          onClick={toggleWireframe}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium backdrop-blur-md transition ${
                            isWireframe
                              ? 'border-[#5bb5b9] bg-[#5bb5b9] text-slate-950'
                              : 'border-white/15 bg-black/70 text-slate-200 hover:border-[#5bb5b9]/50'
                          }`}
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          Malla
                        </button>
                        <button
                          type="button"
                          onClick={toggleAutoRotate}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium backdrop-blur-md transition ${
                            autoRotate
                              ? 'border-[#5bb5b9]/60 bg-[#5bb5b9]/20 text-[#5bb5b9]'
                              : 'border-white/15 bg-black/70 text-slate-200 hover:border-[#5bb5b9]/50'
                          }`}
                        >
                          <RotateCw className="h-3.5 w-3.5" />
                          Rotar
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {viewMode === 'photos' && (
                currentPhoto ? (
                <div className="relative flex h-full w-full flex-col">
                  <div className="relative flex-1 overflow-hidden p-3">
                    <ZoomableTechnicalStage
                      key={currentPhoto.id}
                      modelType={project.modelType}
                      photo={currentPhoto}
                      projectCode={project.code}
                      className="rounded-xl border border-white/10"
                    />
                    {project.photos.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setActivePhotoIndex(
                              (activePhotoIndex - 1 + project.photos.length) % project.photos.length
                            )
                          }
                          aria-label="Vista anterior"
                          className="absolute left-5 top-1/2 z-20 -translate-y-1/2 rounded-full border border-white/15 bg-[#050505]/80 p-2 text-[#edecf2] backdrop-blur-md transition hover:border-[#5db8bb] hover:text-[#5db8bb]"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setActivePhotoIndex((activePhotoIndex + 1) % project.photos.length)
                          }
                          aria-label="Siguiente vista"
                          className="absolute right-5 top-1/2 z-20 -translate-y-1/2 rounded-full border border-white/15 bg-[#050505]/80 p-2 text-[#edecf2] backdrop-blur-md transition hover:border-[#5db8bb] hover:text-[#5db8bb]"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </div>

                  {/* Thumbnail Strip */}
                  <div className="flex items-center gap-2 overflow-x-auto border-t border-white/10 bg-[#0b0e13] px-4 py-2.5">
                    {project.photos.map((photo, idx) => (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() => setActivePhotoIndex(idx)}
                        className={`min-w-[140px] flex-1 rounded-lg border px-2.5 py-2 text-left transition ${
                          idx === activePhotoIndex
                            ? 'border-[#5bb5b9] bg-[#5bb5b9]/10'
                            : 'border-white/10 bg-white/5 hover:border-white/25'
                        }`}
                      >
                        <div className="font-mono-tech text-[10px] text-[#5bb5b9]">
                          {photo.drawingCode}
                        </div>
                        <div className="truncate text-xs font-medium text-slate-200">
                          {photo.title}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-slate-400">
                  Sin imágenes cargadas.
                </div>
                )
              )}
            </div>
          </div>

          {/* Right: Technical Description & Specs */}
          <div className="flex flex-col justify-between p-5 lg:col-span-5">
            <div className="space-y-5">
              <div>
                <h4 className="text-xs font-semibold tracking-wider text-[#5bb5b9] uppercase">
                  Descripción del Trabajo
                </h4>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
                  {project.description}
                </p>
              </div>

              <div>
                <h4 className="mb-2.5 text-xs font-semibold tracking-wider text-[#5bb5b9] uppercase">
                  Ficha Técnica
                </h4>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {[
                    ['Material', project.specs.material],
                    ['Tolerancia', project.specs.tolerancia],
                    ['Software CAD', project.specs.software],
                    ['Normativa', project.specs.norma],
                    ['Proceso de Manufactura', project.specs.proceso],
                    ['Tiempo de Entrega', project.specs.tiempoEntrega],
                  ]
                    .filter(([, val]) => Boolean(val?.trim()))
                    .map(([label, val]) => (
                      <div
                        key={label}
                        className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2"
                      >
                        <div className="text-[10px] font-medium tracking-wide text-slate-400 uppercase">
                          {label}
                        </div>
                        <div className="mt-0.5 font-mono-tech text-xs font-medium text-slate-100">
                          {val}
                        </div>
                      </div>
                    ))}
                </div>
              </div>

              {project.solidworksModules.length > 0 && (
                <div>
                  <h4 className="mb-2 text-xs font-semibold tracking-wider text-[#5bb5b9] uppercase">
                    Especialidades Aplicadas
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {project.solidworksModules.map((mod) => (
                      <span
                        key={mod}
                        className="rounded-md border border-[#5bb5b9]/30 bg-[#5bb5b9]/10 px-2.5 py-1 font-mono-tech text-[11px] text-[#5bb5b9]"
                      >
                        {mod}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-6 flex flex-wrap gap-2.5 border-t border-white/10 pt-4">
              {projectWhatsappUrl && (
                <a
                  href={projectWhatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#5bb5b9] px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-[#4ea5a9]"
                >
                  <MessageCircle className="h-4 w-4" />
                  Cotizar por WhatsApp
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  setActiveView('contact');
                  onClose();
                }}
                className={
                  projectWhatsappUrl
                    ? 'inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:border-[#5bb5b9]/50'
                    : 'inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#5bb5b9] px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-[#4ea5a9]'
                }
              >
                <MessageSquare className="h-4 w-4" />
                Consultar Proyecto Similar
              </button>
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:border-[#5bb5b9]/50"
              >
                <Link2 className="h-4 w-4 text-[#5bb5b9]" />
                {isCopied ? '¡Copiado!' : 'Copiar URL'}
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
