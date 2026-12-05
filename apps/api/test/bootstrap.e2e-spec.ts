import * as argon2 from 'argon2';
import { createAdmin, ADMIN_MIN_PASSWORD } from '../src/bootstrap/create-admin';
import { owner, resetData } from './helpers';

const PHONE = '+998935550011';
const GOOD = 'Strong-Admin-Pass-2026';

describe('admin:create (свой администратор без демо-данных)', () => {
  beforeEach(async () => { await resetData(); });
  afterAll(async () => { await owner.$disconnect(); });

  it('создаёт ADMIN с argon2id; в сообщении только маска телефона, без пароля', async () => {
    const msg = await createAdmin(owner, { phone: PHONE, password: GOOD });
    expect(msg).toContain('+998 93 *** ** 11');
    expect(msg).not.toContain(GOOD);
    expect(msg).not.toContain('5550011');
    const u = await owner.user.findUniqueOrThrow({ where: { phone: PHONE } });
    expect(u.role).toBe('ADMIN');
    expect(u.passwordHash.startsWith('$argon2id$')).toBe(true);
    expect(await argon2.verify(u.passwordHash, GOOD)).toBe(true);
  });

  it(`пароль короче ${ADMIN_MIN_PASSWORD} символов, простой или с номером телефона — отказ`, async () => {
    await expect(createAdmin(owner, { phone: PHONE, password: 'Short-Pass-13' })).rejects.toThrow(/14 символов/);
    await expect(createAdmin(owner, { phone: PHONE, password: 'a'.repeat(16) })).rejects.toThrow(/простой/);
    await expect(createAdmin(owner, { phone: PHONE, password: 'Ab1-'.repeat(33) })).rejects.toThrow(/простой/);
    await expect(createAdmin(owner, { phone: PHONE, password: 'my-phone-935550011!' })).rejects.toThrow(/номер/);
    await expect(createAdmin(owner, { phone: '12345', password: GOOD })).rejects.toThrow(/ADMIN_PHONE/);
    await expect(createAdmin(owner, { phone: PHONE, password: undefined })).rejects.toThrow(/ADMIN_PASSWORD/);
    expect(await owner.user.count({ where: { phone: PHONE } })).toBe(0);
  });

  it('существующий пользователь: без ADMIN_UPDATE — отказ; с ним — роль ADMIN, новый пароль, сессии отозваны', async () => {
    const u = await owner.user.create({ data: { phone: PHONE, name: 'Покупатель', role: 'USER', passwordHash: await argon2.hash('old-password-123') } });
    await owner.refreshToken.create({ data: { userId: u.id, familyId: u.id, tokenHash: 'a'.repeat(64), expiresAt: new Date(Date.now() + 86400_000) } });
    await expect(createAdmin(owner, { phone: PHONE, password: GOOD })).rejects.toThrow(/ADMIN_UPDATE=yes/);
    expect((await owner.user.findUniqueOrThrow({ where: { id: u.id } })).role).toBe('USER');
    await createAdmin(owner, { phone: PHONE, password: GOOD, update: true });
    const after = await owner.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(after.role).toBe('ADMIN');
    expect(await argon2.verify(after.passwordHash, GOOD)).toBe(true);
    expect(await owner.refreshToken.count({ where: { userId: u.id, revokedAt: null } })).toBe(0);
  });
});
