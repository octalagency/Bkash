import { Controller, Get, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { PaymentsService } from './payments.service';

@Controller('api/payments')
export class PaymentsController {
  constructor(
    private readonly paymentsService: PaymentsService,
    private readonly config: ConfigService,
  ) {}

  @Get('callback')
  async callback(
    @Query() query: Record<string, string | undefined>,
    @Res() res: Response,
  ) {
    const appUrl = this.config.get<string>('APP_URL', 'http://localhost:3000');

    try {
      const result = await this.paymentsService.handleCallback(query);
      const orderId = result.orderId;
      if (result.success) {
        return res.redirect(`${appUrl}/checkout.html?orderId=${orderId}&paid=1`);
      }
      return res.redirect(`${appUrl}/checkout.html?orderId=${orderId}&failed=1`);
    } catch {
      const orderId = query.orderId ?? '';
      return res.redirect(`${appUrl}/checkout.html?orderId=${orderId}&failed=1`);
    }
  }
}
