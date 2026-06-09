import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class MerchantApiKeyGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
      merchant?: { id: string; slug: string; name: string };
    }>();
    const apiKey = request.headers['x-merchant-key'];
    if (!apiKey) {
      throw new UnauthorizedException('Missing merchant API key');
    }

    const merchant = await this.prisma.merchant.findFirst({
      where: { apiKey, isActive: true },
      select: { id: true, slug: true, name: true },
    });

    if (!merchant) {
      throw new UnauthorizedException('Invalid merchant API key');
    }

    request.merchant = merchant;
    return true;
  }
}
