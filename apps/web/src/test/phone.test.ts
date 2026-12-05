import { formatPhoneInput } from '../shared/lib/phone';

describe('маска телефона +998', () => {
  it('форматирует ввод и нормализует в E.164', () => {
    const r = formatPhoneInput('901234567');
    expect(r.display).toBe('+998 90 123 45 67');
    expect(r.e164).toBe('+998901234567');
    expect(r.complete).toBe(true);
  });
  it('понимает ввод с кодом страны и мусором', () => {
    expect(formatPhoneInput('+998 (90) 123-45-67').e164).toBe('+998901234567');
  });
  it('неполный номер не считается верным', () => {
    expect(formatPhoneInput('90123').complete).toBe(false);
  });
  it('обрезает лишние цифры', () => {
    expect(formatPhoneInput('9012345678999').e164).toBe('+998901234567');
  });
});
