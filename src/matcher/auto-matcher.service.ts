import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { OrderStatus } from '../orders/order-status';
import { phonesMatch } from '../common/utils/phone.util';

export type ScrapedTransaction = {
  trxId: string;
  senderPhone: string;
  amount: number;
  transactionType: string;
  channel?: string;
  occurredAt: Date;
};

@Injectable()
export class AutoMatcherService {
  private readonly logger = new Logger(AutoMatcherService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  isMerchantPayment(row: ScrapedTransaction, merchantNumber: string): boolean {
    const type = row.transactionType.toLowerCase();
    if (type !== 'payment') return false;
    if (row.channel && row.channel.toUpperCase() !== 'APP') return false;
    if (phonesMatch(row.senderPhone, merchantNumber)) return false;
    return true;
  }

  async upsertAndMatch(
    merchantId: string,
    merchantNumber: string,
    rows: ScrapedTransaction[],
  ) {
    let matched = 0;

    for (const row of rows) {
      if (!this.isMerchantPayment(row, merchantNumber)) continue;

      const existing = await this.prisma.bkashTransaction.findUnique({
        where: {
          merchantId_trxId: { merchantId, trxId: row.trxId },
        },
      });

      if (existing?.matchedOrderId) continue;

      const trx = await this.prisma.bkashTransaction.upsert({
        where: {
          merchantId_trxId: { merchantId, trxId: row.trxId },
        },
        create: {
          merchantId,
          trxId: row.trxId,
          senderPhone: row.senderPhone,
          amount: new Prisma.Decimal(row.amount),
          transactionType: row.transactionType,
          channel: row.channel,
          occurredAt: row.occurredAt,
        },
        update: {},
      });

      if (trx.matchedOrderId) continue;

      const order = await this.findMatchingOrder(merchantId, trx);
      if (!order) continue;

      await this.prisma.$transaction([
        this.prisma.order.update({
          where: { id: order.id },
          data: {
            status: OrderStatus.PAID,
            matchedTrxId: trx.trxId,
            paidAt: new Date(),
          },
        }),
        this.prisma.bkashTransaction.update({
          where: { id: trx.id },
          data: { matchedOrderId: order.id },
        }),
      ]);

      matched += 1;
      this.logger.log(
        `Order ${order.invoiceNumber} PAID via trx ${trx.trxId}`,
      );
    }

    return matched;
  }

  async manualMatchOrder(
    orderId: string,
    trxId: string,
    senderPhone: string,
    amount: number,
  ) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) {
      throw new Error('Order not found');
    }
    if (order.status === OrderStatus.PAID) {
      return { alreadyPaid: true, orderId: order.id };
    }

    const trx = await this.prisma.bkashTransaction.upsert({
      where: {
        merchantId_trxId: { merchantId: order.merchantId, trxId },
      },
      create: {
        merchantId: order.merchantId,
        trxId,
        senderPhone,
        amount: new Prisma.Decimal(amount),
        transactionType: 'Payment',
        channel: 'APP',
        occurredAt: new Date(),
        matchedOrderId: order.id,
      },
      update: { matchedOrderId: order.id },
    });

    await this.prisma.order.update({
      where: { id: order.id },
      data: {
        status: OrderStatus.PAID,
        matchedTrxId: trx.trxId,
        paidAt: new Date(),
      },
    });

    this.logger.log(`Manual match: order ${order.invoiceNumber} ← trx ${trxId}`);
    return { orderId: order.id, invoiceNumber: order.invoiceNumber, trxId };
  }

  async expireOldOrders() {
    const result = await this.prisma.order.updateMany({
      where: {
        status: OrderStatus.AWAITING_PAYMENT,
        expiresAt: { lt: new Date() },
      },
      data: { status: OrderStatus.EXPIRED },
    });
    return result.count;
  }

  private async findMatchingOrder(
    merchantId: string,
    trx: { amount: Prisma.Decimal; senderPhone: string; occurredAt: Date },
  ) {
    const pending = await this.prisma.order.findMany({
      where: {
        merchantId,
        status: OrderStatus.AWAITING_PAYMENT,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'asc' },
    });

    const trxAmount = Number(trx.amount);
    const candidates = pending.filter(
      (order) =>
        Number(order.amount) === trxAmount &&
        phonesMatch(order.customerPhone, trx.senderPhone) &&
        trx.occurredAt > order.createdAt,
    );

    return candidates[0] ?? null;
  }
}
