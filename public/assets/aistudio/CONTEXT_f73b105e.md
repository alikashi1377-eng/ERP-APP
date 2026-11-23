# CONTEXT — پروژهٔ بوته (برای ادامه در AI Studio)

مرجع فنی کوتاه و دقیق از وضعیت کد در تاریخ ۲۰۲۶-۱۱-۰۸.

## نسخه‌ها

| بخش | نسخه |
|---|---|
| بک‌اند | v13.4 (`backend/server.js`) |
| فرانت (build) | v12.11 (`frontend/dist/index.html`) |
| سرویس‌ورکر | `boteh-shell-v12.11` |

## پشتهٔ فناوری

- **بک‌اند:** Node.js + Express + MongoDB (درایور رسمی `mongodb`، بدون Mongoose)، `fetch` بومی، احراز هویت با توکن HMAC و هش PBKDF2.
- **فرانت:** React 18 + ReactDOM + Tailwind، همه داخل **یک فایل** `index.html` باندل شده (بدون CDN)، به‌همراه PWA (manifest + service worker + آیکن‌ها).
- **میزبانی فعلی:** لیارا (بک‌اند Node + سایت استاتیک). دامنه‌ها: `boutehapp.ir` و `api.boutehapp.ir`.

## ساختار پوشه‌ها

```
backend/
  server.js            کل بک‌اند (تک‌فایل)
  package.json         وابستگی‌ها: express, cors, mongodb
  .env.example         همهٔ متغیرهای محیطی
frontend/
  src/index.source.html  سورس اصلی UI (JSX + منطق)
  src/build-site.js      اسکریپت ساخت تک‌فایل
  src/vendor/            react, react-dom, babel (UMD)
  src/tailwind.css       CSS آمادهٔ Tailwind
  src/pwa/               manifest + sw + آیکن‌ها (منبع)
  dist/index.html        خروجی نهایی (همان چیزی که روی سرور است)
docs/                  راهنماهای فارسی
deploy-zips/           زیپ‌های آمادهٔ آپلود در لیارا
```

## ساخت فرانت

```bash
cd frontend/src
node build-site.js
# خروجی: ../dist/index.html
```

اگر کلاس Tailwind جدیدی اضافه شد: `node build-site.js --with-tailwind` (نیازمند `tailwindcss@3.4.16`).

## مدل داده (MongoDB)

دیتابیس `DB_NAME`، یک کالکشن `boteh_data`، به‌صورت کلید-مقدار:

| کلید | محتوا |
|---|---|
| `boteh-users` | آرایهٔ کاربران: `id, code, name, role, location, passwordHash, salt` |
| `boteh-central-orders` | آرایهٔ سفارش‌ها |
| `boteh-sms-settings` | تنظیمات پیامک (قالب‌ها، گیرندگان، پترن‌ها) |
| `boteh-sms-log` | لاگ ارسال‌ها |

ساختار سفارش:

```js
{
  id, clientId, sourceLocation, sourceLabel, requestedBy,
  createdAt /* fa-IR */, createdAtMs, status, /* "در انتظار بررسی" */
  items: [{ itemId, name, unit, quantity }],
  history: [{ status, at, by }]
}
```

نقش‌ها: `ceo` (مدیرعامل)، `branch_manager` (سرپرست شعبه)، `staff` (کارمند).
شعبه‌ها: `branch1`، `central`، `warehouse` (برچسب فارسی در `LOCATIONS`).

## API

همهٔ مسیرها زیر `/api` و به‌جز `/health` و `/api/auth/login` نیازمند هدر `Authorization: Bearer <token>` هستند.

| متد | مسیر | کار |
|---|---|---|
| GET | `/health` | وضعیت نسخه/DB/پیامک |
| POST | `/api/auth/login` | ورود با `code`, `password`, `role`, `location` |
| POST | `/api/auth/bootstrap-manager` | ساخت اولین مدیر با `BOOTSTRAP_MANAGER_CODE/PASSWORD` |
| POST | `/api/auth/change-password` | تغییر رمز |
| GET | `/api/auth/me` | کاربر جاری |
| GET/POST | `/api/orders` | فهرست/ثبت سفارش |
| PATCH | `/api/orders/:id` | تغییر وضعیت (ارسال/دریافت) + پیامک خودکار |
| GET/POST/PATCH/DELETE | `/api/users`, `/api/users/:id` | مدیریت کاربران |
| GET | `/api/users/public` | فهرست ساده برای انتخاب |
| POST | `/api/inventory/:loc/quantities` | به‌روزرسانی موجودی یک شعبه |
| GET | `/api/sms/status` | وضعیت پیامک + `patterns` + `patternMethod` |
| GET | `/api/sms/recipients` | گیرندگان ذخیره‌شده |
| GET | `/api/sms/log` | لاگ ارسال |
| POST | `/api/sms/send` | ارسال دستی/با پترن |
| POST | `/api/sms/test-pattern` | تست پترن |
| GET/PUT/DELETE | `/api/storage/:key` | ذخیره‌سازی عمومی JSON (شامل تنظیمات پیامک) |

## جریان پیامک (مهم‌ترین بخش)

```
sendSms({to, message, order, kind, pattern})
   ├─ اگر pattern.bodyId معتبر باشد → providerSendPattern()   [خط خدماتی/پترن]
   ├─ اگر پیام «خودکار» باشد و پترن نداشته باشد → blocked (ارسال نمی‌شود)
   └─ در غیر این صورت → providerSend()                        [متن آزاد با SMS_SENDER]
```

- `mode` هر رکورد لاگ: `pattern` | `plain` | `blocked`.
- برای پیام‌های خودکار (`kind` با پیشوند `auto:`) اگر پترن نباشد و `SMS_ALLOW_PLAIN_AUTO=false` باشد، ارسال متوقف می‌شود.
- در `POST /api/sms/send`:
  - اگر `kind` یکی از `order_created` / `order_shipped` / `order_received` باشد، همان پترن استفاده می‌شود.
  - اگر `kind == "manual"` باشد، متن آزاد ارسال می‌شود.
  - اگر `kind` خالی باشد، از وضعیت سفارش حدس زده می‌شود.

### ملی‌پیامک

| مورد | مقدار |
|---|---|
| روش پترن | REST — `POST https://rest.payamak-panel.com/api/SendSMS/BaseServiceNumber` |
| پارامترها | `username`, `password` (=کلید API), `text`, `to`, `bodyId` — **بدون `from`** |
| شکل `text` | یک رشته، متغیرها با `;` جدا |
| روش جایگزین | SOAP `https://api.payamak-panel.com/post/send.asmx` با `SendByBaseNumber` و `text` آرایه‌ای |
| خط ارسال | پترن از خط خدماتی `9982004676` می‌رود؛ متن آزاد از `SMS_SENDER=50004001201042` |
| محدودیت | هر درخواست فقط یک گیرنده |

نگاشت متغیرها: `{0}` کد پیگیری، `{1}` نام شعبه، `{2}` فهرست اقلام، `{3}` تعداد اقلام، `{4}` وضعیت، `{5}` تاریخ/ساعت.
پترن‌های فعال: `573289` (ثبت درخواست)، `573291` (ارسال سفارش).

خطاهای رایج: `-4` BodyId نامعتبر/تأییدنشده، `-5` ناسازگاری تعداد یا ترتیب متغیرها، `-109` محدودیت IP، `-110` نیاز به ApiKey، `11` ارسال نشد (خط تبلیغاتی + گیرندهٔ فیلترشده).

## متغیرهای محیطی

```
PORT
MONGODB_URI
DB_NAME
SESSION_SECRET
ALLOWED_ORIGIN          # با کاما جدا شود
BOOTSTRAP_MANAGER_CODE
BOOTSTRAP_MANAGER_PASSWORD

SMS_PROVIDER            # melipayamak | kavenegar | smsir | custom | none
SMS_API_KEY
SMS_SENDER
SMS_DRY_RUN
SMS_RETRY
SMS_ALLOW_PLAIN_AUTO    # پیش‌فرض false

MELIPAYAMAK_USERNAME
MELIPAYAMAK_PATTERN_METHOD   # rest | soap  (پیش‌فرض rest)
MELIPAYAMAK_PATTERN_URL
MELIPAYAMAK_SOAP_URL

SMS_CUSTOM_URL
SMS_CUSTOM_METHOD
SMS_CUSTOM_HEADERS
SMS_CUSTOM_BODY
```

## فرانت — نکات پیاده‌سازی

- `SmsModal` یک state به نام `smsKind` دارد که با `defaultKind` مقدار می‌گیرد؛ دکمه‌های «قالب ارسال» و «قالب دریافت» هم متن و هم `smsKind` را عوض می‌کنند و همین مقدار در payload به بک‌اند می‌رود.
- صف ارسال آفلاین: سفارش‌های ثبت‌نشده در `localStorage` می‌مانند و با `clientId` یکتا از ثبت تکراری جلوگیری می‌شود.
- سرویس‌ورکر نسخهٔ کش را در `sw.js` نگه می‌دارد؛ با هر انتشار باید بالا برود.

## محدودیت‌ها و باگ‌های شناخته‌شده

1. پیام آزاد (متن دلخواه) روی خط تبلیغاتی برای شماره‌های فیلترشده تحویل نمی‌شود؛ فقط پترن کار می‌کند.
2. متن پترن ۵۷۳۲۹۱ «از شعبه {1}» است و `{1}` مقدار «شعبه ۱» می‌گیرد → «شعبه شعبه ۱». راه‌حل: کوتاه‌کردن مقدار متغیر.
3. ارسال تکراری در فاصلهٔ کوتاه به یک شماره ممکن است فیلتر اسپم اپراتور را فعال کند؛ محافظ ضدتکرار وجود ندارد.
4. `npm` package رسمی `melipayamak-api@0.1.0` روی Node 22 لود نمی‌شود و متد `sendByBaseNumber` را ندارد؛ به همین دلیل درخواست‌ها مستقیم با `fetch` ساخته می‌شوند.
