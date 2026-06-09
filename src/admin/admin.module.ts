import { Module } from '@nestjs/common';
import { MerchantsModule } from '../merchants/merchants.module';
import { PortalModule } from '../portal/portal.module';
import { AdminController } from './admin.controller';

@Module({
  imports: [MerchantsModule, PortalModule],
  controllers: [AdminController],
})
export class AdminModule {}
