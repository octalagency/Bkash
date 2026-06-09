import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { PortalScraper } from '../portal/portal.scraper';
import { AuthService } from '../auth/auth.service';
import { CreateMerchantDto } from './dto/create-merchant.dto';
import { RegisterMerchantDto } from './dto/register-merchant.dto';
import { UpdatePortalConfigDto } from './dto/update-portal-config.dto';

@Injectable()
export class MerchantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly portal: PortalScraper,
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  private shouldVerifyPortalOnRegister() {
    return this.config.get('PORTAL_VERIFY_ON_REGISTER', 'false') === 'true';
  }

  async create(dto: CreateMerchantDto) {
    const existingSlug = await this.prisma.merchant.findUnique({
      where: { slug: dto.slug },
    });
    if (existingSlug) {
      throw new ConflictException('Merchant slug already exists');
    }

    const existingEmail = await this.prisma.merchant.findUnique({
      where: { email: dto.loginEmail },
    });
    if (existingEmail) {
      throw new ConflictException('Login email already exists');
    }

    if (this.shouldVerifyPortalOnRegister()) {
      const login = await this.portal.testLogin({
        username: dto.portalUsername,
        password: dto.portalPassword,
      });
      if (!login.ok) {
        throw new ConflictException(login.message);
      }
    }

    const passwordHash = await this.auth.hashPassword(dto.loginPassword);

    const merchant = await this.prisma.merchant.create({
      data: {
        name: dto.name,
        slug: dto.slug,
        email: dto.loginEmail,
        passwordHash,
        merchantNumber: dto.merchantNumber,
        portalConfig: {
          create: {
            username: dto.portalUsername,
            password: dto.portalPassword,
          },
        },
      },
      include: { portalConfig: true },
    });

    return this.sanitizeMerchant(merchant);
  }

  async register(dto: RegisterMerchantDto) {
    const merchant = await this.create(dto);
    const session = this.auth.signMerchantToken(merchant.id, merchant.email);
    return { ...session, merchant };
  }

  async setActive(merchantId: string, isActive: boolean) {
    const merchant = await this.prisma.merchant.update({
      where: { id: merchantId },
      data: { isActive },
      include: { portalConfig: true },
    });
    return this.sanitizeMerchant(merchant);
  }

  async findAll() {
    const merchants = await this.prisma.merchant.findMany({
      include: { portalConfig: true },
      orderBy: { createdAt: 'desc' },
    });
    return merchants.map((merchant) => this.sanitizeMerchant(merchant));
  }

  async findBySlug(slug: string) {
    const merchant = await this.prisma.merchant.findUnique({
      where: { slug },
      include: { portalConfig: true },
    });
    if (!merchant) {
      throw new NotFoundException('Merchant not found');
    }
    return this.sanitizeMerchant(merchant);
  }

  async updatePortalConfig(merchantId: string, dto: UpdatePortalConfigDto) {
    const merchant = await this.prisma.merchant.findUnique({
      where: { id: merchantId },
      include: { portalConfig: true },
    });
    if (!merchant?.portalConfig) {
      throw new NotFoundException('Merchant or portal config not found');
    }

    const next = {
      username: dto.portalUsername ?? merchant.portalConfig.username,
      password: dto.portalPassword ?? merchant.portalConfig.password,
    };

    const login = await this.portal.testLogin(next);
    if (!login.ok) {
      throw new ConflictException(login.message);
    }

    const updated = await this.prisma.merchant.update({
      where: { id: merchantId },
      data: {
        portalConfig: {
          update: {
            username: next.username,
            password: next.password,
            isEnabled: dto.isEnabled ?? merchant.portalConfig.isEnabled,
          },
        },
      },
      include: { portalConfig: true },
    });

    return this.sanitizeMerchant(updated);
  }

  async testPortalLogin(merchantId: string) {
    const config = await this.getPortalConfig(merchantId);
    return this.portal.testLogin({
      username: config.username,
      password: config.password,
    });
  }

  async getPortalConfig(merchantId: string) {
    const merchant = await this.prisma.merchant.findUnique({
      where: { id: merchantId },
      include: { portalConfig: true },
    });
    if (!merchant?.portalConfig?.isEnabled) {
      throw new NotFoundException('Portal config not found or disabled');
    }
    return merchant.portalConfig;
  }

  async getDashboard(merchantId: string) {
    const merchant = await this.prisma.merchant.findUnique({
      where: { id: merchantId },
      include: {
        portalConfig: { select: { isEnabled: true } },
        _count: {
          select: {
            orders: true,
            transactions: true,
          },
        },
      },
    });
    if (!merchant) {
      throw new NotFoundException('Merchant not found');
    }

    const paidOrders = await this.prisma.order.count({
      where: { merchantId, status: 'PAID' },
    });
    const awaitingOrders = await this.prisma.order.count({
      where: { merchantId, status: 'AWAITING_PAYMENT' },
    });

    const appUrl = process.env.APP_URL ?? 'http://localhost:3000';

    return {
      id: merchant.id,
      name: merchant.name,
      slug: merchant.slug,
      email: merchant.email,
      merchantNumber: merchant.merchantNumber,
      apiKey: merchant.apiKey,
      portalEnabled: merchant.portalConfig?.isEnabled ?? false,
      stats: {
        totalOrders: merchant._count.orders,
        paidOrders,
        awaitingOrders,
        transactions: merchant._count.transactions,
      },
      integration: {
        createOrderUrl: `${appUrl}/api/orders`,
        checkoutUrlPattern: `${appUrl}/checkout.html?orderId={orderId}`,
        header: 'x-merchant-key',
        exampleCurl: `curl -X POST ${appUrl}/api/orders \\
  -H "Content-Type: application/json" \\
  -H "x-merchant-key: ${merchant.apiKey}" \\
  -d '{"amount": 500, "customerPhone": "017XXXXXXXX"}'`,
        exampleJs: `const res = await fetch('${appUrl}/api/orders', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-merchant-key': '${merchant.apiKey}',
  },
  body: JSON.stringify({ amount: 500, customerPhone: '017XXXXXXXX' }),
});
const { checkoutUrl } = await res.json();
window.location.href = checkoutUrl;`,
      },
    };
  }

  private sanitizeMerchant<
    T extends {
      passwordHash?: string;
      portalConfig?: { password: string } | null;
    },
  >(merchant: T) {
    const { passwordHash: _ph, ...rest } = merchant;
    if (!rest.portalConfig) return rest;
    return {
      ...rest,
      portalConfig: {
        ...rest.portalConfig,
        password: '***',
      },
    };
  }
}
