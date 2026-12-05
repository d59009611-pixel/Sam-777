import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** Все цвета — только в tokens.css: в остальных стилях и компонентах не должно быть hex/rgb-литералов. */
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
const SRC = join(__dirname, '..');
const files = walk(SRC).filter((f) => /\.(css|tsx|ts)$/.test(f) && !f.endsWith('tokens.css') && !f.includes(`${join('src', 'test')}`));

describe('дизайн-токены в одном файле', () => {
  it.each(files.map((f) => [f.replace(SRC, 'src')]))('%s без цветовых литералов', (rel) => {
    const text = readFileSync(join(SRC, rel.replace(/^src/, '')), 'utf8');
    const hits = text.match(/#[0-9a-fA-F]{3,8}\b(?![^{]*\{)|rgba?\(\s*\d/g) ?? [];
    expect(hits.filter((h) => !/^#\d+$/.test(h) || /[a-f]/i.test(h))).toEqual([]);
  });
});
