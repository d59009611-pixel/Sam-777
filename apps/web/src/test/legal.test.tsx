import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LegalPage, { LAWYER_MARK, renderLegal } from '../store/pages/LegalPage';
import offer from '../content/legal/offer.md?raw';
import privacy from '../content/legal/privacy.md?raw';

const wrap = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);

describe('юридические страницы', () => {
  it('оферта и политика — заготовки с меткой «заполнить юристом» и одним h1', () => {
    for (const src of [offer, privacy]) {
      expect(src).toContain(LAWYER_MARK);
      expect(src.split('\n').filter((l) => l.startsWith('# ')).length).toBe(1);
    }
  });
  it('страница показывает предупреждение о черновике и заголовок', () => {
    wrap(<LegalPage doc="offer" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Публичная оферта' })).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent('не утверждён юристом');
  });
  it('HTML в тексте выводится как текст (без внедрения разметки)', () => {
    const { container } = render(<div>{renderLegal('# T\n\n<img src=x onerror=alert(1)>\n\n- <script>x</script>')}</div>);
    expect(container.querySelector('img, script')).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(container.querySelectorAll('li').length).toBe(1);
  });
});
