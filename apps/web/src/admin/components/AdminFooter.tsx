import { useDashboard } from '../queries';

export function AdminFooter() {
  const d = useDashboard();
  const at = d.dataUpdatedAt ? new Date(d.dataUpdatedAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : '—';
  return (
    <footer className="adm-footer">
      <b>SAM 777 / ADMIN PANEL</b>
      <span>Служебный раздел. Только для пользователей с ролью администратора.</span>
      <span>Данные из базы · обновлено {at} · Не отображается в меню магазина</span>
    </footer>
  );
}
