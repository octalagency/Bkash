import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { AutoMatcherService } from '../matcher/auto-matcher.service';
import { PortalScraper } from './portal.scraper';

@Injectable()
export class PortalPoller {
  private readonly logger = new Logger(PortalPoller.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly scraper: PortalScraper,
    private readonly matcher: AutoMatcherService,
  ) {}

  /** Session cookie fresh রাখে — ২৪/৭ portal logged-in state */
  @Cron(CronExpression.EVERY_5_MINUTES)
  async keepAliveAllMerchants() {
    const merchants = await this.prisma.merchant.findMany({
      where: { isActive: true, portalConfig: { isEnabled: true } },
      select: { id: true, slug: true },
    });

    for (const merchant of merchants) {
      if (!this.scraper.hasSession(merchant.id)) continue;
      const ok = await this.scraper.keepAliveSession(merchant.id);
      if (ok) {
        this.logger.debug(`Portal keepalive OK: ${merchant.slug}`);
      }
    }
  }

  /** প্রতি ১০ সেকেন্ডে dashboard reload → নতুন payment detect */
  @Cron('*/10 * * * * *')
  async pollAllMerchants() {
    if (this.running) return;
    this.running = true;

    try {
      await this.matcher.expireOldOrders();

      const merchants = await this.prisma.merchant.findMany({
        where: { isActive: true, portalConfig: { isEnabled: true } },
        include: { portalConfig: true },
      });

      for (const merchant of merchants) {
        if (!merchant.portalConfig) continue;
        if (!this.scraper.hasSession(merchant.id)) {
          this.logger.warn(
            `Merchant ${merchant.slug}: portal session নেই — npm run portal:session`,
          );
          continue;
        }
        await this.scrapeMerchant(merchant.id, merchant.merchantNumber, {
          username: merchant.portalConfig.username,
          password: merchant.portalConfig.password,
        });
      }
    } catch (error) {
      this.logger.error(
        'Portal poll failed',
        error instanceof Error ? error.stack : error,
      );
    } finally {
      this.running = false;
    }
  }

  async scrapeMerchant(
    merchantId: string,
    merchantNumber: string,
    credentials: { username: string; password: string },
  ) {
    try {
      const rows = await this.scraper.scrapeTransactions(merchantId, credentials);
      const matched = await this.matcher.upsertAndMatch(
        merchantId,
        merchantNumber,
        rows,
      );
      this.logger.log(
        `Merchant ${merchantId}: scraped ${rows.length}, matched ${matched}`,
      );
      return { scraped: rows.length, matched };
    } catch (error) {
      this.logger.error(
        `Scrape failed for merchant ${merchantId}: ${
          error instanceof Error ? error.message : error
        }`,
      );
      return { scraped: 0, matched: 0, error: true };
    }
  }
}
