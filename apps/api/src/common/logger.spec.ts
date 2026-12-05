import pino from 'pino';
import { Writable } from 'stream';
import { maskPhone, maskPhonesInText } from '@sam777/shared';
import { REDACT_PATHS } from './logger';

describe('логи без секретов', () => {
  it('редактирует пароли, токены, cookie и Authorization', () => {
    const lines: string[] = [];
    const sink = new Writable({ write(c, _e, cb) { lines.push(String(c)); cb(); } });
    const log = pino({ redact: { paths: REDACT_PATHS, censor: '[REDACTED]' } }, sink);
    log.info({ req: { headers: { authorization: 'Bearer abc.def.ghi', cookie: 'sam_rt=secret-rt' } }, body: { password: 'Pa$$w0rd!!', passwordConfirm: 'Pa$$w0rd!!' }, data: { accessToken: 'jwt-token-x', refreshToken: 'rt-y' } }, 'x');
    const out = lines.join('');
    for (const s of ['abc.def.ghi', 'secret-rt', 'Pa$$w0rd!!', 'jwt-token-x', 'rt-y']) expect(out).not.toContain(s);
    expect(out).toContain('[REDACTED]');
  });
  it('маскирует телефоны', () => {
    expect(maskPhone('+998901234567')).not.toContain('1234567');
    expect(maskPhonesInText('login failed for +998901234567 ip=1.2.3.4')).not.toContain('901234567');
  });
});
