import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PortalModule } from '../portal/portal.module';
import { MerchantsController } from './merchants.controller';
import { MerchantDashboardController } from './merchant-dashboard.controller';
import { MerchantPublicController } from './merchant-public.controller';
import { MerchantsService } from './merchants.service';

@Module({
  imports: [PortalModule, AuthModule],
  controllers: [
    MerchantsController,
    MerchantDashboardController,
    MerchantPublicController,
  ],
  providers: [MerchantsService],
  exports: [MerchantsService],
})
export class MerchantsModule {}
