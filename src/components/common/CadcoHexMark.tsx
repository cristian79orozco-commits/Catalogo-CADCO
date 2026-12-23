import React from 'react';

interface CadcoHexMarkProps {
  className?: string;
  strokeWidth?: number;
  variant?: 'solid' | 'outline' | 'watermark';
}

/**
 * Geometric hexagonal mark with isometric cube inspired directly by the CADCO logo.
 * Uses official logo palette: Teal (#5db8bb), Ice White (#edecf2), Slate Steel (#21232f).
 */
export const CadcoHexMark: React.FC<CadcoHexMarkProps> = ({
  className = 'h-8 w-8',
  strokeWidth = 1.6,
  variant = 'solid',
}) => {
  if (variant === 'outline') {
    return (
      <svg
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <polygon
          points="32,4 56,18 56,46 32,60 8,46 8,18"
          stroke="#5db8bb"
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
        <polygon
          points="32,18 44,25 44,39 32,46 20,39 20,25"
          stroke="#edecf2"
          strokeWidth={strokeWidth * 0.9}
          strokeLinejoin="round"
        />
        <path
          d="M32 32V46M32 32L44 25M32 32L20 25"
          stroke="#5db8bb"
          strokeWidth={strokeWidth * 0.85}
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (variant === 'watermark') {
    return (
      <svg
        viewBox="0 0 160 160"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <polygon
          points="80,8 142,44 142,116 80,152 18,116 18,44"
          stroke="#5db8bb"
          strokeWidth="1.2"
          strokeOpacity="0.45"
        />
        <polygon
          points="80,28 125,54 125,106 80,132 35,106 35,54"
          stroke="#5db8bb"
          strokeWidth="0.9"
          strokeDasharray="6 4"
          strokeOpacity="0.35"
        />
        <polygon
          points="80,50 106,65 106,95 80,110 54,95 54,65"
          stroke="#edecf2"
          strokeWidth="1.1"
          strokeOpacity="0.28"
        />
        <path
          d="M80 80V110M80 80L106 65M80 80L54 65M80 8V28M142 44L125 54M142 116L125 106M80 152V132M18 116L35 106M18 44L35 54"
          stroke="#5db8bb"
          strokeWidth="0.9"
          strokeOpacity="0.3"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Split CADCO Teal Hexagon Segments */}
      <path d="M30.5 5L8.5 17.7V34.5L19.5 28.2V23.8L30.5 17.5V5Z" fill="#5db8bb" />
      <path d="M33.5 5V17.5L44.5 23.8V28.2L55.5 34.5V17.7L33.5 5Z" fill="#4fa8ac" />
      <path d="M55.5 37.8L44.5 44.1V40L32 47.2L19.5 40V44.1L8.5 37.8V46.3L32 59.8L55.5 46.3V37.8Z" fill="#5db8bb" />
      {/* Inner Ice-White Isometric Cube */}
      <polygon points="32,20 42.5,26 42.5,38 32,44 21.5,38 21.5,26" fill="#edecf2" stroke="#050505" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M32 32V44M32 32L42.5 26M32 32L21.5 26" stroke="#21232f" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="32" cy="32" r="2.2" fill="#050505" />
    </svg>
  );
};
