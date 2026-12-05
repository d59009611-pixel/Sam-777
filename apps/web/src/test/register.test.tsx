import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { RegisterPage, safeNext } from '../store/pages/AuthPages';

const ui = () => render(<MemoryRouter><RegisterPage /></MemoryRouter>);

describe('регистрация: состояния из макета', () => {
  it('«Номер указан верно» при полном номере', () => {
    ui();
    fireEvent.change(screen.getByPlaceholderText('+998 __ ___ __ __'), { target: { value: '901234567' } });
    expect(screen.getByText('Номер указан верно')).toBeInTheDocument();
  });
  it('«Пароли не совпадают» и неактивная кнопка с подсказкой', () => {
    ui();
    fireEvent.change(screen.getByPlaceholderText('Как к вам обращаться'), { target: { value: 'Азиз Каримов' } });
    fireEvent.change(screen.getByPlaceholderText('+998 __ ___ __ __'), { target: { value: '901234567' } });
    fireEvent.change(screen.getByPlaceholderText('Придумайте пароль'), { target: { value: 'Secret-pass1' } });
    const confirm = screen.getByPlaceholderText('Введите пароль ещё раз');
    fireEvent.change(confirm, { target: { value: 'Secret-pass2' } });
    fireEvent.blur(confirm);
    expect(screen.getByText('Пароли не совпадают. Попробуйте ещё раз.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Зарегистрироваться/ })).toBeDisabled();
    expect(screen.getByText('Кнопка недоступна, пока ошибки не исправлены.')).toBeInTheDocument();
  });
  it('кнопка активна, когда всё верно', () => {
    ui();
    fireEvent.change(screen.getByPlaceholderText('Как к вам обращаться'), { target: { value: 'Азиз Каримов' } });
    fireEvent.change(screen.getByPlaceholderText('+998 __ ___ __ __'), { target: { value: '901234567' } });
    fireEvent.change(screen.getByPlaceholderText('Придумайте пароль'), { target: { value: 'Secret-pass1' } });
    fireEvent.change(screen.getByPlaceholderText('Введите пароль ещё раз'), { target: { value: 'Secret-pass1' } });
    expect(screen.getByRole('button', { name: /Зарегистрироваться/ })).toBeEnabled();
  });
});

describe('защита от open redirect после входа', () => {
  it.each(['https://evil.example', '//evil.example', '/\\evil.example', '/admin/', 'javascript:alert(1)', null])('%s → /profile', (v) => {
    expect(safeNext(v)).toBe('/profile');
  });
  it('разрешает внутренние пути', () => { expect(safeNext('/checkout')).toBe('/checkout'); });
});
