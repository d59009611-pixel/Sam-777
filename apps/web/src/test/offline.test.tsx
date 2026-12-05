import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OfflineBanner } from '../store/components/OfflineBanner';
import { ApiError, errorText } from '../shared/api/client';

describe('офлайн', () => {
  afterEach(() => vi.restoreAllMocks());
  it('плашка появляется при потере сети и пропадает при восстановлении', () => {
    render(<OfflineBanner />);
    expect(screen.queryByRole('status')).toBeNull();
    act(() => { window.dispatchEvent(new Event('offline')); });
    expect(screen.getByRole('status').textContent).toMatch(/Нет подключения к интернету/);
    act(() => { window.dispatchEvent(new Event('online')); });
    expect(screen.queryByRole('status')).toBeNull();
  });
  it('понятные тексты сетевых ошибок без технических деталей', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(errorText(new TypeError('Failed to fetch'))).toMatch(/Нет подключения к интернету/);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    expect(errorText(new TypeError('NetworkError when attempting to fetch resource.'))).toMatch(/^Нет соединения с сервером/);
    expect(errorText(new ApiError(503, { message: 'x' }))).toBe('Сервис временно недоступен. Попробуйте позже.');
  });
});
