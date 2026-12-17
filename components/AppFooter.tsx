import { ExpimLogo } from '@/components/brand/ExpimLogo';

export function AppFooter() {
  return (
    <footer className="app-footer">
      <div className="app-footer__brand">
        <ExpimLogo variant="dark" size={28} />
        <span>© 2026 EXPIM</span>
        <span className="app-footer__separator" aria-hidden="true">
          •
        </span>
        <span>Управленческая аналитика</span>
      </div>
      <p className="app-footer__note">
        Демо-прототип: показатели и остатки рассчитываются локальным API и могут быть
        сброшены к тестовому набору данных.
      </p>
    </footer>
  );
}
