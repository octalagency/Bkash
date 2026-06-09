import { Body, Controller, Post } from '@nestjs/common';
import { RegisterMerchantDto } from './dto/register-merchant.dto';
import { MerchantsService } from './merchants.service';

@Controller('api/merchant')
export class MerchantPublicController {
  constructor(private readonly merchants: MerchantsService) {}

  @Post('register')
  register(@Body() dto: RegisterMerchantDto) {
    return this.merchants.register(dto);
  }
}
