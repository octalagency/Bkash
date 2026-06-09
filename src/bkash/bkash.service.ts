import { Injectable, Logger } from '@nestjs/common';
import {
  BkashConnectionTestResult,
  BkashCreatePaymentInput,
  BkashCreatePaymentResult,
  BkashCredentials,
  BkashExecuteResult,
} from './bkash.types';

type TokenCacheEntry = {
  token: string;
  expiresAt: number;
};

@Injectable()
export class BkashService {
  private readonly logger = new Logger(BkashService.name);
  private readonly tokenCache = new Map<string, TokenCacheEntry>();

  private baseUrl(sandbox?: boolean) {
    return sandbox
      ? 'https://tokenized.sandbox.bka.sh/v1.2.0-beta/tokenized/checkout'
      : 'https://tokenized.pay.bka.sh/v1.2.0-beta/tokenized/checkout';
  }

  private cacheKey(credentials: BkashCredentials) {
    return `${credentials.appKey}:${credentials.sandbox ? 'sandbox' : 'live'}`;
  }

  private mapBkashError(statusMessage?: string, sandbox?: boolean): string {
    const raw = statusMessage ?? 'bKash request failed';
    const lower = raw.toLowerCase();
    if (lower.includes('username') && lower.includes('password')) {
      return sandbox
        ? 'bKash Username বা Password ভুল (Sandbox)।'
        : 'bKash Username বা Password ভুল (Live)।';
    }
    if (
      lower.includes('app key') ||
      lower.includes('invalid app key') ||
      raw.includes('2001')
    ) {
      return sandbox
        ? 'bKash App Key সঠিক নয় (Sandbox)।'
        : 'bKash App Key সঠিক নয় (Live)।';
    }
    return raw;
  }

  async testConnection(
    credentials: BkashCredentials,
  ): Promise<BkashConnectionTestResult> {
    try {
      await this.grantToken(credentials);
      return {
        ok: true,
        message: credentials.sandbox
          ? 'Sandbox সংযোগ সফল'
          : 'লাইভ সংযোগ সফল',
      };
    } catch (error) {
      return {
        ok: false,
        message:
          error instanceof Error ? error.message : 'bKash সংযোগ ব্যর্থ',
      };
    }
  }

  async createPayment(
    input: BkashCreatePaymentInput,
  ): Promise<BkashCreatePaymentResult> {
    try {
      const token = await this.grantToken(input.credentials);
      const response = await fetch(
        `${this.baseUrl(input.credentials.sandbox)}/create`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: token,
            'X-APP-Key': input.credentials.appKey,
          },
          body: JSON.stringify({
            mode: '0011',
            payerReference: input.customerPhone ?? ' ',
            callbackURL: input.callbackUrl,
            amount: input.amount.toFixed(2),
            currency: 'BDT',
            intent: 'sale',
            merchantInvoiceNumber: input.invoiceNumber,
          }),
        },
      );

      const data = await response.json();
      if (!response.ok || data.statusCode !== '0000') {
        return {
          success: false,
          message: this.mapBkashError(
            data.statusMessage,
            input.credentials.sandbox,
          ),
        };
      }

      return {
        success: true,
        paymentId: data.paymentID,
        bkashURL: data.bkashURL,
      };
    } catch (error) {
      return {
        success: false,
        message: error instanceof Error ? error.message : 'bKash create failed',
      };
    }
  }

  async executePayment(
    credentials: BkashCredentials,
    paymentId: string,
  ): Promise<BkashExecuteResult> {
    try {
      const token = await this.grantToken(credentials);
      const response = await fetch(
        `${this.baseUrl(credentials.sandbox)}/execute`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: token,
            'X-APP-Key': credentials.appKey,
          },
          body: JSON.stringify({ paymentID: paymentId }),
        },
      );

      const data = await response.json();
      const completed =
        data.transactionStatus === 'Completed' || data.statusCode === '0000';

      if (!completed) {
        return {
          success: false,
          message: this.mapBkashError(
            data.statusMessage,
            credentials.sandbox,
          ),
        };
      }

      return {
        success: true,
        trxId: data.trxID,
        message: data.statusMessage,
      };
    } catch (error) {
      return {
        success: false,
        message:
          error instanceof Error ? error.message : 'bKash execute failed',
      };
    }
  }

  async queryPayment(
    credentials: BkashCredentials,
    paymentId: string,
  ): Promise<BkashExecuteResult> {
    try {
      const token = await this.grantToken(credentials);
      const response = await fetch(
        `${this.baseUrl(credentials.sandbox)}/payment/status`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: token,
            'X-APP-Key': credentials.appKey,
          },
          body: JSON.stringify({ paymentID: paymentId }),
        },
      );

      const data = await response.json();
      const completed = data.transactionStatus === 'Completed';

      return {
        success: completed,
        trxId: data.trxID,
        message: data.statusMessage,
      };
    } catch (error) {
      return {
        success: false,
        message: error instanceof Error ? error.message : 'bKash query failed',
      };
    }
  }

  private async grantToken(credentials: BkashCredentials): Promise<string> {
    const key = this.cacheKey(credentials);
    const cached = this.tokenCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.token;
    }

    const response = await fetch(
      `${this.baseUrl(credentials.sandbox)}/token/grant`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          username: credentials.username,
          password: credentials.password,
        },
        body: JSON.stringify({
          app_key: credentials.appKey,
          app_secret: credentials.appSecret,
        }),
      },
    );

    const data = await response.json();
    if (!response.ok || !data.id_token) {
      this.logger.error('bKash token grant failed', data);
      throw new Error(
        this.mapBkashError(data.statusMessage, credentials.sandbox),
      );
    }

    this.tokenCache.set(key, {
      token: data.id_token as string,
      expiresAt: Date.now() + 50 * 60 * 1000,
    });

    return data.id_token as string;
  }
}
