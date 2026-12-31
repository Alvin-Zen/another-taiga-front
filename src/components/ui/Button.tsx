import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
  /** Opts out of the default scale(0.96) active press feedback. */
  static?: boolean;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  leadingIcon,
  trailingIcon,
  static: isStatic = false,
  type = 'button',
  className,
  children,
  ...props
}: ButtonProps) {
  const hasLeading = leadingIcon !== undefined && leadingIcon !== null;
  const hasTrailing = trailingIcon !== undefined && trailingIcon !== null;

  return (
    <button
      type={type}
      data-variant={variant}
      data-size={size}
      data-leading-icon={hasLeading ? 'true' : undefined}
      data-trailing-icon={hasTrailing ? 'true' : undefined}
      data-static={isStatic ? 'true' : undefined}
      className={cn('ui-btn', className)}
      {...props}
    >
      {hasLeading ? <span className="inline-flex shrink-0">{leadingIcon}</span> : null}
      {children}
      {hasTrailing ? <span className="inline-flex shrink-0">{trailingIcon}</span> : null}
    </button>
  );
}
