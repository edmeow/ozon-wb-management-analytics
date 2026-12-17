import type { CSSProperties } from 'react';

interface ExpimLogoProps {
  variant?: 'light' | 'dark';
  size?: number;
  showWordmark?: boolean;
  className?: string;
}

export function ExpimLogo({
  variant = 'light',
  size = 40,
  showWordmark = true,
  className,
}: ExpimLogoProps) {
  const style = {
    '--expim-logo-size': `${size}px`,
  } as CSSProperties;

  return (
    <span
      className={[
        'expim-logo',
        `expim-logo--${variant}`,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      style={style}
    >
      <img
        className="expim-logo__image"
        src="/expim-logo.jpg"
        alt="EXPIM"
        title="EXPIM"
        width={size}
        height={size}
        style={{
          width: size,
          height: size,
          borderRadius: Math.max(8, Math.round(size * 0.28)),
        }}
      />
      {showWordmark && (
        <span className="expim-logo__wordmark" aria-hidden="false">
          EXPIM
        </span>
      )}
    </span>
  );
}
