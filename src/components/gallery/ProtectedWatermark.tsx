import React from 'react';
import { Shield } from 'lucide-react';

interface ProtectedWatermarkProps {
  projectCode?: string;
  compact?: boolean;
}

const WATERMARK_ROWS = [0, 1, 2];
const WATERMARK_COLS = [0, 1, 2];

/**
 * Subtle, non-intrusive CADCO ownership watermark overlay for blueprints,
 * renders, and certificates. Pure DOM/CSS (no data-URI SVGs) and pointer-events-none.
 */
export const ProtectedWatermark: React.FC<ProtectedWatermarkProps> = ({
  projectCode,
  compact = false,
}) => {
  const label = projectCode ? `CADCO · ${projectCode}` : 'CADCO';

  return (
    <div
      aria-hidden="true"
      className="cadco-protected-media pointer-events-none absolute inset-0 z-10 overflow-hidden"
    >
      {/* Diagonal Repeating Ownership Mark */}
      <div className="absolute -inset-12 flex flex-col justify-around -rotate-[22deg]">
        {WATERMARK_ROWS.map((row) => (
          <div key={row} className="flex items-center justify-around gap-8">
            {WATERMARK_COLS.map((col) => (
              <span
                key={`${row}-${col}`}
                className={`whitespace-nowrap font-mono-tech font-bold tracking-[0.22em] uppercase select-none ${
                  compact
                    ? 'text-[10px] text-[#edecf2]/[0.09]'
                    : 'text-[12px] text-[#edecf2]/[0.11] sm:text-sm'
                }`}
              >
                {label}
              </span>
            ))}
          </div>
        ))}
      </div>

      {/* Subtle corner shield emblem */}
      {!compact && (
        <div
          title="Vista protegida"
          className="absolute right-3 bottom-3 inline-flex items-center justify-center rounded-lg border border-[#5db8bb]/30 bg-[#050505]/70 p-1.5 text-[#5db8bb]/80 backdrop-blur-sm"
        >
          <Shield className="h-3.5 w-3.5" />
        </div>
      )}
    </div>
  );
};
