import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AdminApiKeyGuard } from '../common/guards/admin-api-key.guard';
import { CreateMerchantDto } from './dto/create-merchant.dto';
import { UpdateBkashConfigDto } from './dto/update-bkash-config.dto';
import { MerchantsService } from './merchants.service';

@Controller('api/admin/merchants')
@UseGuards(AdminApiKeyGuard)
export class MerchantsController {
  constructor(private readonly merchantsService: MerchantsService) {}

  @Post()
  create(@Body() dto: CreateMerchantDto) {
    return this.merchantsService.create(dto);
  }

  @Get()
  findAll() {
    return this.merchantsService.findAll();
  }

  @Get(':slug')
  findOne(@Param('slug') slug: string) {
    return this.merchantsService.findBySlug(slug);
  }

  @Patch(':id/bkash-config')
  updateBkashConfig(
    @Param('id') id: string,
    @Body() dto: UpdateBkashConfigDto,
  ) {
    return this.merchantsService.updateBkashConfig(id, dto);
  }

  @Post(':id/test-connection')
  testConnection(@Param('id') id: string) {
    return this.merchantsService.testConnection(id);
  }
}
