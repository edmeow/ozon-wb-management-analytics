import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

const baseProps: IconProps = {
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
};

export function OverviewIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <path d="M14 17.5h7M17.5 14v7" />
    </svg>
  );
}

export function ProductsIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M21 8.5 12 3 3 8.5v7L12 21l9-5.5v-7Z" />
      <path d="m3 8.5 9 5.5 9-5.5M12 14v7" />
    </svg>
  );
}

export function MarketplacesIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M4 9.5V20h16V9.5" />
      <path d="M3 4h18l1 4.5a2.5 2.5 0 0 1-4.5 1.5 2.5 2.5 0 0 1-4.5 0A2.5 2.5 0 0 1 8.5 11 2.5 2.5 0 0 1 4 9.5L3 4Z" />
      <path d="M9 20v-5h6v5" />
    </svg>
  );
}

export function OperationsIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M4 8h15l-3-3M20 16H5l3 3" />
    </svg>
  );
}

export function StockIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M3 9.5 12 4l9 5.5V20H3V9.5Z" />
      <path d="M7 20v-6h10v6M7 10h10" />
    </svg>
  );
}

export function TelegramIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M21 4 3 11l6 2.5L18 7l-7 8.5V20l3-3 3.5 2.5L21 4Z" />
    </svg>
  );
}

export function MenuIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}

export function PlusIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function ResetIcon(props: IconProps) {
  return (
    <svg {...baseProps} {...props}>
      <path d="M4 4v6h6" />
      <path d="M5.5 15a7 7 0 1 0 1.2-8.5L4 10" />
    </svg>
  );
}
