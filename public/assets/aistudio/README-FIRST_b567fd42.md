# بوته — بستهٔ انتقال به AI Studio

آخرین نسخهٔ کامل پروژه: بک‌اند **v13.4**، فرانت **v12.11** (۲۰۲۶-۱۱-۰۸).

## داخل بسته چیست

| پوشه | محتوا |
|---|---|
| `backend/` | `server.js` (کل API)، `package.json`، `package-lock.json`، `.env.example` |
| `frontend/src/` | `index.source.html` (سورس UI)، `build-site.js`، `vendor/` (React + Babel)، `tailwind.css`، پوشهٔ `pwa/` |
| `frontend/dist/` | `index.html` ساخته‌شده، `sw.js`، `manifest.webmanifest`، `icons/` |
| `docs/` | راهنمای فارسی استقرار و ملی‌پیامک |
| `deploy-zips/` | زیپ‌های آمادهٔ آپلود در لیارا (بک‌اند و سایت) |
| `CONTEXT.md` | مرجع فنی: مسیرها، مدل داده، جریان پیامک، متغیرها، محدودیت‌ها |

## چطور در AI Studio استفاده کنم

1. **آشنایی اول:** اول `CONTEXT.md` را بده و بگو «این مرجع پروژه است، تغییرات بعدی را بر همین اساس انجام بده».
2. **فایل‌های اصلی را آپلود کن:**
   - برای کار روی رابط کاربری: `frontend/src/index.source.html` (و در صورت نیاز `frontend/src/build-site.js`).
   - برای کار روی API و پیامک: `backend/server.js`.
3. **اگر حجم فایل مشکل داشت:** `frontend/src/vendor/` را آپلود نکن؛ فقط `index.source.html` و `build-site.js` کافی است. React/Babel لازم نیست در AI Studio.
4. **خروجی را کجا برگردانم:** هر تغییری در `index.source.html` را بعد از دریافت، با `node build-site.js` دوباره بساز تا `frontend/dist/index.html` به‌روز شود، بعد زیپ سایت را در لیارا آپلود کن.

## هشدارهای مهم که باید به AI Studio بدهی

- فرانت **تک‌فایلی** است؛ نباید به CDN یا فایل‌های جانبی وابسته شود (روی برخی شبکه‌ها صفحه سفید می‌شود).
- `server.js` از Mongoose استفاده نمی‌کند؛ داده‌ها کلید-مقدار در یک کالکشن (`boteh_data`) ذخیره می‌شوند. همین الگو را حفظ کن.
- جریان پیامک را عوض نکن بدون خواندن بخش «جریان پیامک» در `CONTEXT.md`: پیام‌های خودکار باید همیشه با پترن بروند، وگرنه خطای ۱۱ برمی‌گردد.
- مقدار `MELIPAYAMAK_PATTERN_METHOD=rest` را تغییر نده؛ متد SOAP فقط جایگزین اضطراری است.
- کلیدهای API و رمزها در بسته نیستند؛ در `.env` سرور تنظیم می‌شوند.

## اجرای محلی بک‌اند

```bash
cd backend
npm ci
# فایل .env را از .env.example بساز و مقادیر را بگذار
node server.js
# سپس: http://localhost:3000/health
```

## اجرای محلی فرانت

```bash
cd frontend/src
node build-site.js
# فایل خروجی: frontend/dist/index.html (می‌توانی مستقیم در مرورگر باز کنی)
```
