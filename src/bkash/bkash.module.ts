import { Module } from '@nestjs/common';
import { BkashService } from './bkash.service';

@Module({
  providers: [BkashService],
  exports: [BkashService],
})
export class BkashModule {}
