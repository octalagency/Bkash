import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { OrderStatus } from './order-status';

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private paymentWindowMinutes() {
    return Number(this.config.get('PAYMENT_WINDOW_MINUTES', 30));
  }

  async createForMerchant(merchantId: string, dto: CreateOrderDto) {
    const invoiceNumber =
      dto.invoiceNumber ?? `INV-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    const existing = await this.prisma.order.findUnique({
      where: { invoiceNumber },
    });
    if (existing) {
      throw new ConflictException('Invoice number already exists');
    }

    const expiresAt = new Date();
    expiresAt.setMinutes(expiresAt.getMinutes() + this.paymentWindowMinutes());

    return this.prisma.order.create({
      data: {
        merchantId,
        invoiceNumber,
        amount: new Prisma.Decimal(dto.amount),
        customerPhone: dto.customerPhone,
        returnUrl: dto.returnUrl?.trim() || null,
        status: OrderStatus.AWAITING_PAYMENT,
        expiresAt,
      },
    });
  }

  async findById(orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        merchant: {
          select: {
            id: true,
            name: true,
            slug: true,
            merchantNumber: true,
          },
        },
      },
    });
    if (!order) {
      throw new NotFoundException('Order not found');
    }
    return order;
  }

  async getStatus(orderId: string) {
    const order = await this.findById(orderId);
    return {
      id: order.id,
      invoiceNumber: order.invoiceNumber,
      amount: order.amount.toString(),
      status: order.status,
      customerPhone: order.customerPhone,
      matchedTrxId: order.matchedTrxId,
      paidAt: order.paidAt,
      expiresAt: order.expiresAt,
      returnUrl: order.returnUrl,
      merchant: order.merchant,
    };
  }

  async getPayInfo(orderId: string) {
    const order = await this.findById(orderId);
    return {
      orderId: order.id,
      invoiceNumber: order.invoiceNumber,
      amount: order.amount.toString(),
      status: order.status,
      customerPhone: order.customerPhone,
      merchantNumber: order.merchant.merchantNumber,
      merchantName: order.merchant.name,
      instructions: [
        'bKash App খুলুন',
        'Payment (পেমেন্ট) মেনুতে যান — Send Money নয়',
        `Merchant নম্বর: ${order.merchant.merchantNumber}`,
        `Amount: ৳ ${order.amount}`,
        'PIN দিয়ে confirm করুন',
        'এই নম্বর থেকেই পেমেন্ট করুন: ' + order.customerPhone,
      ],
      warning: 'Send Money ব্যবহার করবেন না — শুধু Merchant Payment',
    };
  }
}
