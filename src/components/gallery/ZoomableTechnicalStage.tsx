import React from 'react';
import type { CadModelType, GalleryPhoto } from '../../types';
import { TechnicalVisual } from './TechnicalVisual';
import { ProtectedWatermark } from './ProtectedWatermark';

interface ZoomableTechnicalStageProps {
  modelType: CadModelType;
  photo: GalleryPhoto;
  projectCode: string;
  className?: string;
}

/**
 * Static, protected technical blueprint & render stage.
 * Zoom, pan, drag, double-click expand, and context-menu save are intentionally
 * disabled to protect drawing title blocks (cajetín) and prevent unauthorized copying.
 * Name and props signature are preserved for backward compatibility across modules.
 */
export const ZoomableTechnicalStage: React.FC<ZoomableTechnicalStageProps> = ({
  modelType,
  photo,
  projectCode,
  className = '',
}) => {
  const preventInteraction = (e: React.SyntheticEvent) => {
    e.preventDefault();
  };

  return (
    <div
      onContextMenu={preventInteraction}
      onDragStart={preventInteraction}
      onDoubleClick={preventInteraction}
      onCopy={preventInteraction}
      style={{ touchAction: 'pan-y' }}
      className={`cadco-protected-media relative h-full w-full overflow-hidden bg-[#070a0f] select-none ${className}`}
    >
      {/* Static fixed-scale artwork layer (non-interactive) */}
      <div className="pointer-events-none h-full w-full">
        <TechnicalVisual
          modelType={modelType}
          photo={photo}
          projectCode={projectCode}
          fit="contain"
          showOverlayBadge={false}
        />
      </div>

      {/* Subtle CADCO ownership watermark overlay */}
      <ProtectedWatermark projectCode={projectCode} />
    </div>
  );
};
