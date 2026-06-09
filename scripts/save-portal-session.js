/**
 * একবার চালান — browser খুলবে, আপনি manually portal login + CAPTCHA করুন।
 * Dashboard দেখা মাত্র session save হবে; poller পরে CAPTCHA ছাড়াই scrape করবে।
 *
 * Usage: npm run portal:session
 *        npm run portal:session -- filo-bd
 */
const { chromium } = require('playwright');
const { PrismaClient } = require('@prisma/client');
const { existsSync, mkdirSync } = require('fs');
const { join } = require('path');

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

async function main() {
  const slug = process.argv[2] || 'filo-bd';
  const prisma = new PrismaClient();

  const merchant = await prisma.merchant.findUnique({
    where: { slug },
    include: { portalConfig: true },
  });

  if (!merchant?.portalConfig) {
    console.error(`Merchant "${slug}" বা portal config পাওয়া যায়নি`);
    process.exit(1);
  }

  const sessionDir = join(process.cwd(), 'storage', 'sessions');
  if (!existsSync(sessionDir)) mkdirSync(sessionDir, { recursive: true });
  const sessionFile = join(sessionDir, `${merchant.id}.json`);

  console.log(`\n🔐 Portal session save — ${merchant.name} (${slug})`);
  console.log(`   Login: https://merchantportal.bkash.com/login`);
  console.log(`   Email: ${merchant.portalConfig.username}`);
  console.log(`\n➡️  Browser খুলছে — CAPTCHA complete করে Log In করুন...\n`);

  const browser = await chromium.launch({
    headless: false,
    args: ['--disable-blink-features=AutomationControlled'],
  });

  const context = await browser.newContext({
    userAgent: USER_AGENT,
    viewport: { width: 1400, height: 900 },
    locale: 'en-US',
  });
  const page = await context.newPage();

  await page.goto('https://merchantportal.bkash.com/login', {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  });

  // Pre-fill credentials (user still completes CAPTCHA)
  const emailInput = page.locator('input[name="email"]').first();
  const passInput = page.locator('input[name="password"], input[type="password"]').first();
  if ((await emailInput.count()) > 0) {
    await emailInput.fill(merchant.portalConfig.username);
    await passInput.fill(merchant.portalConfig.password);
    console.log('   Email/password pre-filled — CAPTCHA complete করে Log In চাপুন');
  }

  // Wait up to 5 minutes for dashboard
  const deadline = Date.now() + 5 * 60 * 1000;
  let saved = false;

  while (Date.now() < deadline) {
    await page.waitForTimeout(2000);
    const url = page.url();
    const hasTable =
      (await page.locator('table tbody tr').count()) > 0;

    if (url.includes('/dashboard') || hasTable) {
      await context.storageState({ path: sessionFile });
      saved = true;
      console.log(`\n✅ Session saved: ${sessionFile}`);
      console.log('   এখন server restart করুন — poller auto scrape করবে\n');
      break;
    }
  }

  await browser.close();
  await prisma.$disconnect();

  if (!saved) {
    console.error('\n❌ Timeout — dashboard পাওয়া যায়নি। আবার চেষ্টা করুন।\n');
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
