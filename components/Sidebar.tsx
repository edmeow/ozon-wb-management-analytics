'use client';

import Link from 'next/link';
import { ExpimLogo } from '@/components/brand/ExpimLogo';
import {
  MarketplacesIcon,
  OperationsIcon,
  OverviewIcon,
  ProductsIcon,
  StockIcon,
  TelegramIcon,
} from '@/components/icons';

interface SidebarProps {
  activePath: string;
  onNavigate?: () => void;
}

const NAV_ITEMS = [
  { href: '/', label: 'Обзор', Icon: OverviewIcon },
  { href: '/products', label: 'Товары', Icon: ProductsIcon },
  { href: '/marketplaces', label: 'Маркетплейсы', Icon: MarketplacesIcon },
  { href: '/operations', label: 'Операции', Icon: OperationsIcon },
  { href: '/stock', label: 'Остатки', Icon: StockIcon },
];

function isActivePath(activePath: string, href: string): boolean {
  if (href === '/') return activePath === '/';
  return activePath === href || activePath.startsWith(`${href}/`);
}

export function Sidebar({ activePath, onNavigate }: SidebarProps) {
  return (
    <aside className="app-sidebar" aria-label="Боковая навигация EXPIM">
      <div className="app-sidebar__brand">
        <ExpimLogo variant="light" size={40} />
        <span className="app-sidebar__brand-note">Управленческая аналитика</span>
      </div>

      <nav className="app-sidebar__nav" aria-label="Навигация по разделам">
        {NAV_ITEMS.map(({ href, label, Icon }) => {
          const active = isActivePath(activePath, href);
          return (
            <Link
              key={href}
              href={href}
              className={[
                'app-sidebar__link',
                active ? 'app-sidebar__link--active' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              aria-current={active ? 'page' : undefined}
              onClick={(event) => {
                if (
                  event.button === 0 &&
                  !event.defaultPrevented &&
                  !event.metaKey &&
                  !event.ctrlKey &&
                  !event.shiftKey &&
                  !event.altKey
                ) {
                  onNavigate?.();
                }
              }}
            >
              <Icon className="app-sidebar__icon" />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="app-sidebar__footer">
        <a
          className="app-sidebar__telegram"
          href="https://t.me/expiminfo"
          target="_blank"
          rel="noreferrer"
          aria-label="Telegram-канал EXPIM"
        >
          <TelegramIcon className="app-sidebar__icon" />
          <span>
            Telegram-канал
            <small>@expiminfo</small>
          </span>
        </a>
        <p className="app-sidebar__tagline">
          Продажи, расходы и остатки Ozon и Wildberries в одном контуре.
        </p>
      </div>
    </aside>
  );
}
