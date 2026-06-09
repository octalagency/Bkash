import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { existsSync, mkdirSync, unlinkSync } from 'fs';
import { join } from 'path';
import { ScrapedTransaction } from '../matcher/auto-matcher.service';

export type PortalCredentials = {
  username: string;
  password: string;
};

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

@Injectable()
export class PortalScraper {
  private readonly logger = new Logger(PortalScraper.name);
  private readonly sessionDir = join(process.cwd(), 'storage', 'sessions');

  constructor(private readonly config: ConfigService) {
    if (!existsSync(this.sessionDir)) {
      mkdirSync(this.sessionDir, { recursive: true });
    }
  }

  private portalBase() {
    return this.config
      .get('BKASH_PORTAL_URL', 'https://merchantportal.bkash.com')
      .replace(/\/$/, '');
  }

  private loginUrl() {
    return `${this.portalBase()}/login`;
  }

  private dashboardUrl() {
    return `${this.portalBase()}/dashboard`;
  }

  private sessionPath(merchantId: string) {
    return join(this.sessionDir, `${merchantId}.json`);
  }

  private headlessMode() {
    return this.config.get('PORTAL_HEADLESS', 'true') !== 'false';
  }

  private async launchBrowser() {
    return chromium.launch({
      headless: this.headlessMode(),
      args: ['--disable-blink-features=AutomationControlled'],
    });
  }

  private clearSession(merchantId: string) {
    const file = this.sessionPath(merchantId);
    if (existsSync(file)) {
      unlinkSync(file);
      this.logger.warn(`Cleared expired portal session for ${merchantId}`);
    }
  }

  hasSession(merchantId: string) {
    return existsSync(this.sessionPath(merchantId));
  }

  private async newPortalContext(browser: Browser) {
    return browser.newContext({
      userAgent: USER_AGENT,
      viewport: { width: 1400, height: 900 },
      locale: 'en-US',
    });
  }

  async testLogin(credentials: PortalCredentials): Promise<{
    ok: boolean;
    message: string;
  }> {
    let browser: Browser | null = null;
    try {
      browser = await this.launchBrowser();
      const context = await this.newPortalContext(browser);
      const page = await context.newPage();
      const loggedIn = await this.login(page, credentials);
      await context.close();
      if (!loggedIn) {
        return {
          ok: false,
          message:
            'Portal login ব্যর্থ — email/password যাচাই করুন অথবা CAPTCHA complete করুন',
        };
      }
      return { ok: true, message: 'Merchant portal login সফল' };
    } catch (error) {
      return {
        ok: false,
        message:
          error instanceof Error ? error.message : 'Portal login ব্যর্থ',
      };
    } finally {
      await browser?.close();
    }
  }

  sessionRequiredMessage() {
    return 'Portal session নেই — terminal-এ `npm run portal:session` চালিয়ে একবার login করুন। তারপর ২৪/৭ auto scrape চলবে।';
  }

  /** Saved session দিয়ে dashboard ping — cookie fresh রাখে (২৪/৭) */
  async keepAliveSession(merchantId: string): Promise<boolean> {
    if (!this.hasSession(merchantId)) return false;

    let browser: Browser | null = null;
    try {
      browser = await this.launchBrowser();
      const context = await this.createContext(browser, merchantId);
      const page = await context.newPage();

      await page.goto(this.dashboardUrl(), {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      });
      await page.waitForTimeout(2000);

      if (page.url().includes('/login')) {
        this.clearSession(merchantId);
        return false;
      }

      if (await this.isDashboard(page)) {
        await this.loadDashboard(page, true);
        await this.saveSession(context, merchantId);
        await context.close();
        return true;
      }
      await context.close();
      return false;
    } catch (error) {
      this.logger.warn(
        `Session keepalive failed for ${merchantId}: ${
          error instanceof Error ? error.message : error
        }`,
      );
      return false;
    } finally {
      await browser?.close();
    }
  }

  async scrapeTransactions(
    merchantId: string,
    credentials: PortalCredentials,
  ): Promise<ScrapedTransaction[]> {
    if (!this.hasSession(merchantId)) {
      throw new Error(this.sessionRequiredMessage());
    }

    let browser: Browser | null = null;
    try {
      browser = await this.launchBrowser();
      const context = await this.createContext(browser, merchantId);
      const page = await context.newPage();

      const loggedIn = await this.ensureDashboardWithSession(
        page,
        credentials,
        merchantId,
        true,
      );
      if (!loggedIn) {
        throw new Error(
          'Portal session মেয়াদ শেষ — `npm run portal:session` চালিয়ে আবার login করুন',
        );
      }

      await this.saveSession(context, merchantId);
      const rows = await this.parseTransactionTable(page);
      await context.close();
      return rows;
    } finally {
      await browser?.close();
    }
  }

  private async createContext(browser: Browser, merchantId: string) {
    const sessionFile = this.sessionPath(merchantId);
    if (existsSync(sessionFile)) {
      return browser.newContext({
        storageState: sessionFile,
        userAgent: USER_AGENT,
        viewport: { width: 1400, height: 900 },
      });
    }
    return this.newPortalContext(browser);
  }

  private async saveSession(context: BrowserContext, merchantId: string) {
    await context.storageState({ path: this.sessionPath(merchantId) });
  }

  private async loadDashboard(page: Page, reload = true) {
    if (reload && page.url().includes('/dashboard')) {
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
    } else {
      await page.goto(this.dashboardUrl(), {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      });
    }
    await page.waitForTimeout(2000);
    await this.refreshTransactionTable(page);
  }

  private async ensureDashboardWithSession(
    page: Page,
    credentials: PortalCredentials,
    merchantId: string,
    forceReload = false,
  ): Promise<boolean> {
    await this.loadDashboard(page, forceReload);

    if (await this.isDashboard(page)) {
      return true;
    }

    if (page.url().includes('/login')) {
      this.clearSession(merchantId);
    }

    // Headless CAPTCHA login — শুধু explicitly allow করলে
    if (this.config.get('PORTAL_ALLOW_HEADLESS_LOGIN', 'false') !== 'true') {
      return false;
    }

    const loggedIn = await this.login(page, credentials);
    if (!loggedIn) return false;

    await this.loadDashboard(page, false);

    if (await this.isDashboard(page)) {
      return true;
    }
    return false;
  }

  private async refreshTransactionTable(page: Page) {
    const refreshBtn = page
      .locator('button')
      .filter({ hasText: /refresh data/i })
      .first();
    if ((await refreshBtn.count()) > 0) {
      await refreshBtn.click().catch(() => undefined);
      await page.waitForTimeout(2500);
    }
  }

  private async isDashboard(page: Page): Promise<boolean> {
    const url = page.url();
    if (url.includes('/dashboard')) return true;
    return this.hasTransactionTable(page);
  }

  private async login(
    page: Page,
    credentials: PortalCredentials,
  ): Promise<boolean> {
    await page.goto(this.loginUrl(), {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });

    const emailInput = page.locator(
      'input[name="email"], input[placeholder*="Email" i], input[type="email"]',
    ).first();
    const passInput = page.locator(
      'input[name="password"], #password, input[type="password"]',
    ).first();

    try {
      await emailInput.waitFor({ state: 'visible', timeout: 20000 });
      await passInput.waitFor({ state: 'visible', timeout: 10000 });
    } catch {
      throw new Error(
        'Portal login form খুঁজে পাওয়া যায়নি — https://merchantportal.bkash.com/login যাচাই করুন',
      );
    }

    await emailInput.fill(credentials.username);
    await passInput.fill(credentials.password);

    // Cloudflare Turnstile CAPTCHA — wait for token or button enable
    await page
      .waitForFunction(
        () => {
          const token = document.querySelector(
            'input[name="cf-turnstile-response"]',
          ) as HTMLInputElement | null;
          if (token?.value) return true;
          const buttons = Array.from(document.querySelectorAll('button'));
          const login = buttons.find((b) => /log in/i.test(b.textContent ?? ''));
          return login && !login.hasAttribute('disabled');
        },
        { timeout: 25000 },
      )
      .catch(() => {
        this.logger.warn('Turnstile CAPTCHA timeout — trying login anyway');
      });

    const loginBtn = page
      .locator('button')
      .filter({ hasText: /^Log In$/i })
      .first();

    if ((await loginBtn.count()) > 0 && (await loginBtn.isEnabled())) {
      await loginBtn.click();
    } else if ((await loginBtn.count()) > 0) {
      throw new Error(
        'Portal CAPTCHA complete হয়নি — Log In বাটন disabled। পরে poller আবার চেষ্টা করবে।',
      );
    } else {
      await passInput.press('Enter');
    }

    await page.waitForTimeout(5000);

    const currentUrl = page.url();
    if (currentUrl.includes('/dashboard')) {
      return true;
    }

    const errorText = await page
      .locator('.error, .alert, [role="alert"]')
      .first()
      .textContent()
      .catch(() => null);

    if (errorText?.trim()) {
      throw new Error(`Portal login ব্যর্থ: ${errorText.trim()}`);
    }

    // Still on login — likely wrong credentials or CAPTCHA
    if (currentUrl.includes('/login')) {
      throw new Error(
        'Portal login ব্যর্থ — email/password ভুল অথবা CAPTCHA block করেছে। merchantportal.bkash.com এ manually login test করুন।',
      );
    }

    return !currentUrl.includes('/login');
  }

  private async hasTransactionTable(page: Page): Promise<boolean> {
    const table = page.locator('table').first();
    return (await table.count()) > 0 && (await table.isVisible());
  }

  private async parseTransactionTable(page: Page): Promise<ScrapedTransaction[]> {
    await page
      .waitForSelector('table tbody tr', { timeout: 20000 })
      .catch(() => {
        this.logger.warn('Transaction table rows not found immediately');
      });

    const rawRows = await page.$$eval('table tbody tr', (rows) =>
      rows.map((row) => {
        const cells = Array.from(row.querySelectorAll('td')).map(
          (cell) => cell.textContent?.trim() ?? '',
        );
        return cells;
      }),
    );

    const parsed: ScrapedTransaction[] = [];

    for (const cells of rawRows) {
      const row = this.mapCellsToTransaction(cells);
      if (row) parsed.push(row);
    }

    if (parsed.length === 0) {
      this.logger.warn('No transactions parsed from portal table');
    }

    return parsed;
  }

  private mapCellsToTransaction(cells: string[]): ScrapedTransaction | null {
    if (cells.length < 4) return null;

    // bKash portal: Date | From Wallet | Amount | Coupon | After Coupon | Cashback | Type | Channel | TrxID | Ref
    if (cells.length >= 9) {
      const transactionType = cells[6]?.trim() || 'Payment';
      const channel = cells[7]?.trim() || 'APP';
      const trxId = cells[8]?.trim() ?? '';
      const phone = cells[1]?.match(/01[0-9]{9}/)?.[0] ?? '';
      const amount = Number(
        (cells[2]?.match(/([0-9]+(?:\.[0-9]{1,2})?)/) ?? [])[1] ?? '0',
      );

      if (
        trxId &&
        /^[A-Z0-9]{8,12}$/.test(trxId) &&
        phone &&
        amount > 0
      ) {
        return {
          trxId,
          senderPhone: phone,
          amount,
          transactionType,
          channel,
          occurredAt: this.parseDate(cells[0] ?? ''),
        };
      }
    }

    const joined = cells.join(' | ');
    const trxMatch = joined.match(/\b([A-Z][A-Z0-9]{7,11})\b/);
    const phoneMatch = joined.match(/01[0-9]{9}/);
    const amountMatch = joined.match(/৳\s*([0-9]+(?:\.[0-9]{1,2})?)/);

    if (!trxMatch || !phoneMatch || !amountMatch) return null;

    const transactionType =
      cells.find((c) => /^(Payment|Settlement|Cashback|Cash In)$/i.test(c)) ??
      'Payment';
    const channel = cells.find((c) => /^(APP|USSD|WEB)$/i.test(c)) ?? 'APP';

    return {
      trxId: trxMatch[1],
      senderPhone: phoneMatch[0],
      amount: Number(amountMatch[1]),
      transactionType,
      channel,
      occurredAt: this.parseDate(cells[0] ?? ''),
    };
  }

  private parseDate(text: string): Date {
    // 10/06/2026 02:45 AM
    const m = text.match(
      /(\d{2})\/(\d{2})\/(\d{4})\s+(\d{1,2}):(\d{2})\s*(AM|PM)/i,
    );
    if (m) {
      let hour = Number(m[4]);
      const min = Number(m[5]);
      const ampm = m[6].toUpperCase();
      if (ampm === 'PM' && hour < 12) hour += 12;
      if (ampm === 'AM' && hour === 12) hour = 0;
      const d = new Date(
        Number(m[3]),
        Number(m[2]) - 1,
        Number(m[1]),
        hour,
        min,
      );
      if (!Number.isNaN(d.getTime())) return d;
    }

    const parsed = Date.parse(
      text.replace(/(\d{2})\/(\d{2})\/(\d{4})/, '$3-$2-$1'),
    );
    return Number.isNaN(parsed) ? new Date() : new Date(parsed);
  }
}
