import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { AdminRoleGuard } from '../common/guards/admin-role.guard';
import { AutoMatcherService } from '../matcher/auto-matcher.service';
import { MerchantsService } from '../merchants/merchants.service';
import { PrismaService } from '../prisma/prisma.service';

@Controller('api/admin')
@UseGuards(JwtAuthGuard, AdminRoleGuard)
export class AdminController {
  constructor(
    private readonly merchants: MerchantsService,
    private readonly prisma: PrismaService,
    private readonly matcher: AutoMatcherService,
  ) {}

  @Get('stats')
  async stats() {
    const [
      merchants,
      activeMerchants,
      orders,
      paidOrders,
      awaitingOrders,
      transactions,
      unmatched,
    ] = await Promise.all([
      this.prisma.merchant.count(),
      this.prisma.merchant.count({ where: { isActive: true } }),
      this.prisma.order.count(),
      this.prisma.order.count({ where: { status: 'PAID' } }),
      this.prisma.order.count({ where: { status: 'AWAITING_PAYMENT' } }),
      this.prisma.bkashTransaction.count(),
      this.prisma.bkashTransaction.count({
        where: { matchedOrderId: null, transactionType: 'Payment' },
      }),
    ]);

    return {
      merchants,
      activeMerchants,
      orders,
      paidOrders,
      awaitingOrders,
      transactions,
      unmatched,
    };
  }

  @Get('orders')
  async orders() {
    return this.prisma.order.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        merchant: { select: { name: true, slug: true, merchantNumber: true } },
      },
    });
  }

  @Patch('merchants/:id/active')
  toggleActive(
    @Param('id') id: string,
    @Body() body: { isActive: boolean },
  ) {
    return this.merchants.setActive(id, body.isActive);
  }

  @Post('orders/:id/match')
  async manualMatch(
    @Param('id') id: string,
    @Body() body: { trxId: string; senderPhone?: string; amount?: number },
  ) {
    if (!body.trxId?.trim()) {
      throw new BadRequestException('trxId required');
    }

    const order = await this.prisma.order.findUnique({ where: { id } });
    if (!order) throw new NotFoundException('Order not found');

    return this.matcher.manualMatchOrder(
      id,
      body.trxId.trim(),
      body.senderPhone ?? order.customerPhone,
      body.amount ?? Number(order.amount),
    );
  }
}
