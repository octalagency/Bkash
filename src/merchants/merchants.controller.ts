import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { AdminRoleGuard } from '../common/guards/admin-role.guard';
import { CreateMerchantDto } from './dto/create-merchant.dto';
import { UpdatePortalConfigDto } from './dto/update-portal-config.dto';
import { MerchantsService } from './merchants.service';

@Controller('api/admin/merchants')
@UseGuards(JwtAuthGuard, AdminRoleGuard)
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

  @Patch(':id/portal-config')
  updatePortalConfig(
    @Param('id') id: string,
    @Body() dto: UpdatePortalConfigDto,
  ) {
    return this.merchantsService.updatePortalConfig(id, dto);
  }

  @Post(':id/test-portal')
  testPortal(@Param('id') id: string) {
    return this.merchantsService.testPortalLogin(id);
  }
}
