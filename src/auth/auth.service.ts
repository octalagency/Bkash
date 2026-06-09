import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { AuthUser, JwtPayload } from './auth.types';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async loginAdmin(dto: LoginDto) {
    const email = this.config.get('ADMIN_EMAIL', 'admin@bkashverifier.com');
    const password = this.config.get('ADMIN_PASSWORD', 'admin123');

    if (dto.email !== email || dto.password !== password) {
      throw new UnauthorizedException('Invalid email or password');
    }

    return this.signToken({
      sub: 'admin',
      role: 'admin',
      email: dto.email,
    });
  }

  async loginMerchant(dto: LoginDto) {
    const merchant = await this.prisma.merchant.findUnique({
      where: { email: dto.email },
    });

    if (!merchant?.isActive) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const valid = await bcrypt.compare(dto.password, merchant.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    return this.signToken({
      sub: merchant.id,
      role: 'merchant',
      email: merchant.email,
    });
  }

  async hashPassword(password: string) {
    return bcrypt.hash(password, 10);
  }

  signMerchantToken(merchantId: string, email: string) {
    return this.signToken({
      sub: merchantId,
      role: 'merchant',
      email,
    });
  }

  private signToken(payload: JwtPayload) {
    const token = this.jwt.sign(payload);
    const user: AuthUser = {
      id: payload.sub,
      role: payload.role,
      email: payload.email,
    };
    return { accessToken: token, user };
  }
}
