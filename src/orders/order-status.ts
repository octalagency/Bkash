export const OrderStatus = {
  PENDING: 'PENDING',
  INITIATED: 'INITIATED',
  PAID: 'PAID',
  FAILED: 'FAILED',
  CANCELLED: 'CANCELLED',
} as const;

export type OrderStatusValue =
  (typeof OrderStatus)[keyof typeof OrderStatus];
