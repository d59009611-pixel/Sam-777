/** Правила seed: демо-данные (покупатель +998901234567 и 24 заказа) не должны попасть в production случайно. */
export function demoSeedAllowed(env: NodeJS.ProcessEnv): boolean {
  if (env.SEED_DEMO !== 'true') return false;
  if (env.NODE_ENV === 'production' && env.SEED_DEMO_ALLOW_PRODUCTION !== 'yes') {
    throw new Error('SEED_DEMO=true запрещён при NODE_ENV=production (демо-стенд: SEED_DEMO_ALLOW_PRODUCTION=yes)');
  }
  return true;
}
