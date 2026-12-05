import { pngBomb } from './image.fixtures';
import sharp from 'sharp';
import { detectImageType, reencodeImage, MEDIA_KEY_RE } from './image.service';

/** PNG с заявленным огромным размером (декомпрессионная бомба) — собирается вручную, без выделения памяти. */

describe('image pipeline', () => {
  it('распознаёт JPEG/PNG по magic bytes, а не по имени', async () => {
    const jpg = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#fff' } }).jpeg().toBuffer();
    const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#fff' } }).png().toBuffer();
    expect(detectImageType(jpg)).toBe('jpeg');
    expect(detectImageType(png)).toBe('png');
    expect(detectImageType(Buffer.from('<?php system($_GET["c"]); ?>'))).toBeNull();
    expect(detectImageType(Buffer.from('<svg onload=alert(1)>'))).toBeNull();
    expect(detectImageType(Buffer.from('GIF89a......'))).toBeNull();
  });

  it('перекодирует в webp и удаляет EXIF', async () => {
    const withExif = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#f00' } })
      .jpeg().withExif({ IFD0: { Copyright: 'SECRET-GPS-OWNER', Artist: 'leak' } }).toBuffer();
    expect((await sharp(withExif).metadata()).exif).toBeDefined();
    const out = await reencodeImage(withExif);
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.exif).toBeUndefined();
    expect(out.includes(Buffer.from('SECRET-GPS-OWNER'))).toBe(false);
  });

  it('отклоняет полиглот (JPEG-заголовок + HTML)', async () => {
    const poly = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('<html><script>alert(1)</script></html>')]);
    await expect(reencodeImage(poly)).rejects.toThrow();
  });

  it('отклоняет декомпрессионную бомбу (50000×50000)', async () => {
    await expect(reencodeImage(pngBomb())).rejects.toThrow();
  });

  it('ключ медиа: только uuid.webp', () => {
    expect(MEDIA_KEY_RE.test('3f1c2b9a-1d2e-4f3a-8b9c-0123456789ab.webp')).toBe(true);
    for (const bad of ['../../etc/passwd', '..%2Fetc', 'a.webp', '3f1c2b9a-1d2e-4f3a-8b9c-0123456789ab.webp/../x', '3f1c2b9a-1d2e-4f3a-8b9c-0123456789ab.php']) {
      expect(MEDIA_KEY_RE.test(bad)).toBe(false);
    }
  });
});
