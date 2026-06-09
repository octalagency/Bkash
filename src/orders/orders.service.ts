import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { OrderStatus } from './order-status';
import { PrismaService } from '../prisma/prisma.service';
import { CreateOrderDto } from './dto/create-order.dto';

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async createForMerchant(merchantId: string, dto: CreateOrderDto) {
    const invoiceNumber =
      dto.invoiceNumber ?? `INV-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    const existing = await this.prisma.order.findUnique({
      where: { invoiceNumber },
    });
    if (existing) {
      throw new ConflictException('Invoice number already exists');
    }

    return this.prisma.order.create({
      data: {
        merchantId,
        invoiceNumber,
        amount: new Prisma.Decimal(dto.amount),
        customerPhone: dto.customerPhone,
        status: OrderStatus.PENDING,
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
      bkashTrxId: order.bkashTrxId,
      paidAt: order.paidAt,
      merchant: order.merchant,
    };
  }

  async markInitiated(orderId: string, paymentId: string) {
    return this.prisma.order.update({
      where: { id: orderId },
      data: {
        status: OrderStatus.INITIATED,
        bkashPaymentId: paymentId,
      },
    });
  }

  async markPaid(orderId: string, trxId: string, paymentId: string) {
    return this.prisma.order.update({
      where: { id: orderId },
      data: {
        status: OrderStatus.PAID,
        bkashTrxId: trxId,
        bkashPaymentId: paymentId,
        paidAt: new Date(),
      },
    });
  }

  async markFailed(orderId: string) {
    return this.prisma.order.update({
      where: { id: orderId },
      data: { status: OrderStatus.FAILED },
    });
  }
}
