import React from 'react';
import { Box, Check, Image as ImageIcon, Share2 } from 'lucide-react';
import type { CatalogProject } from '../../types';
import { TechnicalVisual } from '../gallery/TechnicalVisual';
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
        className="cadco-card group flex cursor-pointer flex-col overflow-hidden text-left hover:-translate-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5bb5b9]"
      >
        {/* Visual Preview Area */}
        <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-white/10 bg-[#070a0f]">
          <TechnicalVisual
            modelType={project.modelType}
            photo={coverPhoto}
            projectCode={project.code}
            showOverlayBadge={false}
            className="transition duration-500 group-hover:scale-[1.03]"
          />

          {/* Top Badges */}
          <div className="absolute left-3 top-3 flex items-center gap-1.5">
            <span className="rounded-md border border-[#5bb5b9]/40 bg-black/75 px-2 py-0.5 font-mono-tech text-[11px] font-semibold text-[#5bb5b9] backdrop-blur-sm">
              {project.code}
            </span>
            {project.featured && (
              <span className="rounded-md bg-[#5bb5b9] px-2 py-0.5 text-[10px] font-bold tracking-wide text-slate-950 uppercase">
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
            title="Copiar link directo de este proyecto"
            className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-lg border border-white/15 bg-black/75 px-2.5 py-1 text-[11px] font-medium text-slate-200 backdrop-blur-sm transition hover:border-[#5bb5b9] hover:text-[#5bb5b9]"
          >
            {isCopied ? (
              <>
                <Check className="h-3 w-3 text-emerald-400" />
                <span className="text-emerald-400">Copiado</span>
              </>
            ) : (
              <>
                <Share2 className="h-3 w-3" />
                <span>Link</span>
              </>
            )}
          </button>

          {/* Bottom Quick Action Overlay */}
          <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpen3D(project.id);
              }}
              className="cadco-btn-primary h-9 min-w-0 flex-1 rounded-lg px-3 text-xs whitespace-nowrap sm:flex-initial"
            >
              <Box className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Inspeccionar 3D</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenPhoto(project.id, 1);
              }}
              className="cadco-btn-secondary h-9 min-w-0 flex-1 rounded-lg px-3 text-xs whitespace-nowrap sm:flex-initial"
            >
              <ImageIcon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Planimetría ({project.photos.length})</span>
            </button>
          </div>
        </div>

        {/* Card Content */}
        <div className="flex flex-1 flex-col justify-between p-5">
          <div>
            <h3 className="font-display text-lg font-bold text-white transition group-hover:text-[#5bb5b9]">
              {project.title}
            </h3>
            <p className="mt-0.5 text-xs font-medium text-slate-400">{project.subtitle}</p>
            <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-slate-300">
              {project.quickSummary}
            </p>
          </div>

          <div className="mt-4 space-y-3 border-t border-white/10 pt-3.5">
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="block text-[10px] tracking-wider text-slate-500 uppercase">
                  Software
                </span>
                <span className="font-mono-tech text-[11px] text-slate-200">
                  {project.specs.software.split('+')[0].trim()}
                </span>
              </div>
              <div>
                <span className="block text-[10px] tracking-wider text-slate-500 uppercase">
                  Normativa
                </span>
                <span className="font-mono-tech text-[11px] text-[#5bb5b9]">
                  {project.specs.norma.split('/')[0].trim()}
                </span>
              </div>
            </div>

            {project.solidworksModules.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {project.solidworksModules.slice(0, 4).map((skill) => (
                  <span
                    key={skill}
                    className="rounded border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[11px] text-slate-300"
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
