import type { LucideIcon, LucideProps } from 'lucide-react';
import { cn } from './cn';

export type IconTextWeight = 400 | 500 | 600 | 700;

export interface IconProps extends Omit<LucideProps, 'strokeWidth' | 'color'> {
  icon: LucideIcon;
  /** Matches rendered stroke width to adjacent text weight (better-ui / ADR-0001 §5). */
  textWeight?: IconTextWeight;
  /** When true, switches from outline default to filled active state using currentColor. */
  active?: boolean;
  /** Mirrors the icon horizontally in [dir="rtl"] layouts (arrows, chevrons, reply). */
  directional?: boolean;
}

function strokeWidthForWeight(weight: IconTextWeight): number {
  if (weight >= 700) return 2.5;
  if (weight >= 500) return 2;
  return 1.5;
}

export function Icon({
  icon: LucideGlyph,
  size = 16,
  textWeight = 400,
  active = false,
  directional = false,
  className,
  ...props
}: IconProps) {
  const strokeWidth = strokeWidthForWeight(textWeight);

  return (
    <LucideGlyph
      size={size}
      color="currentColor"
      strokeWidth={strokeWidth}
      absoluteStrokeWidth
      fill={active ? 'currentColor' : 'none'}
      aria-hidden={props['aria-label'] ? undefined : true}
      className={cn(
        'shrink-0',
        directional && 'rtl:-scale-x-100',
        className
      )}
      {...props}
    />
  );
}
