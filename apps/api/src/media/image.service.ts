import { BadRequestException, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import sharp from 'sharp';
import { MAX_UPLOAD_BYTES } from '@sam777/shared';
import { env } from '../config/env';

export const MEDIA_KEY_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.webp$/;

/** Проверка сигнатуры файла (magic bytes), а не расширения/Content-Type. */
export function detectImageType(buf: Buffer): 'jpeg' | 'png' | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (buf.length >= 8 && png.every((b, i) => buf[i] === b)) return 'png';
  return null;
}

export async function reencodeImage(buf: Buffer): Promise<Buffer> {
  if (buf.length === 0 || buf.length > MAX_UPLOAD_BYTES) throw new BadRequestException('Файл больше 10 МБ');
  if (!detectImageType(buf)) throw new BadRequestException('Допустимы только JPG и PNG');
  try {
    // перекодирование: метаданные (EXIF/GPS/ICC-комментарии) не переносятся, полезная нагрузка-полиглот уничтожается
    return await sharp(buf, { limitInputPixels: 40_000_000, failOn: 'error' })
      .rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();
  } catch {
    throw new BadRequestException('Не удалось обработать изображение');
  }
}

@Injectable()
export class ImageService {
  private dir() { return path.resolve(env().UPLOAD_DIR); }

  async save(buf: Buffer): Promise<string> {
    const out = await reencodeImage(buf);
    const key = `${randomUUID()}.webp`; // случайное имя, исходное имя файла не используется
    await fs.mkdir(this.dir(), { recursive: true, mode: 0o750 });
    await fs.writeFile(path.join(this.dir(), key), out, { mode: 0o640, flag: 'wx' });
    return key;
  }

  async remove(key: string | null | undefined) {
    if (!key || !MEDIA_KEY_RE.test(key)) return;
    await fs.unlink(path.join(this.dir(), key)).catch(() => undefined);
  }

  resolve(key: string): string | null {
    if (!MEDIA_KEY_RE.test(key)) return null;
    const p = path.join(this.dir(), key);
    return p.startsWith(this.dir() + path.sep) ? p : null;
  }
}
