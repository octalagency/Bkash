# bKash Portal Verifier — Merchant API Guide

> **API ছাড়া bKash Merchant Payment** — আপনার ওয়েবসাইট থেকে order তৈরি করুন, customer Merchant Payment করুক, প্ল্যাটফর্ম স্বয়ংক্রিয়ভাবে `merchantportal.bkash.com` থেকে verify করে order **PAID** করবে।

---

## সূচিপত্র

1. [কীভাবে কাজ করে](#১-কীভাবে-কাজ-করে)
2. [প্রয়োজনীয়তা](#২-প্রয়োজনীয়তা)
3. [Base URL](#৩-base-url)
4. [Authentication](#৪-authentication)
5. [ওয়েবসাইট Integration API](#৫-ওয়েবসাইট-integration-api-মূল)
6. [Order Status](#৬-order-status)
7. [সম্পূর্ণ Integration Flow](#৭-সম্পূর্ণ-integration-flow)
8. [কোড উদাহরণ](#৮-কোড-উদাহরণ)
9. [Dashboard API (JWT)](#৯-dashboard-api-jwt)
10. [Error Handling](#১০-error-handling)
11. [Production Checklist](#১১-production-checklist)
12. [FAQ](#১২-faq)

---

## ১. কীভাবে কাজ করে

```
আপনার ওয়েবসাইট
    │
    │  POST /api/orders  (x-merchant-key)
    ▼
Portal Verifier ──► checkout.html (customer redirect)
    │
    │  Customer: bKash App → Payment → আপনার Merchant SIM
    ▼
Poller (৩০ সেকেন্ড) ──► merchantportal.bkash.com scrape
    │
    │  Match: amount + sender phone
    ▼
Order status = PAID
```

**গুরুত্বপূর্ণ:**
- Customer **Send Money** ব্যবহার করবে না — শুধু **Merchant Payment**
- Customer **TrxID manually দেবে না**
- `customerPhone` অবশ্যই সেই নম্বর হতে হবে যেখান থেকে payment করা হবে
- Official bKash API (App Key/Secret) **লাগে না**

---

## ২. প্রয়োজনীয়তা

| আইটেম | বিবরণ |
|--------|--------|
| bKash Merchant SIM | Customer যে নম্বরে pay করবে (যেমন `01339008153`) |
| Merchant Portal access | `https://merchantportal.bkash.com/login` — Email ID + Password |
| Platform account | Register করে **API Key** নিন |
| Active account | Admin deactivate করলে API কাজ করবে না |

### Account খোলা

**UI:** `POST /merchant/register.html` অথবা API:

```http
POST /api/merchant/register
Content-Type: application/json

{
  "name": "Filo Bangladesh",
  "slug": "filo-bd",
  "loginEmail": "merchant@example.com",
  "loginPassword": "your-password",
  "merchantNumber": "01339008153",
  "portalUsername": "octalagency@gmail.com",
  "portalPassword": "portal-password"
}
```

**Response:**

```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIs...",
  "user": {
    "id": "cmq70ifm3000111hmgyulnka6",
    "role": "merchant",
    "email": "merchant@example.com"
  },
  "merchant": {
    "id": "...",
    "name": "Filo Bangladesh",
    "apiKey": "cmq70ifm3000111hmgyulnka6",
    "merchantNumber": "01339008153"
  }
}
```

API Key Dashboard-এও পাওয়া যায়: `/merchant/dashboard.html`

---

## ৩. Base URL

| Environment | URL |
|-------------|-----|
| Local | `http://localhost:3000` |
| Production | আপনার deploy URL (যেমন `https://pay.yourdomain.com`) |

সব endpoint relative path: `{BASE_URL}/api/...`

Production-এ server `.env`-এ `APP_URL` সেট করুন — `checkoutUrl` সঠিক domain পাবে।

---

## ৪. Authentication

দুই ধরনের auth:

### A) Website Integration — API Key (মূল)

ওয়েবসাইট/backend থেকে order তৈরি ও status check-এ ব্যবহার করুন।

```http
x-merchant-key: YOUR_MERCHANT_API_KEY
```

| Header | Required | Description |
|--------|----------|-------------|
| `x-merchant-key` | Yes | Dashboard থেকে পাওয়া unique key |
| `Content-Type` | POST-এ | `application/json` |

### B) Dashboard — JWT Bearer

Merchant panel ও order list-এর জন্য।

```http
Authorization: Bearer YOUR_JWT_TOKEN
```

Login:

```http
POST /api/auth/merchant/login
Content-Type: application/json

{
  "email": "merchant@example.com",
  "password": "your-password"
}
```

---

## ৫. ওয়েবসাইট Integration API (মূল)

### 5.1 Create Order

Customer-কে payment page-এ পাঠানোর জন্য order তৈরি করুন।

```http
POST /api/orders
x-merchant-key: YOUR_API_KEY
Content-Type: application/json
```

**Request body:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `amount` | number | Yes | BDT amount (minimum `1`) |
| `customerPhone` | string | Yes | `01XXXXXXXXX` — payment করবে যে নম্বর |
| `invoiceNumber` | string | No | আপনার invoice ID; না দিলে auto-generate |

**Example:**

```json
{
  "amount": 500,
  "customerPhone": "01712345678",
  "invoiceNumber": "ORD-2026-001"
}
```

**Success response (201):**

```json
{
  "orderId": "clx9abc123",
  "invoiceNumber": "ORD-2026-001",
  "amount": "500",
  "status": "AWAITING_PAYMENT",
  "customerPhone": "01712345678",
  "expiresAt": "2026-06-10T02:00:00.000Z",
  "checkoutUrl": "/checkout.html?orderId=clx9abc123"
}
```

**Next step:** Customer-কে `checkoutUrl`-এ redirect করুন। Production-এ full URL:

```
{APP_URL}/checkout.html?orderId={orderId}
```

---

### 5.2 Check Order Status

Payment complete হয়েছে কিনা জানতে poll করুন (প্রতি ৫–১০ সেকেন্ড)।

```http
GET /api/orders/{orderId}/status
```

**Authentication:** প্রয়োজন নেই (public read)

**Response:**

```json
{
  "id": "clx9abc123",
  "invoiceNumber": "ORD-2026-001",
  "amount": "500",
  "status": "PAID",
  "customerPhone": "01712345678",
  "matchedTrxId": "8N7A2B3C4D",
  "paidAt": "2026-06-10T01:35:00.000Z",
  "expiresAt": "2026-06-10T02:00:00.000Z",
  "merchant": {
    "id": "...",
    "name": "Filo Bangladesh",
    "slug": "filo-bd",
    "merchantNumber": "01339008153"
  }
}
```

`status === "PAID"` হলে order complete — customer-কে success page দেখান।

---

### 5.3 Payment Instructions

Checkout page-এ দেখানোর instruction text।

```http
GET /api/orders/{orderId}/pay-info
```

**Response:**

```json
{
  "orderId": "clx9abc123",
  "invoiceNumber": "ORD-2026-001",
  "amount": "500",
  "status": "AWAITING_PAYMENT",
  "customerPhone": "01712345678",
  "merchantNumber": "01339008153",
  "merchantName": "Filo Bangladesh",
  "instructions": [
    "bKash App খুলুন",
    "Payment (পেমেন্ট) মেনুতে যান — Send Money নয়",
    "Merchant নম্বর: 01339008153",
    "Amount: ৳ 500",
    "PIN দিয়ে confirm করুন",
    "এই নম্বর থেকেই পেমেন্ট করুন: 01712345678"
  ],
  "warning": "Send Money ব্যবহার করবেন না — শুধু Merchant Payment"
}
```

---

## ৬. Order Status

| Status | অর্থ |
|--------|------|
| `AWAITING_PAYMENT` | Order তৈরি, payment অপেক্ষা |
| `PAID` | Portal থেকে match হয়েছে |
| `EXPIRED` | `PAYMENT_WINDOW_MINUTES` (default 30 min) পেরিয়ে গেছে |
| `CANCELLED` | বাতিল |

---

## ৭. সম্পূর্ণ Integration Flow

### Step 1 — Checkout-এ order তৈরি

```javascript
const BASE = 'https://pay.yourdomain.com';
const API_KEY = 'YOUR_MERCHANT_API_KEY';

async function startPayment(amount, customerPhone, invoiceNumber) {
  const res = await fetch(`${BASE}/api/orders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-merchant-key': API_KEY,
    },
    body: JSON.stringify({ amount, customerPhone, invoiceNumber }),
  });

  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.message);
  }

  return res.json();
}
```

### Step 2 — Customer redirect

```javascript
const order = await startPayment(500, '01712345678', 'ORD-001');
window.location.href = `${BASE}${order.checkoutUrl}`;
```

### Step 3 — Status poll (success page বা checkout page)

```javascript
async function waitForPayment(orderId, maxAttempts = 60) {
  for (let i = 0; i < maxAttempts; i++) {
    const res = await fetch(`${BASE}/api/orders/${orderId}/status`);
    const data = await res.json();

    if (data.status === 'PAID') return data;
    if (data.status === 'EXPIRED') throw new Error('Payment window expired');

    await new Promise((r) => setTimeout(r, 5000));
  }
  throw new Error('Payment timeout');
}
```

### Step 4 — Order fulfill

`PAID` পেলে আপনার সিস্টেমে order confirm করুন (`matchedTrxId` save করতে পারেন)।

> **নোট:** বর্তমানে webhook নেই — server-side polling ব্যবহার করুন।

---

## ৮. কোড উদাহরণ

### cURL

```bash
# Create order
curl -X POST https://pay.yourdomain.com/api/orders \
  -H "Content-Type: application/json" \
  -H "x-merchant-key: YOUR_API_KEY" \
  -d '{"amount": 500, "customerPhone": "01712345678"}'

# Check status
curl https://pay.yourdomain.com/api/orders/ORDER_ID/status
```

### PHP

```php
<?php
$base = 'https://pay.yourdomain.com';
$apiKey = 'YOUR_API_KEY';

$ch = curl_init("$base/api/orders");
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_HTTPHEADER => [
        'Content-Type: application/json',
        "x-merchant-key: $apiKey",
    ],
    CURLOPT_POSTFIELDS => json_encode([
        'amount' => 500,
        'customerPhone' => '01712345678',
        'invoiceNumber' => 'ORD-001',
    ]),
    CURLOPT_RETURNTRANSFER => true,
]);
$res = json_decode(curl_exec($ch), true);
curl_close($ch);

header('Location: ' . $base . $res['checkoutUrl']);
```

### Node.js (Express)

```javascript
app.post('/pay/bkash', async (req, res) => {
  const { amount, phone, invoice } = req.body;
  const r = await fetch(`${process.env.VERIFIER_URL}/api/orders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-merchant-key': process.env.VERIFIER_API_KEY,
    },
    body: JSON.stringify({
      amount: Number(amount),
      customerPhone: phone,
      invoiceNumber: invoice,
    }),
  });
  const order = await r.json();
  if (!r.ok) return res.status(400).json(order);
  res.redirect(`${process.env.VERIFIER_URL}${order.checkoutUrl}`);
});
```

### Shopin / Custom store (concept)

```javascript
// Checkout complete হলে
const pay = await fetch(`${VERIFIER_URL}/api/orders`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-merchant-key': process.env.VERIFIER_API_KEY,
  },
  body: JSON.stringify({
    amount: orderTotal,
    customerPhone: customer.phone,
    invoiceNumber: order.orderNumber,
  }),
}).then((r) => r.json());

window.location.href = `${VERIFIER_URL}${pay.checkoutUrl}`;
```

---

## ৯. Dashboard API (JWT)

Merchant panel-এর জন্য — ওয়েবসাইট checkout-এ সাধারণত লাগে না।

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `GET` | `/api/merchant/dashboard` | JWT | Stats, API key, integration snippets |
| `GET` | `/api/merchant/orders` | JWT | সাম্প্রতিক ৫০টি order |
| `GET` | `/api/auth/me` | JWT | Current session |
| `POST` | `/api/auth/merchant/login` | — | Login |

**Dashboard response (সংক্ষিপ্ত):**

```json
{
  "name": "Filo Bangladesh",
  "merchantNumber": "01339008153",
  "apiKey": "cmq70ifm3000111hmgyulnka6",
  "portalEnabled": true,
  "stats": {
    "totalOrders": 10,
    "paidOrders": 8,
    "awaitingOrders": 1,
    "transactions": 12
  },
  "integration": {
    "createOrderUrl": "https://pay.yourdomain.com/api/orders",
    "checkoutUrlPattern": "https://pay.yourdomain.com/checkout.html?orderId={orderId}",
    "header": "x-merchant-key",
    "exampleJs": "...",
    "exampleCurl": "..."
  }
}
```

---

## ১০. Error Handling

| HTTP | Message | কারণ |
|------|---------|------|
| `401` | `Missing merchant API key` | `x-merchant-key` header নেই |
| `401` | `Invalid merchant API key` | ভুল key বা account inactive |
| `400` | Validation error | `customerPhone` format ভুল, `amount` < 1 |
| `409` | `Invoice number already exists` | Duplicate `invoiceNumber` |
| `404` | `Order not found` | ভুল `orderId` |

Validation error example:

```json
{
  "statusCode": 400,
  "message": [
    "customerPhone must be a valid Bangladesh mobile number"
  ],
  "error": "Bad Request"
}
```

---

## ১১. Production Checklist

- [ ] `APP_URL` production domain-এ set করুন
- [ ] `JWT_SECRET` strong random string (৩২+ chars)
- [ ] HTTPS enable করুন
- [ ] API Key server-side রাখুন — frontend JS-এ expose করবেন না
- [ ] Portal credentials সঠিক (`merchantportal.bkash.com` email, phone নয়)
- [ ] Server চালু রাখুন — poller বন্ধ থাকলে verify হবে না
- [ ] Test: order → pay → `PAID` within ~1–2 minutes

**Environment variables (merchant-facing):**

```env
VERIFIER_URL=https://pay.yourdomain.com
VERIFIER_API_KEY=your-merchant-api-key
```

---

## ১২. FAQ

**Q: App Key / App Secret লাগবে?**  
A: না। শুধু Merchant SIM + portal login + platform API key।

**Q: Customer TrxID দেবে?**  
A: না। Amount + phone automatic match।

**Q: Send Money কাজ করবে?**  
A: না। শুধু Merchant Payment (Payment মেনু)।

**Q: Webhook আছে?**  
A: এখনো নেই। `GET /api/orders/:id/status` poll করুন।

**Q: একই invoice দুইবার?**  
A: `invoiceNumber` unique হতে হবে — না দিলে auto ID generate হয়।

**Q: Payment কতক্ষণ valid?**  
A: Default ৩০ মিনিট (`PAYMENT_WINDOW_MINUTES`)।

---

## Quick Reference

```
Register:     POST /api/merchant/register
Login:        POST /api/auth/merchant/login
Create order: POST /api/orders          (x-merchant-key)
Status:       GET  /api/orders/:id/status
Pay info:     GET  /api/orders/:id/pay-info
Dashboard:    GET  /api/merchant/dashboard  (Bearer JWT)
```

**Merchant panel:** `/merchant/dashboard.html`  
**API guide (web):** `/merchant/api-guide.html`  
**Test checkout:** `/checkout.html?demo=1`

---

*bKash Portal Verifier — Merchant API v1*
