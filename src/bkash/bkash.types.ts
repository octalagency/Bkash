export type BkashCredentials = {
  username: string;
  password: string;
  appKey: string;
  appSecret: string;
  sandbox?: boolean;
};

export type BkashCreatePaymentInput = {
  credentials: BkashCredentials;
  amount: number;
  invoiceNumber: string;
  customerPhone?: string;
  callbackUrl: string;
};

export type BkashCreatePaymentResult = {
  success: boolean;
  paymentId?: string;
  bkashURL?: string;
  message?: string;
};

export type BkashExecuteResult = {
  success: boolean;
  trxId?: string;
  message?: string;
};

export type BkashConnectionTestResult = {
  ok: boolean;
  message: string;
};
