import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class AdminApiKeyGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
    }>();
    const apiKey =
      request.headers['x-admin-key'] ?? request.headers['x-api-key'];
    const expected = this.config.get<string>('ADMIN_API_KEY');

    if (!expected || apiKey !== expected) {
      throw new UnauthorizedException('Invalid admin API key');
    }

    return true;
  }
}
