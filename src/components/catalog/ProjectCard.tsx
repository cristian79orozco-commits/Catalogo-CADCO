import React from 'react';
import { Box, Check, Image as ImageIcon, Share2 } from 'lucide-react';
import type { CatalogProject } from '../../types';
import { TechnicalVisual } from '../gallery/TechnicalVisual';
import { CadPreviewThumbnail } from '../gallery/CadPreviewThumbnail';
import { prefetchCadModel } from '../../utils/cadCacheService';

interface ProjectCardProps {
  project: CatalogProject;
  isCopied: boolean;
  onOpen3D: (projectId: string) => void;
  onOpenPhoto: (projectId: string, photoIndex: number) => void;
  onCopyLink: (projectId: string) => void;
}

export const ProjectCard: React.FC<ProjectCardProps> = React.memo(
  ({ project, isCopied, onOpen3D, onOpenPhoto, onCopyLink }) => {
    const coverPhoto = project.photos[0];
    const firstBlueprintIndex = Math.max(
      0,
      project.photos.findIndex((p) => p.kind === 'blueprint')
    );

    const handleOpenFullProject = () => {
      onOpen3D(project.id);
    };

    const handleCardKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleOpenFullProject();
      }
    };

    const handlePrefetch = () => {
      prefetchCadModel(project.customCadFile);
    };

    return (
      <article
        role="button"
        tabIndex={0}
        onClick={handleOpenFullProject}
        onKeyDown={handleCardKeyDown}
        onMouseEnter={handlePrefetch}
        onFocus={handlePrefetch}
        aria-label={`Abrir visualización completa de ${project.title}`}
        className="cadco-card group flex h-full cursor-pointer flex-col overflow-hidden text-left hover:-translate-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5db8bb]"
      >
        {/* Visual Preview Area */}
        <div
          onContextMenu={(e) => e.preventDefault()}
          className="cadco-protected-media relative aspect-[16/10] w-full overflow-hidden border-b border-white/10 bg-[#070a0f]"
        >
          {project.customCadFile ? (
            <CadPreviewThumbnail
              cadFile={project.customCadFile}
              alt={`Vista 3D de ${project.title}`}
              className="transition duration-500 group-hover:scale-[1.03]"
              fallback={
                <TechnicalVisual
                  modelType={project.modelType}
                  photo={coverPhoto}
                  projectCode={project.code}
                  showOverlayBadge={false}
                  showWatermark={coverPhoto?.kind === 'blueprint'}
                  className="transition duration-500 group-hover:scale-[1.03]"
                />
              }
            />
          ) : (
            <TechnicalVisual
              modelType={project.modelType}
              photo={coverPhoto}
              projectCode={project.code}
              showOverlayBadge={false}
              showWatermark={coverPhoto?.kind === 'blueprint'}
              className="transition duration-500 group-hover:scale-[1.03]"
            />
          )}

          {/* Subtle bottom scrim for button contrast */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#050505]/85 via-[#050505]/35 to-transparent" />

          {/* Top Badges */}
          <div className="absolute left-3 top-3 z-20 flex items-center gap-1.5">
            <span className="rounded-md border border-[#5db8bb]/40 bg-[#050505]/80 px-2 py-0.5 font-mono-tech text-[11px] font-semibold text-[#5db8bb] backdrop-blur-sm">
              {project.code}
            </span>
            {project.featured && (
              <span className="rounded-md bg-[#5db8bb] px-2 py-0.5 text-[10px] font-bold tracking-wide text-slate-950 uppercase">
                Destacado
              </span>
            )}
          </div>

          {/* Quick Share Link Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCopyLink(project.id);
            }}
            title="Copiar enlace del proyecto"
            className="absolute right-3 top-3 z-20 inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#050505]/80 px-2.5 py-1 text-[11px] font-medium text-[#edecf2] backdrop-blur-sm transition hover:border-[#5db8bb] hover:text-[#5db8bb]"
          >
            {isCopied ? (
              <>
                <Check className="h-3 w-3 text-emerald-400" />
                <span className="text-emerald-400">Copiado</span>
              </>
            ) : (
              <>
                <Share2 className="h-3 w-3" />
                <span>Compartir</span>
              </>
            )}
          </button>

          {/* Symmetrical Bottom Quick Action Overlay */}
          <div className="absolute inset-x-3 bottom-3 z-20 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpen3D(project.id);
              }}
              className="cadco-btn-primary h-9 w-full min-w-0 rounded-lg px-3 text-xs whitespace-nowrap"
            >
              <Box className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Ver 3D</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenPhoto(project.id, firstBlueprintIndex);
              }}
              className="cadco-btn-secondary h-9 w-full min-w-0 rounded-lg px-3 text-xs whitespace-nowrap"
            >
              <ImageIcon className="h-3.5 w-3.5 shrink-0 text-[#5db8bb]" />
              <span className="truncate">Planos ({project.photos.length})</span>
            </button>
          </div>
        </div>

        {/* Card Content */}
        <div className="flex flex-1 flex-col justify-between p-5">
          <div>
            <h3 className="font-display text-lg font-bold leading-snug text-[#edecf2] transition group-hover:text-[#5db8bb]">
              {project.title}
            </h3>
            <p className="mt-1 text-xs font-medium text-slate-400">{project.subtitle}</p>
            <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-slate-300">
              {project.quickSummary}
            </p>
          </div>

          <div className="mt-5 space-y-3 border-t border-white/10 pt-3.5">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="min-w-0">
                <span className="block text-[10px] tracking-wider text-slate-500 uppercase">
                  Software
                </span>
                <span className="block truncate font-mono-tech text-[11px] text-[#edecf2]">
                  {project.specs.software.split('+')[0].trim()}
                </span>
              </div>
              <div className="min-w-0">
                <span className="block text-[10px] tracking-wider text-slate-500 uppercase">
                  Normativa
                </span>
                <span className="block truncate font-mono-tech text-[11px] text-[#5db8bb]">
                  {project.specs.norma.split('/')[0].trim()}
                </span>
              </div>
            </div>

            {project.solidworksModules.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {project.solidworksModules.slice(0, 3).map((skill) => (
                  <span
                    key={skill}
                    className="rounded-md border border-white/10 bg-[#21232f]/50 px-2 py-0.5 text-[11px] text-slate-300"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </article>
    );
  }
);

ProjectCard.displayName = 'ProjectCard';
