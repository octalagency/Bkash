const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
  });
  await page.goto('https://merchantportal.bkash.com/login', {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  });
  await page.waitForTimeout(8000);

  const inputs = await page.locator('input').evaluateAll((els) =>
    els.map((e) => ({
      type: e.type,
      name: e.name,
      id: e.id,
      placeholder: e.placeholder,
      aria: e.getAttribute('aria-label'),
    })),
  );
  const buttons = await page.locator('button').evaluateAll((els) =>
    els.map((e) => ({ text: e.textContent?.trim(), type: e.type })),
  );

  console.log('URL:', page.url());
  console.log('Title:', await page.title());
  console.log('Inputs:', JSON.stringify(inputs, null, 2));
  console.log('Buttons:', JSON.stringify(buttons, null, 2));
  const body = await page.textContent('body');
  console.log('Body snippet:', body?.slice(0, 800));

  await browser.close();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
