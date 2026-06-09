import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { MerchantApiKeyGuard } from '../common/guards/merchant-api-key.guard';
import { CreateOrderDto } from './dto/create-order.dto';
import { OrdersService } from './orders.service';

type MerchantRequest = {
  merchant: { id: string; slug: string; name: string };
};

@Controller('api/orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post()
  @UseGuards(MerchantApiKeyGuard)
  async create(@Req() req: MerchantRequest, @Body() dto: CreateOrderDto) {
    const order = await this.ordersService.createForMerchant(
      req.merchant.id,
      dto,
    );
    return {
      orderId: order.id,
      invoiceNumber: order.invoiceNumber,
      amount: order.amount.toString(),
      status: order.status,
      customerPhone: order.customerPhone,
      expiresAt: order.expiresAt,
      checkoutUrl: `/checkout.html?orderId=${order.id}`,
    };
  }

  @Get(':id/status')
  getStatus(@Param('id') id: string) {
    return this.ordersService.getStatus(id);
  }

  @Get(':id/pay-info')
  getPayInfo(@Param('id') id: string) {
    return this.ordersService.getPayInfo(id);
  }
}
