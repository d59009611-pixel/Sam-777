import { demoSeedAllowed } from './seed-policy';

describe('seed policy', () => {
  it('без SEED_DEMO демо не создаётся', () => {
    expect(demoSeedAllowed({ NODE_ENV: 'production' })).toBe(false);
    expect(demoSeedAllowed({ NODE_ENV: 'development' })).toBe(false);
  });
  it('в production SEED_DEMO=true без явного разрешения — ошибка', () => {
    expect(() => demoSeedAllowed({ NODE_ENV: 'production', SEED_DEMO: 'true' })).toThrow(/запрещён/);
  });
  it('демо-стенд и разработка', () => {
    expect(demoSeedAllowed({ NODE_ENV: 'production', SEED_DEMO: 'true', SEED_DEMO_ALLOW_PRODUCTION: 'yes' })).toBe(true);
    expect(demoSeedAllowed({ NODE_ENV: 'development', SEED_DEMO: 'true' })).toBe(true);
  });
});
