import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { BkashService } from '../bkash/bkash.service';
import { CreateMerchantDto } from './dto/create-merchant.dto';
import { UpdateBkashConfigDto } from './dto/update-bkash-config.dto';

@Injectable()
export class MerchantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bkash: BkashService,
  ) {}

  async create(dto: CreateMerchantDto) {
    const existing = await this.prisma.merchant.findUnique({
      where: { slug: dto.slug },
    });
    if (existing) {
      throw new ConflictException('Merchant slug already exists');
    }

    const connection = await this.bkash.testConnection({
      username: dto.username,
      password: dto.password,
      appKey: dto.appKey,
      appSecret: dto.appSecret,
      sandbox: dto.sandbox ?? false,
    });

    if (!connection.ok) {
      throw new ConflictException(connection.message);
    }

    const merchant = await this.prisma.merchant.create({
      data: {
        name: dto.name,
        slug: dto.slug,
        merchantNumber: dto.merchantNumber,
        bkashConfig: {
          create: {
            username: dto.username,
            password: dto.password,
            appKey: dto.appKey,
            appSecret: dto.appSecret,
            sandbox: dto.sandbox ?? false,
          },
        },
      },
      include: { bkashConfig: true },
    });

    return this.sanitizeMerchant(merchant);
  }

  async findAll() {
    const merchants = await this.prisma.merchant.findMany({
      include: { bkashConfig: true },
      orderBy: { createdAt: 'desc' },
    });
    return merchants.map((merchant) => this.sanitizeMerchant(merchant));
  }

  async findBySlug(slug: string) {
    const merchant = await this.prisma.merchant.findUnique({
      where: { slug },
      include: { bkashConfig: true },
    });
    if (!merchant) {
      throw new NotFoundException('Merchant not found');
    }
    return this.sanitizeMerchant(merchant);
  }

  async updateBkashConfig(merchantId: string, dto: UpdateBkashConfigDto) {
    const merchant = await this.prisma.merchant.findUnique({
      where: { id: merchantId },
      include: { bkashConfig: true },
    });
    if (!merchant?.bkashConfig) {
      throw new NotFoundException('Merchant or bKash config not found');
    }

    const nextConfig = {
      username: dto.username ?? merchant.bkashConfig.username,
      password: dto.password ?? merchant.bkashConfig.password,
      appKey: dto.appKey ?? merchant.bkashConfig.appKey,
      appSecret: dto.appSecret ?? merchant.bkashConfig.appSecret,
      sandbox: dto.sandbox ?? merchant.bkashConfig.sandbox,
    };

    const connection = await this.bkash.testConnection(nextConfig);
    if (!connection.ok) {
      throw new ConflictException(connection.message);
    }

    const updated = await this.prisma.merchant.update({
      where: { id: merchantId },
      data: {
        bkashConfig: {
          update: {
            ...nextConfig,
            isEnabled: dto.isEnabled ?? merchant.bkashConfig.isEnabled,
          },
        },
      },
      include: { bkashConfig: true },
    });

    return this.sanitizeMerchant(updated);
  }

  async testConnection(merchantId: string) {
    const credentials = await this.getCredentials(merchantId);
    return this.bkash.testConnection(credentials);
  }

  async getCredentials(merchantId: string) {
    const merchant = await this.prisma.merchant.findUnique({
      where: { id: merchantId },
      include: { bkashConfig: true },
    });
    if (!merchant?.bkashConfig?.isEnabled) {
      throw new NotFoundException('Merchant bKash config not found or disabled');
    }

    return {
      username: merchant.bkashConfig.username,
      password: merchant.bkashConfig.password,
      appKey: merchant.bkashConfig.appKey,
      appSecret: merchant.bkashConfig.appSecret,
      sandbox: merchant.bkashConfig.sandbox,
    };
  }

  private sanitizeMerchant<
    T extends {
      bkashConfig?: {
        password: string;
        appSecret: string;
      } | null;
    },
  >(merchant: T) {
    if (!merchant.bkashConfig) {
      return merchant;
    }

    return {
      ...merchant,
      bkashConfig: {
        ...merchant.bkashConfig,
        password: '***',
        appSecret: '***',
      },
    };
  }
}
