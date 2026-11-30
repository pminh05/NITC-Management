import React from 'react';

/** Logo CLB NITC (ảnh nền trong suốt ở public/brand). size tính theo px. */
export const BrandMark: React.FC<{ size?: number; className?: string }> = ({ size = 32, className = '' }) => (
  <img
    src="/brand/nitc-logo.png"
    alt="Logo CLB Công nghệ thông tin NEU (NITC)"
    width={size}
    height={size}
    draggable={false}
    className={`shrink-0 select-none ${className}`}
    style={{ width: size, height: size }}
  />
);
