import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { MerchantRoleGuard } from '../common/guards/merchant-role.guard';
import { AuthUser } from '../auth/auth.types';
import { MerchantsService } from './merchants.service';
import { PrismaService } from '../prisma/prisma.service';
import { PortalScraper } from '../portal/portal.scraper';

type AuthRequest = { user: AuthUser };

@Controller('api/merchant')
@UseGuards(JwtAuthGuard, MerchantRoleGuard)
export class MerchantDashboardController {
  constructor(
    private readonly merchants: MerchantsService,
    private readonly prisma: PrismaService,
    private readonly portal: PortalScraper,
  ) {}

  @Get('dashboard')
  async dashboard(@Req() req: AuthRequest) {
    const data = await this.merchants.getDashboard(req.user.id);
    return {
      ...data,
      portalSession: {
        connected: this.portal.hasSession(req.user.id),
        hint: this.portal.hasSession(req.user.id)
          ? 'Portal session active — ২৪/৭ auto verify চলছে'
          : 'Terminal: npm run portal:session — একবার login করুন',
      },
    };
  }

  @Get('orders')
  async orders(@Req() req: AuthRequest) {
    return this.prisma.order.findMany({
      where: { merchantId: req.user.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        invoiceNumber: true,
        amount: true,
        customerPhone: true,
        status: true,
        matchedTrxId: true,
        paidAt: true,
        createdAt: true,
      },
    });
  }
}
