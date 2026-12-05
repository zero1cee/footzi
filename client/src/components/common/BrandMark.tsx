import React from 'react';

interface BrandMarkProps {
  className?: string;
}

/** Footzi Kinetic Wing 'F' brand monogram — crisp forward-slanted dual-ribbon mark. */
export const BrandMark: React.FC<BrandMarkProps> = ({ className = 'w-7 h-7' }) => (
  <svg
    viewBox="0 0 100 100"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M18 56 Q30 34 42 22 C45 19 48 18 53 18 L87 18 L78 30 C74 35 70 37 64 37 L46 37 C36 37 28 43 18 56 Z"
      fill="currentColor"
    />
    <path
      d="M13 82 L26 59 C32 49 39 46 48 46 L74 46 L65 60 L44 60 L30 82 Z"
      fill="currentColor"
    />
  </svg>
);
