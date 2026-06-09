import { Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { AdminRoleGuard } from '../common/guards/admin-role.guard';
import { PrismaService } from '../prisma/prisma.service';
import { PortalPoller } from './portal.poller';
import { PortalScraper } from './portal.scraper';

@Controller('api/admin')
@UseGuards(JwtAuthGuard, AdminRoleGuard)
export class PortalController {
  constructor(
    private readonly poller: PortalPoller,
    private readonly prisma: PrismaService,
    private readonly scraper: PortalScraper,
  ) {}

  @Get('portal/session-status')
  async sessionStatus() {
    const merchants = await this.prisma.merchant.findMany({
      select: { id: true, name: true, slug: true },
      orderBy: { createdAt: 'desc' },
    });
    return merchants.map((m) => ({
      ...m,
      hasSession: this.scraper.hasSession(m.id),
    }));
  }

  @Post('portal/refresh')
  async refreshAll() {
    const merchants = await this.prisma.merchant.findMany({
      where: { isActive: true, portalConfig: { isEnabled: true } },
      include: { portalConfig: true },
    });

    const results = [];
    for (const merchant of merchants) {
      if (!merchant.portalConfig) continue;
      const result = await this.poller.scrapeMerchant(
        merchant.id,
        merchant.merchantNumber,
        {
          username: merchant.portalConfig.username,
          password: merchant.portalConfig.password,
        },
      );
      results.push({ merchantId: merchant.id, slug: merchant.slug, ...result });
    }

    return { merchants: results.length, results };
  }

  @Post('portal/refresh/:merchantId')
  async refreshOne(@Param('merchantId') merchantId: string) {
    const merchant = await this.prisma.merchant.findUnique({
      where: { id: merchantId },
      include: { portalConfig: true },
    });
    if (!merchant?.portalConfig) {
      return { error: 'Merchant or portal config not found' };
    }

    return this.poller.scrapeMerchant(merchant.id, merchant.merchantNumber, {
      username: merchant.portalConfig.username,
      password: merchant.portalConfig.password,
    });
  }

  @Get('transactions')
  async listTransactions() {
    return this.prisma.bkashTransaction.findMany({
      orderBy: { scrapedAt: 'desc' },
      take: 100,
      include: {
        merchant: { select: { name: true, slug: true } },
      },
    });
  }

  @Get('orders/unmatched')
  async unmatchedPayments() {
    return this.prisma.bkashTransaction.findMany({
      where: { matchedOrderId: null, transactionType: 'Payment' },
      orderBy: { occurredAt: 'desc' },
      take: 50,
      include: {
        merchant: { select: { name: true, slug: true } },
      },
    });
  }
}
