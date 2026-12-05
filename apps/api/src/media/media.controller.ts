import { Controller, Get, NotFoundException, Param, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { promises as fs } from 'fs';
import { Public } from '../common/decorators';
import { ImageService } from './image.service';

@ApiTags('media')
@Public()
@Controller('media')
export class MediaController {
  constructor(private readonly images: ImageService) {}

  @Get(':key')
  async get(@Param('key') key: string, @Res() res: Response) {
    const p = this.images.resolve(key);
    if (!p) throw new NotFoundException('Не найдено');
    const data = await fs.readFile(p).catch(() => null);
    if (!data) throw new NotFoundException('Не найдено');
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Content-Disposition', 'inline');
    res.end(data);
  }
}
