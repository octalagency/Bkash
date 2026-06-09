import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OrderStatus } from '../orders/order-status';
import { BkashService } from '../bkash/bkash.service';
import { MerchantsService } from '../merchants/merchants.service';
import { OrdersService } from '../orders/orders.service';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly bkash: BkashService,
    private readonly orders: OrdersService,
    private readonly merchants: MerchantsService,
    private readonly config: ConfigService,
  ) {}

  async initiatePayment(orderId: string) {
    const order = await this.orders.findById(orderId);
    if (order.status === OrderStatus.PAID) {
      throw new BadRequestException('Order already paid');
    }
    if (
      order.status === OrderStatus.CANCELLED ||
      order.status === OrderStatus.FAILED
    ) {
      throw new BadRequestException('Order is not payable');
    }

    const credentials = await this.merchants.getCredentials(order.merchantId);
    const appUrl = this.config.get<string>('APP_URL', 'http://localhost:3000');
    const callbackUrl = `${appUrl}/api/payments/callback?orderId=${order.id}&merchantId=${order.merchantId}`;

    const result = await this.bkash.createPayment({
      credentials,
      amount: Number(order.amount),
      invoiceNumber: order.invoiceNumber,
      customerPhone: order.customerPhone ?? undefined,
      callbackUrl,
    });

    if (!result.success || !result.paymentId || !result.bkashURL) {
      throw new BadRequestException(result.message ?? 'Payment initiation failed');
    }

    await this.orders.markInitiated(order.id, result.paymentId);

    return {
      orderId: order.id,
      paymentId: result.paymentId,
      bkashURL: result.bkashURL,
    };
  }

  async handleCallback(query: Record<string, string | undefined>) {
    const orderId = query.orderId;
    const merchantId = query.merchantId;
    const paymentId = query.paymentID ?? query.paymentId;
    const status = query.status;

    if (!orderId || !merchantId || !paymentId) {
      throw new BadRequestException('Missing callback parameters');
    }

    const order = await this.orders.findById(orderId);
    if (order.merchantId !== merchantId) {
      throw new BadRequestException('Merchant mismatch');
    }
    if (order.status === OrderStatus.PAID) {
      return { success: true, orderId, status: order.status, trxId: order.bkashTrxId };
    }

    if (status && status.toLowerCase() === 'cancel') {
      await this.orders.markFailed(orderId);
      return { success: false, orderId, status: OrderStatus.FAILED };
    }

    const credentials = await this.merchants.getCredentials(merchantId);
    let execute = await this.bkash.executePayment(credentials, paymentId);

    if (!execute.success) {
      execute = await this.bkash.queryPayment(credentials, paymentId);
    }

    if (!execute.success) {
      await this.orders.markFailed(orderId);
      throw new BadRequestException(execute.message ?? 'Payment verification failed');
    }

    await this.orders.markPaid(orderId, execute.trxId ?? paymentId, paymentId);

    return {
      success: true,
      orderId,
      status: OrderStatus.PAID,
      trxId: execute.trxId,
    };
  }
}
