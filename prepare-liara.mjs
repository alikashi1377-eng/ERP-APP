import fs from "fs";
import path from "path";
import zlib from "zlib";
import { fileURLToPath } from "url";
import * as esbuild from "esbuild";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const backendSrc = path.resolve(__dirname, "public/assets/aistudio/03-server_646f1a75.js");
const frontendSrc = path.resolve(__dirname, "public/assets/aistudio/04-index.source_1ef476c1.html");
const pkgSrc = path.resolve(__dirname, "public/assets/aistudio/05-package_d8788227.json");
const envSrc = path.resolve(__dirname, "public/assets/aistudio/06-env.example_e2fa0811.txt");
const logoPng = path.resolve(__dirname, "public/assets/aistudio/download_c554fe1d.png");

const outBackendDir = path.resolve(__dirname, "liara-export/backend");
const outFrontendDir = path.resolve(__dirname, "liara-export/frontend/src");
const outFrontendDistDir = path.resolve(__dirname, "liara-export/frontend/dist");
const outZipDir = path.resolve(__dirname, "public/deploy-zips");

fs.mkdirSync(outBackendDir, { recursive: true });
fs.mkdirSync(outFrontendDir, { recursive: true });
fs.mkdirSync(path.join(outFrontendDistDir, "icons"), { recursive: true });
fs.mkdirSync(outZipDir, { recursive: true });

if (fs.existsSync(pkgSrc)) {
  fs.copyFileSync(pkgSrc, path.join(outBackendDir, "package.json"));
}
if (fs.existsSync(envSrc)) {
  fs.copyFileSync(envSrc, path.join(outBackendDir, ".env.example"));
}

/* =========================================================================
 * Helper: Pure Node.js Standard ZIP Archive Builder (Deflate + CRC32)
 * ========================================================================= */
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * entries: Array<{ name: string, data: Buffer | string }>
 */
function buildZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name.replace(/\\/g, "/"), "utf8");
    const rawBuf = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data), "utf8");
    const crc = crc32(rawBuf);
    const deflated = zlib.deflateRawSync(rawBuf, { level: 9 });
    const useDeflate = deflated.length < rawBuf.length;
    const compBuf = useDeflate ? deflated : rawBuf;
    const method = useDeflate ? 8 : 0;

    // Local file header (30 bytes + name)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 flag
    localHeader.writeUInt16LE(method, 8); // compression method
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0x5821, 12); // mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compBuf.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localParts.push(localHeader, nameBuf, compBuf);

    // Central directory header (46 bytes + name)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE((3 << 8) | 20, 4); // version made by: Unix (3), spec 2.0
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x5821, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compBuf.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk number
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE((0o100644 << 16) >>> 0, 38); // external attrs: regular file rw-r--r--
    centralHeader.writeUInt32LE(offset, 42); // relative offset

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compBuf.length;
  }

  const centralSize = centralParts.reduce((acc, b) => acc + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

/* =========================================================================
 * 1) Patch backend/server.js -> v13.7
 * ========================================================================= */
if (fs.existsSync(backendSrc)) {
  let serverCode = fs.readFileSync(backendSrc, "utf8");

  serverCode = serverCode.replace('const VERSION = "v13.4";', 'const VERSION = "v13.7";');
  serverCode = serverCode.replace(
    'const KEY_SMS_LOG = "boteh-sms-log";',
    `const KEY_SMS_LOG = "boteh-sms-log";
const KEY_CATALOG_META = "boteh-catalog-meta";
const KEY_WASTE_LOG = "boteh-waste-log";
const KEY_AUDIT_LOG = "boteh-audit-log";
const KEY_BRAND_CONFIG = "boteh-brand-config";
const KEY_HR_DATA = "boteh-hr-data";`
  );

  // Add multiPartSms & partCharLimit to DEFAULT_SMS_SETTINGS
  serverCode = serverCode.replace(
    `  autoOnShip: false,
  autoOnReceive: false,`,
    `  autoOnShip: false,
  autoOnReceive: false,
  multiPartSms: true,
  partCharLimit: 140,`
  );

  // Add KEY_CATALOG_META, KEY_WASTE_LOG, KEY_AUDIT_LOG, KEY_BRAND_CONFIG, KEY_HR_DATA read/write permissions
  serverCode = serverCode.replace(
    `  if (key === KEY_SMS_SETTINGS) return true;              // فقط خواندن تنظیمات پیامک`,
    `  if (key === KEY_SMS_SETTINGS || key === KEY_CATALOG_META || key === KEY_BRAND_CONFIG || key === KEY_HR_DATA) return true; // خواندن تنظیمات پیامک، دسته‌ها، برند و منابع انسانی
  if (key === KEY_WASTE_LOG || key === KEY_AUDIT_LOG) return true; // مشاهده گزارش ضایعات و حسابرسی`
  );
  serverCode = serverCode.replace(
    `  if (key === KEY_SMS_SETTINGS || key === KEY_SMS_LOG) return false;   // فقط مدیرعامل`,
    `  if (key === KEY_CATALOG_META) return isBranchManager(u);
  if (key === KEY_WASTE_LOG || key === KEY_AUDIT_LOG || key === KEY_HR_DATA) return true; // ثبت ضایعات، لاگ انبارگردانی و داده‌های منابع انسانی/چک‌لیست
  if (key === KEY_SMS_SETTINGS || key === KEY_SMS_LOG || key === KEY_BRAND_CONFIG) return false;   // فقط مدیرعامل`
  );

  // Update applyInventoryDelta to respect shippedQty and receivedQty
  serverCode = serverCode.replace(
    `  for (const line of orderLines || []) {
    const qty = Number(line?.quantity) || 0;`,
    `  for (const line of orderLines || []) {
    const rawQty =
      direction < 0
        ? line?.shippedQty !== undefined
          ? Number(line.shippedQty)
          : Number(line?.quantity)
        : line?.receivedQty !== undefined
        ? Number(line.receivedQty)
        : line?.shippedQty !== undefined
        ? Number(line.shippedQty)
        : Number(line?.quantity);
    const qty = Number.isFinite(rawQty) ? rawQty : 0;`
  );

  // Update POST /api/inventory/:loc/quantities to support dynamic locations from KEY_BRAND_CONFIG
  serverCode = serverCode.replace(
    `    const loc = req.params.loc;
    if (!LOCATIONS[loc]) return res.status(400).json({ error: "invalid_location" });`,
    `    const loc = req.params.loc;
    let allowedLocs = { ...LOCATIONS };
    try {
      const bcRaw = await storeGet(KEY_BRAND_CONFIG);
      if (bcRaw) {
        const bc = JSON.parse(bcRaw);
        if (bc?.locations && typeof bc.locations === "object") {
          allowedLocs = { ...allowedLocs, ...bc.locations };
        }
      }
    } catch {}
    if (!allowedLocs[loc]) return res.status(400).json({ error: "invalid_location" });`
  );

  // Update PATCH /api/orders/:id to accept partial fulfillment items and note
  serverCode = serverCode.replace(
    `    const nextStatus = t.to;
    const prevStatus = cur.status;
    cur.status = nextStatus;
    cur.history = Array.isArray(cur.history) ? cur.history : [];
    cur.history.push({ status: nextStatus, at: nowLabel(), by: req.user.name });`,
    `    const customItems = Array.isArray(req.body?.items) ? req.body.items : null;
    const actionNote = String(req.body?.note || "").trim();
    const nextStatus = t.to;
    const prevStatus = cur.status;
    cur.status = nextStatus;
    if (customItems && customItems.length) {
      cur.items = cur.items.map((orig) => {
        const match = customItems.find(
          (c) =>
            (c.itemId && orig.itemId && String(c.itemId) === String(orig.itemId)) ||
            String(c.name || "").trim() === String(orig.name || "").trim()
        );
        if (!match) return orig;
        return {
          ...orig,
          ...(match.shippedQty !== undefined ? { shippedQty: Math.max(0, Number(match.shippedQty) || 0) } : {}),
          ...(match.receivedQty !== undefined ? { receivedQty: Math.max(0, Number(match.receivedQty) || 0) } : {}),
          ...(match.discrepancyNote !== undefined ? { discrepancyNote: String(match.discrepancyNote || "") } : {}),
        };
      });
    }
    if (actionNote) {
      if (action === "ship" || action === "quick_ship") cur.shipNote = actionNote;
      if (action === "receive") cur.receiveNote = actionNote;
    }
    const hasDiscrepancy = (cur.items || []).some(
      (it) =>
        (it.shippedQty !== undefined && Number(it.shippedQty) !== Number(it.quantity)) ||
        (it.receivedQty !== undefined && Number(it.receivedQty) !== Number(it.shippedQty ?? it.quantity))
    );
    if (hasDiscrepancy) cur.hasDiscrepancy = true;
    cur.history = Array.isArray(cur.history) ? cur.history : [];
    cur.history.push({
      status: nextStatus,
      at: nowLabel(),
      by: req.user.name,
      ...(actionNote ? { note: actionNote } : {}),
    });`
  );

  // Replace orderVars with shortBranchLabel + splitOrderItemsIntoChunks + splitPlainMessage
  serverCode = serverCode.replace(
    `function orderVars(order) {
  const items = (order?.items || []).map((l) => \`\${l.name} ×\${l.quantity}\${l.unit ? " " + l.unit : ""}\`);
  let itemsText = items.join("، ");
  if (itemsText.length > 160) itemsText = itemsText.slice(0, 157) + "…";
  return {
    branch: order?.sourceLabel || LOCATIONS[order?.sourceLocation] || "شعبه",
    code: String(order?.id || "").slice(-6).toUpperCase(),
    count: (order?.items || []).length,
    items: itemsText,
    status: order?.status || "",
    date: new Date().toLocaleString("fa-IR", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }),
  };
}`,
    `function shortBranchLabel(label) {
  const s = String(label || "").trim();
  return s.replace(/^شعبه\\s+/u, "").trim() || s;
}
function splitOrderItemsIntoChunks(items, maxChunkLen = 140) {
  const formatted = (items || []).map(
    (l) => \`\${l.name} ×\${l.quantity}\${l.unit ? " " + l.unit : ""}\`
  );
  if (!formatted.length) return ["—"];
  const full = formatted.join("، ");
  if (full.length <= maxChunkLen) return [full];
  const rawChunks = [];
  let current = "";
  const effectiveMax = Math.max(40, maxChunkLen - 12);
  for (const part of formatted) {
    const candidate = current ? \`\${current}، \${part}\` : part;
    if (candidate.length <= effectiveMax) {
      current = candidate;
    } else {
      if (current) rawChunks.push(current);
      current = part.length > effectiveMax ? part.slice(0, effectiveMax) : part;
    }
  }
  if (current) rawChunks.push(current);
  if (rawChunks.length <= 1) return rawChunks;
  return rawChunks.map((ch, idx) => \`(بخش \${idx + 1}/\${rawChunks.length}) \${ch}\`);
}
function splitPlainMessage(text, maxChunkLen = 150) {
  const clean = String(text || "").trim();
  if (!clean) return [];
  if (clean.length <= maxChunkLen) return [clean];
  const words = clean.split(/\\s+/);
  const rawChunks = [];
  let current = "";
  const effectiveMax = Math.max(40, maxChunkLen - 12);
  for (const w of words) {
    const candidate = current ? \`\${current} \${w}\` : w;
    if (candidate.length <= effectiveMax) {
      current = candidate;
    } else {
      if (current) rawChunks.push(current);
      if (w.length > effectiveMax) {
        let rem = w;
        while (rem.length > effectiveMax) {
          rawChunks.push(rem.slice(0, effectiveMax));
          rem = rem.slice(effectiveMax);
        }
        current = rem;
      } else {
        current = w;
      }
    }
  }
  if (current) rawChunks.push(current);
  if (rawChunks.length <= 1) return rawChunks;
  return rawChunks.map((ch, idx) => \`(\${idx + 1}/\${rawChunks.length}) \${ch}\`);
}
function orderVars(order, stripBranchPrefix = false, customItemsText) {
  const items = (order?.items || []).map((l) => \`\${l.name} ×\${l.quantity}\${l.unit ? " " + l.unit : ""}\`);
  let itemsText = customItemsText !== undefined ? customItemsText : items.join("، ");
  if (customItemsText === undefined && itemsText.length > 160) itemsText = itemsText.slice(0, 157) + "…";
  const rawBranch = order?.sourceLabel || LOCATIONS[order?.sourceLocation] || "شعبه";
  return {
    branch: stripBranchPrefix ? shortBranchLabel(rawBranch) : rawBranch,
    code: String(order?.id || "").slice(-6).toUpperCase(),
    count: (order?.items || []).length,
    items: itemsText,
    status: order?.status || "",
    date: new Date().toLocaleString("fa-IR", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }),
  };
}`
  );

  // Add 60-second anti-duplicate SMS guard + multi-part helper sendMultiPartOrderSms
  serverCode = serverCode.replace(
    `const smsRate = new Map();`,
    `const SMS_DEDUP_WINDOW_MS = 60 * 1000;
const recentSmsDedup = new Map();
function isDuplicateSms(phone, sig) {
  const now = Date.now();
  for (const [k, ts] of recentSmsDedup.entries()) {
    if (now - ts > SMS_DEDUP_WINDOW_MS) recentSmsDedup.delete(k);
  }
  const key = \`\${phone}|\${sig}\`;
  const last = recentSmsDedup.get(key);
  if (last && now - last < SMS_DEDUP_WINDOW_MS) return true;
  recentSmsDedup.set(key, now);
  return false;
}
const smsRate = new Map();`
  );

  // Update autoSendForOrder to use multi-part sending and stripBranchPrefix
  serverCode = serverCode.replace(
    `    const template = settings.templates[kind] || DEFAULT_SMS_SETTINGS.templates[kind];
    const vars = orderVars(order);
    const message = renderTemplate(template, vars);
    const spec = patternSpecFor(settings, kind);
    const pattern = spec ? { bodyId: spec.id, values: patternValuesFor(spec, vars) } : null;
    return await sendSms({ to, message, user: { name: "سیستم", sub: "system" }, order, kind: \`auto:\${kind}\`, pattern });`,
    `    const entries = await sendMultiPartOrderSms({
      to,
      user: { name: "سیستم", sub: "system" },
      order,
      patternKind: kind,
      settings,
      isAuto: true,
    });
    return entries[0] || null;`
  );

  // Inject sendMultiPartOrderSms before autoSendForOrder
  serverCode = serverCode.replace(
    `/* ارسال خودکار (بهترین‌تلاش؛ خطا باعث خطای درخواست نمی‌شود) */`,
    `async function sendMultiPartOrderSms({ to, user, order, patternKind, settings, isAuto }) {
  const template = settings.templates[patternKind] || DEFAULT_SMS_SETTINGS.templates[patternKind] || DEFAULT_SMS_SETTINGS.templates.order_shipped;
  const spec = patternSpecFor(settings, patternKind);
  const stripBranch = patternKind === "order_shipped" || spec?.id === 573291;
  const maxChunkLen = Number(settings.partCharLimit) || 140;
  const useMultiPart = settings.multiPartSms !== false && patternKind !== "order_received";
  const itemChunks = useMultiPart ? splitOrderItemsIntoChunks(order?.items || [], maxChunkLen) : [undefined];
  const entries = [];
  for (let i = 0; i < itemChunks.length; i++) {
    const ch = itemChunks[i];
    const varsDisplay = orderVars(order, false, ch);
    const varsPattern = orderVars(order, stripBranch, ch);
    const msg = renderTemplate(template, varsDisplay);
    const pat = spec ? { bodyId: spec.id, values: patternValuesFor(spec, varsPattern) } : null;
    const entry = await sendSms({
      to,
      message: msg,
      user,
      order,
      kind: isAuto ? \`auto:\${patternKind}\` : patternKind,
      pattern: pat,
      partIndex: i + 1,
      totalParts: itemChunks.length,
    });
    entries.push(entry);
  }
  return entries;
}
/* ارسال خودکار (بهترین‌تلاش؛ خطا باعث خطای درخواست نمی‌شود) */`
  );

  // Update sendSms signature to support partIndex & totalParts + patternValues in log entry
  serverCode = serverCode.replace(
    `async function sendSms({ to, message, user, order, kind, pattern }) {`,
    `async function sendSms({ to, message, user, order, kind, pattern, partIndex = 1, totalParts = 1 }) {`
  );
  serverCode = serverCode.replace(
    `    pattern: usePattern ? bodyId : null,`,
    `    pattern: usePattern ? bodyId : null,
    patternValues: usePattern ? pattern?.values || [] : null,
    partIndex,
    totalParts,`
  );

  // Update POST /api/orders to use sendMultiPartOrderSms
  serverCode = serverCode.replace(
    `      if (to.length) {
        const vars = orderVars(order);
        const spec = patternSpecFor(settings, "order_created");
        const pattern = spec ? { bodyId: spec.id, values: patternValuesFor(spec, vars) } : null;
        sendSms({ to, message: renderTemplate(template, vars), user: { name: "سیستم", sub: "system" }, order: saved, kind: "auto:order_created", pattern }).catch(() => {});
      }`,
    `      if (to.length) {
        sendMultiPartOrderSms({
          to,
          user: { name: "سیستم", sub: "system" },
          order: saved,
          patternKind: "order_created",
          settings,
          isAuto: true,
        }).catch(() => {});
      }`
  );

  // Update POST /api/sms/send so order SMS ALWAYS uses pattern (even if frontend sent kind="manual") + multi-part support
  serverCode = serverCode.replace(
    `    /* ملی‌پیامک: پیام مربوط به سفارش با پترن (خط خدماتی) می‌رود، نه با خط تبلیغاتی */
    let pattern = null;
    let patternKind = null;
    const asked = String(req.body?.kind || "");
    if (SMS_PROVIDER === "melipayamak" && order && asked !== "manual") {
      const st = String(order.status || "");
      patternKind = ["order_created", "order_shipped", "order_received"].includes(asked)
        ? asked
        : st.includes("دریافت")
        ? "order_received"
        : st.includes("ارسال")
        ? "order_shipped"
        : "order_created";
      const settings = await getSmsSettings();
      const spec = patternSpecFor(settings, patternKind);
      if (!spec) {
        const label = { order_created: "ثبت درخواست", order_shipped: "ارسال سفارش", order_received: "تأیید دریافت" }[patternKind];
        return res.status(400).json({
          ok: false,
          error: "no_pattern_code",
          hint: \`برای «\${label}» کد پترن در تنظیمات پیامک ثبت نشده است؛ ارسال با خط تبلیغاتی انجام نمی‌شود.\`,
        });
      }
      pattern = { bodyId: spec.id, values: patternValuesFor(spec, orderVars(order)) };
    }
    const entry = await sendSms({
      to,
      message: req.body?.message,
      user: req.user,
      order,
      kind: orderId ? (patternKind ? \`auto:\${patternKind}\` : "order") : "manual",
      pattern,
    });
    res.json({ ok: true, entry });`,
    `    /* ملی‌پیامک: هر پیام مربوط به سفارش (حتی اگر از دکمه پیامک دستی روی کارت سفارش باز شده باشد)
       با پترن خدماتی (خط 9982004676) ارسال می‌شود تا به خط تبلیغاتی 50004001201042 نیفتد و خطای کد ۱۱ نخورد. */
    const settings = await getSmsSettings();
    const asked = String(req.body?.kind || "");
    const forcePlain = req.body?.forcePlain === true;
    const useMultiPart = req.body?.multiPart !== undefined ? Boolean(req.body.multiPart) : settings.multiPartSms !== false;

    if (SMS_PROVIDER === "melipayamak" && order && !forcePlain) {
      const st = String(order.status || "");
      const patternKind = ["order_created", "order_shipped", "order_received"].includes(asked)
        ? asked
        : st.includes("دریافت")
        ? "order_received"
        : st.includes("ارسال")
        ? "order_shipped"
        : "order_created";
      const spec = patternSpecFor(settings, patternKind);
      if (!spec) {
        const label = { order_created: "ثبت درخواست", order_shipped: "ارسال سفارش", order_received: "تأیید دریافت" }[patternKind];
        return res.status(400).json({
          ok: false,
          error: "no_pattern_code",
          hint: \`برای «\${label}» کد پترن در تنظیمات پیامک ثبت نشده است؛ ارسال با خط تبلیغاتی انجام نمی‌شود.\`,
        });
      }
      const entries = await sendMultiPartOrderSms({
        to,
        user: req.user,
        order,
        patternKind,
        settings: { ...settings, multiPartSms: useMultiPart },
        isAuto: false,
      });
      return res.json({ ok: true, entry: entries[0], entries, totalParts: entries.length });
    }

    const rawMessage = String(req.body?.message || "").trim();
    const plainChunks = useMultiPart && rawMessage.length > 160 ? splitPlainMessage(rawMessage, 150) : [rawMessage];
    const entries = [];
    for (let i = 0; i < plainChunks.length; i++) {
      const e = await sendSms({
        to,
        message: plainChunks[i],
        user: req.user,
        order,
        kind: orderId ? "order" : "manual",
        pattern: null,
        partIndex: i + 1,
        totalParts: plainChunks.length,
      });
      entries.push(e);
    }
    res.json({ ok: true, entry: entries[0], entries, totalParts: entries.length });`
  );

  serverCode = serverCode.replace(
    `if (!row) return res.status(404).json({ error: "not_found" });`,
    `if (!row) return res.json({ ok: true, key, value: null, updatedAt: 0 });`
  );

  fs.writeFileSync(path.join(outBackendDir, "server.js"), serverCode, "utf8");
}

/* =========================================================================
 * 2) Build 100% Self-Contained Zero-CDN dist/index.html (v12.14) directly
 *    from our full React + TypeScript codebase (/src/App.tsx + /src/utils/botehLogic.ts)
 * ========================================================================= */
const logoBase64 = fs.existsSync(logoPng)
  ? "data:image/png;base64," + fs.readFileSync(logoPng).toString("base64")
  : "";

const entryPath = path.resolve(__dirname, "src/__liara_entry.tsx");
const cryptoShimPath = path.resolve(__dirname, "src/__crypto_shim.ts");
fs.writeFileSync(cryptoShimPath, "export default {};\n", "utf8");
const entryCode = `import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";

(window as any).__BOTEH_BOOTED__ = true;
sessionStorage.removeItem("boteh_auto_healed");
const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(<App />);
}
`;
fs.writeFileSync(entryPath, entryCode, "utf8");

const buildRes = esbuild.buildSync({
  entryPoints: [entryPath],
  bundle: true,
  minify: true,
  format: "iife",
  target: ["es2018"],
  jsx: "automatic",
  write: false,
  alias: {
    crypto: cryptoShimPath,
  },
  define: {
    "process.env.NODE_ENV": '"production"',
  },
});
fs.unlinkSync(entryPath);
fs.unlinkSync(cryptoShimPath);

const compiledJs = buildRes.outputFiles[0].text;

// Locate compiled Tailwind CSS from dist/assets/ if available
let inlinedCss = "";
const distAssetsDir = path.resolve(__dirname, "dist/assets");
if (fs.existsSync(distAssetsDir)) {
  const cssFile = fs.readdirSync(distAssetsDir).find((f) => f.endsWith(".css"));
  if (cssFile) {
    inlinedCss = fs.readFileSync(path.join(distAssetsDir, cssFile), "utf8");
  }
}

const builtHtml = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1"/>
<meta name="theme-color" content="#002D1E"/>
<title>بوته | مدیریت انبار و سفارش</title>
<link rel="manifest" href="/manifest.webmanifest"/>
<link rel="apple-touch-icon" href="/icons/icon-192.png"/>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;700;800&family=Lalezar&family=IBM+Plex+Mono:wght@500;600&display=swap"/>
<script>
window.__BOTEH_PRODUCTION__ = true;
window.__BOTEH_API_BASE__ = (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") ? "" : "https://api.boutehapp.ir";
window.__BOTEH_LOGO_SRC__ = ${JSON.stringify(logoBase64)};
window.__BOTEH_RECOVER_CACHE__ = async function() {
  try {
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      for (const r of regs) await r.unregister();
    }
    if ("caches" in window) {
      const keys = await caches.keys();
      for (const k of keys) await caches.delete(k);
    }
  } catch (e) {}
  window.location.replace(window.location.pathname + "?v=" + Date.now());
};
window.addEventListener("error", function() {
  if (!window.__BOTEH_BOOTED__ && !sessionStorage.getItem("boteh_auto_healed")) {
    sessionStorage.setItem("boteh_auto_healed", "1");
    window.__BOTEH_RECOVER_CACHE__();
  }
});
setTimeout(function() {
  if (!window.__BOTEH_BOOTED__) {
    if (!sessionStorage.getItem("boteh_auto_healed")) {
      sessionStorage.setItem("boteh_auto_healed", "1");
      window.__BOTEH_RECOVER_CACHE__();
      return;
    }
    var r = document.getElementById("root");
    if (r && !r.children.length) {
      r.innerHTML = '<div style="min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#EAF6F3;font-family:Vazirmatn,sans-serif;direction:rtl"><div style="max-width:340px;width:100%;background:#fff;border:1px solid #DCE6D3;border-radius:16px;padding:24px;text-align:center"><div style="font-weight:700;color:#002D1E;margin-bottom:8px">برنامه بالا نیامد</div><div style="font-size:12px;color:#445140;margin-bottom:16px;line-height:1.7">کش مرورگر یا اینترنت همراه دچار اختلال شده است. دکمه زیر کش قدیمی را کامل پاک و برنامه را باز می‌کند.</div><button onclick="window.__BOTEH_RECOVER_CACHE__()" style="width:100%;background:#002D1E;color:#fff;border:none;border-radius:12px;padding:12px;font-size:13px;font-weight:600;cursor:pointer">پاک‌سازی کش و بارگذاری مجدد</button></div></div>';
    }
  }
}, 9000);
</script>
<style>
${inlinedCss}
html,body{margin:0;padding:0;font-family:'Vazirmatn',system-ui,-apple-system,sans-serif}*{box-sizing:border-box}button,input,select,textarea{font-family:inherit}body{background:#EAF6F3}
</style>
</head>
<body>
<div id="root"></div>
<script>
${compiledJs}
</script>
<script>
if ("serviceWorker" in navigator) {
  window.addEventListener("load", function() {
    navigator.serviceWorker.register("/sw.js").catch(function() {});
  });
}
</script>
</body>
</html>`;

fs.writeFileSync(path.join(outFrontendDistDir, "index.html"), builtHtml, "utf8");
fs.writeFileSync(path.join(outFrontendDir, "index.source.html"), fs.readFileSync(path.resolve(__dirname, "src/App.tsx"), "utf8"), "utf8");

// Generate clean self-healing sw.js (boteh-shell-v12.14)
const swCode = `const CACHE_NAME = "boteh-shell-v12.14";
const ASSETS = ["/", "/index.html", "/manifest.webmanifest"];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS).catch(() => {}))
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.url.includes("/api/") || req.url.includes("api.boutehapp.ir")) {
    return;
  }
  // Network-first for HTML navigation so mobile users always get the freshest build
  if (req.mode === "navigate" || (req.headers.get("accept") || "").includes("text/html")) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put("/index.html", copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match("/index.html") || caches.match(req))
    );
    return;
  }
  event.respondWith(
    fetch(req).catch(() => caches.match(req))
  );
});
`;
fs.writeFileSync(path.join(outFrontendDistDir, "sw.js"), swCode, "utf8");

// Generate manifest.webmanifest
const manifestJson = JSON.stringify(
  {
    name: "بوته | مدیریت انبار و سفارش",
    short_name: "بوته",
    description: "سامانه مدیریت موجودی، سفارش‌های مرکزی و پیامک بوته",
    lang: "fa",
    dir: "rtl",
    start_url: "/",
    display: "standalone",
    background_color: "#EAF6F3",
    theme_color: "#002D1E",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any maskable" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
    ],
  },
  null,
  2
);
fs.writeFileSync(path.join(outFrontendDistDir, "manifest.webmanifest"), manifestJson, "utf8");

if (fs.existsSync(logoPng)) {
  fs.copyFileSync(logoPng, path.join(outFrontendDistDir, "icons/icon-192.png"));
  fs.copyFileSync(logoPng, path.join(outFrontendDistDir, "icons/icon-512.png"));
  fs.copyFileSync(logoPng, path.join(outFrontendDistDir, "icons/apple-touch-icon.png"));
}

/* =========================================================================
 * 3) Build Ready-to-Deploy Liara .zip Archives (Root-level entry files!)
 * ========================================================================= */
const backendZipEntries = [
  { name: "package.json", data: fs.readFileSync(path.join(outBackendDir, "package.json")) },
  { name: "server.js", data: fs.readFileSync(path.join(outBackendDir, "server.js")) },
];
const pkgLockPath = path.join(outBackendDir, "package-lock.json");
if (fs.existsSync(pkgLockPath)) {
  backendZipEntries.push({ name: "package-lock.json", data: fs.readFileSync(pkgLockPath) });
}
const envExPath = path.join(outBackendDir, ".env.example");
if (fs.existsSync(envExPath)) {
  backendZipEntries.push({ name: ".env.example", data: fs.readFileSync(envExPath) });
}

const backendZipBuf = buildZipBuffer(backendZipEntries);
fs.writeFileSync(path.join(outZipDir, "boteh-backend.zip"), backendZipBuf);
fs.writeFileSync(path.join(outZipDir, "boteh-backend-v13.6.zip"), backendZipBuf);

const frontendZipEntries = [
  { name: "index.html", data: fs.readFileSync(path.join(outFrontendDistDir, "index.html")) },
  { name: "sw.js", data: fs.readFileSync(path.join(outFrontendDistDir, "sw.js")) },
  { name: "manifest.webmanifest", data: fs.readFileSync(path.join(outFrontendDistDir, "manifest.webmanifest")) },
  { name: "src/index.source.html", data: fs.readFileSync(path.join(outFrontendDir, "index.source.html")) },
];
if (fs.existsSync(logoPng)) {
  const logoBuf = fs.readFileSync(logoPng);
  frontendZipEntries.push(
    { name: "icons/icon-192.png", data: logoBuf },
    { name: "icons/icon-512.png", data: logoBuf },
    { name: "icons/apple-touch-icon.png", data: logoBuf }
  );
}
const frontendZipBuf = buildZipBuffer(frontendZipEntries);
fs.writeFileSync(path.join(outZipDir, "boteh-frontend.zip"), frontendZipBuf);
fs.writeFileSync(path.join(outZipDir, "boteh-frontend-v12.13.zip"), frontendZipBuf);

console.log(
  `✅ Liara ZIPs generated:\n` +
    `   - public/deploy-zips/boteh-backend.zip (${(backendZipBuf.length / 1024).toFixed(1)} KB, entries: ${backendZipEntries.map((e) => e.name).join(", ")})\n` +
    `   - public/deploy-zips/boteh-frontend.zip (${(frontendZipBuf.length / 1024).toFixed(1)} KB)`
);
