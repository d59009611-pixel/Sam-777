import { useNavigate } from 'react-router-dom';
import { IconArrowLeft } from '../../shared/ui/icons';

export function BackChip({ to, className = '' }: { to?: string; className?: string }) {
  const nav = useNavigate();
  return (
    <button type="button" className={`chip-back ${className}`} onClick={() => (to ? nav(to) : window.history.length > 1 ? nav(-1) : nav('/'))}>
      <IconArrowLeft width={16} height={16} /> Назад
    </button>
  );
}
