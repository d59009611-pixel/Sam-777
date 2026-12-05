import { slugify } from './slug';
describe('slugify', () => {
  it('транслитерирует кириллицу', () => {
    expect(slugify('Аксессуары для салона')).toBe('aksessuary-dlya-salona');
    expect(slugify('Держатели для телефона')).toBe('derzhateli-dlya-telefona');
  });
  it('не пропускает спецсимволы и не зависает на длинном вводе (ReDoS)', () => {
    expect(slugify('../../<script>')).toBe('script');
    const t = Date.now(); slugify('-'.repeat(100000) + '!'); expect(Date.now() - t).toBeLessThan(200);
  });
});
