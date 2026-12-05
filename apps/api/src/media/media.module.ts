import { Global, Module } from '@nestjs/common';
import { ImageService } from './image.service';
import { MediaController } from './media.controller';

@Global()
@Module({ controllers: [MediaController], providers: [ImageService], exports: [ImageService] })
export class MediaModule {}
