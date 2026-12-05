import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { bootstrap, cookieHeader, nextIp, nextPhone, parseCookies, registerUser, resetData, owner, ORIGIN } from './helpers';

let app: INestApplication;
const http = () => request(app.getHttpServer());
beforeAll(async () => { await resetData(); app = await bootstrap(); });
afterAll(async () => { await app.close(); });

describe('Регистрация', () => {
  it('создаёт пользователя с ролью USER, хранит argon2id-хэш, ставит безопасные cookie', async () => {
    const phone = nextPhone();
    const res = await http().post('/api/auth/register').set('X-Forwarded-For', nextIp())
      .send({ name: 'Алишер Навоий', phone: phone.replace(/^(\+998)(\d\d)(\d{3})(\d\d)(\d\d)$/, '$1 $2 $3 $4 $5'), password: 'Strong-pass-1', passwordConfirm: 'Strong-pass-1' });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('USER');
    expect(res.body.user.phone).toBe(phone);
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|argon2/);
    const u = await owner.user.findUniqueOrThrow({ where: { phone } });
    expect(u.passwordHash.startsWith('$argon2id$')).toBe(true);
    const sc = (res.headers['set-cookie'] as unknown as string[]).join('\n');
    expect(sc).toMatch(/sam_rt=[^;]+;.*HttpOnly/i);
    expect(sc).toMatch(/sam_rt=[^;]+;.*Secure/i);
    expect(sc).toMatch(/sam_rt=[^;]+;.*SameSite=Strict/i);
    expect(sc).toMatch(/sam_rt=[^;]+;.*Path=\/api\/auth/i);
  });

  it.each([
    ['телефон не +998', { phone: '+79001234567' }],
    ['короткий телефон', { phone: '+99890123' }],
    ['пароли не совпадают', { passwordConfirm: 'Other-pass-1' }],
    ['короткий пароль', { password: 'short', passwordConfirm: 'short' }],
    ['простой пароль', { password: '12345678', passwordConfirm: '12345678' }],
    ['mass assignment: role', { role: 'ADMIN' }],
    ['mass assignment: id', { id: '00000000-0000-4000-8000-000000000000' }],
    ['XSS в имени', { name: '<script>alert(1)</script>' }],
  ])('400: %s', async (_t, patch) => {
    const body = { name: 'Тест Тестов', phone: nextPhone(), password: 'Strong-pass-1', passwordConfirm: 'Strong-pass-1', ...patch };
    const res = await http().post('/api/auth/register').set('X-Forwarded-For', nextIp()).send(body);
    expect(res.status).toBe(400);
  });

  it('повторная регистрация — 409 без раскрытия деталей', async () => {
    const s = await registerUser(app);
    const res = await http().post('/api/auth/register').set('X-Forwarded-For', nextIp()).send({ name: 'Другой', phone: s.phone, password: 'Strong-pass-2', passwordConfirm: 'Strong-pass-2' });
    expect(res.status).toBe(409);
  });
});

describe('Вход', () => {
  it('единая ошибка для неизвестного телефона и неверного пароля (нет user enumeration)', async () => {
    const s = await registerUser(app);
    const a = await http().post('/api/auth/login').set('X-Forwarded-For', nextIp()).send({ phone: s.phone, password: 'Wrong-pass-1' });
    const b = await http().post('/api/auth/login').set('X-Forwarded-For', nextIp()).send({ phone: nextPhone(), password: 'Wrong-pass-1' });
    expect(a.status).toBe(401); expect(b.status).toBe(401);
    expect(a.body.message).toBe(b.body.message);
    expect(a.body.message).toBe('Неверный номер телефона или пароль');
  });

  it('брутфорс: после 5 неудач телефон блокируется даже с верным паролем и с других IP', async () => {
    const s = await registerUser(app);
    for (let i = 0; i < 5; i++) {
      const r = await http().post('/api/auth/login').set('X-Forwarded-For', nextIp()).send({ phone: s.phone, password: `Wrong-pass-${i}` });
      expect(r.status).toBe(401);
    }
    const r = await http().post('/api/auth/login').set('X-Forwarded-For', nextIp()).send({ phone: s.phone, password: s.password });
    expect(r.status).toBe(429);
    expect(r.headers['retry-after']).toBeDefined();
  });

  it('rate limit по IP: 21-я попытка входа с одного IP — 429', async () => {
    const ip = nextIp(); let last = 0;
    for (let i = 0; i < 21; i++) {
      last = (await http().post('/api/auth/login').set('X-Forwarded-For', ip).send({ phone: nextPhone(), password: 'Wrong-pass-1' })).status;
    }
    expect(last).toBe(429);
  });

  it('SQLi в телефоне/пароле не проходит', async () => {
    const r1 = await http().post('/api/auth/login').set('X-Forwarded-For', nextIp()).send({ phone: "' OR '1'='1", password: 'x' });
    expect(r1.status).toBe(400);
    const s = await registerUser(app);
    const r2 = await http().post('/api/auth/login').set('X-Forwarded-For', nextIp()).send({ phone: s.phone, password: "' OR '1'='1' --" });
    expect(r2.status).toBe(401);
  });

  it('NoSQL/объект вместо строки — 400', async () => {
    const r = await http().post('/api/auth/login').set('X-Forwarded-For', nextIp()).send({ phone: { $ne: null }, password: { $gt: '' } });
    expect(r.status).toBe(400);
  });
});

describe('Refresh-токены и CSRF', () => {
  it('ротация + повторное использование старого токена отзывает всю семью', async () => {
    const s = await registerUser(app);
    const r1 = await http().post('/api/auth/refresh').set('X-Forwarded-For', nextIp()).set('Cookie', cookieHeader(s.cookies)).set('X-CSRF-Token', s.cookies.sam_csrf);
    expect(r1.status).toBe(200);
    const c2 = { ...s.cookies, ...parseCookies(r1) };
    expect(c2.sam_rt).not.toBe(s.cookies.sam_rt);
    // атакующий повторно использует украденный старый токен
    const replay = await http().post('/api/auth/refresh').set('X-Forwarded-For', nextIp()).set('Cookie', cookieHeader(s.cookies)).set('X-CSRF-Token', s.cookies.sam_csrf);
    expect(replay.status).toBe(401);
    // теперь и легитимный новый токен отозван
    const r3 = await http().post('/api/auth/refresh').set('X-Forwarded-For', nextIp()).set('Cookie', cookieHeader(c2)).set('X-CSRF-Token', c2.sam_csrf);
    expect(r3.status).toBe(401);
  });

  it('refresh без CSRF-заголовка или с чужим значением — 403', async () => {
    const s = await registerUser(app);
    const a = await http().post('/api/auth/refresh').set('X-Forwarded-For', nextIp()).set('Cookie', cookieHeader(s.cookies));
    const b = await http().post('/api/auth/refresh').set('X-Forwarded-For', nextIp()).set('Cookie', cookieHeader(s.cookies)).set('X-CSRF-Token', 'a'.repeat(43));
    expect(a.status).toBe(403); expect(b.status).toBe(403);
  });

  it('кросс-сайтовый запрос (чужой Origin) — 403', async () => {
    const s = await registerUser(app);
    const r = await http().post('/api/auth/refresh').set('Origin', 'https://evil.example').set('X-Forwarded-For', nextIp())
      .set('Cookie', cookieHeader(s.cookies)).set('X-CSRF-Token', s.cookies.sam_csrf);
    expect(r.status).toBe(403);
    const ok = await http().post('/api/auth/refresh').set('Origin', ORIGIN).set('X-Forwarded-For', nextIp())
      .set('Cookie', cookieHeader(s.cookies)).set('X-CSRF-Token', s.cookies.sam_csrf);
    expect(ok.status).toBe(200);
  });

  it('form-urlencoded / text/plain (простые CSRF-формы) — 415', async () => {
    const a = await http().post('/api/auth/login').set('X-Forwarded-For', nextIp()).type('form').send('phone=%2B998901234567&password=x');
    const b = await http().post('/api/auth/login').set('X-Forwarded-For', nextIp()).set('Content-Type', 'text/plain').send('{"phone":"+998901234567","password":"x"}');
    expect(a.status).toBe(415); expect(b.status).toBe(415);
  });

  it('logout отзывает refresh', async () => {
    const s = await registerUser(app);
    const out = await http().post('/api/auth/logout').set('X-Forwarded-For', nextIp()).set('Cookie', cookieHeader(s.cookies)).set('X-CSRF-Token', s.cookies.sam_csrf);
    expect(out.status).toBe(204);
    const r = await http().post('/api/auth/refresh').set('X-Forwarded-For', nextIp()).set('Cookie', cookieHeader(s.cookies)).set('X-CSRF-Token', s.cookies.sam_csrf);
    expect(r.status).toBe(401);
  });

  it('rate limit на refresh по IP — 429 с Retry-After', async () => {
    const ip = nextIp(); let last: request.Response | undefined;
    for (let i = 0; i < 31; i++) last = await http().post('/api/auth/refresh').set('X-Forwarded-For', ip);
    expect(last!.status).toBe(429);
    expect(last!.headers['retry-after']).toBeDefined();
  });
});
