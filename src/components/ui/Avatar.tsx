import { useState } from 'react';
import { cn } from './cn';

export interface AvatarProps {
  src?: string | null;
  name: string;
  size?: number;
  className?: string;
}

function getInitials(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '?';
  const parts = trimmed.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
  }
  return trimmed.slice(0, 2).toUpperCase();
}

export function Avatar({ src, name, size, className }: AvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(src) && failedSrc !== src;
  const dimensionStyle = size !== undefined ? { width: `${size}px`, height: `${size}px` } : { width: 'var(--avatar-size)', height: 'var(--avatar-size)' };

  return (
    <span
      data-avatar="true"
      role={showImage ? undefined : 'img'}
      aria-label={showImage ? undefined : name}
      style={dimensionStyle}
      className={cn(
        'media-outline inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full bg-[var(--surface-subtle)] text-[10px] font-semibold text-[var(--text-secondary)]',
        className
      )}
    >
      {showImage && src ? (
        <img
          src={src}
          alt={name}
          onError={() => setFailedSrc(src)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span aria-hidden="true">{getInitials(name)}</span>
      )}
    </span>
  );
}
