require("dotenv").config();
const express = require("express");
const cors = require("cors");
const crypto = require("crypto");
const { MongoClient } = require("mongodb");

/* ------------------------------------------------------------------ *
 * boteh-backend v12
 *  - همان API قبلی (سازگار با فرانت قدیمی)
 *  - جدید: اندپوینت‌های «معنایی» سفارش و موجودی برای همگام‌سازی آفلاین
 *          (به جای نوشتن کل آرایه، فقط همان تغییر کوچک ثبت می‌شود)
 *  - جدید: سرویس ارسال پیامک (کاوه‌نگار / sms.ir / هر وب‌سرویس دلخواه)
 * ------------------------------------------------------------------ */

const PORT = process.env.PORT || 3000;
function cleanEnvVal(v) {
  return String(v ?? "").trim().replace(/^["']|["']$/g, "").trim();
}
function extractDbNameFromUri(uri) {
  const s = cleanEnvVal(uri);
  if (!s) return "";
  try {
    const m = s.match(/^mongodb(?:\+srv)?:\/\/[^/]*\/([^?]*)/i);
    return m && m[1] ? decodeURIComponent(m[1]).trim() : "";
  } catch {
    return "";
  }
}
function sanitizeDbError(err) {
  const raw = err && err.message ? String(err.message) : String(err || "unknown_db_error");
  return raw.replace(/(mongodb(?:\+srv)?:\/\/)([^@\s/]+)@/gi, "$1***:***@");
}
const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
function toAsciiNum(val) {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  const s = String(val ?? "")
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
    .trim();
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}
function summarizeInventoryValue(rawValue) {
  if (!rawValue) return { totalItems: 0, nonZeroItems: 0, totalQuantity: 0 };
  let arr = rawValue;
  if (typeof rawValue === "string") {
    try { arr = JSON.parse(rawValue); } catch { return { totalItems: 0, nonZeroItems: 0, totalQuantity: 0 }; }
  }
  if (!Array.isArray(arr)) return { totalItems: 0, nonZeroItems: 0, totalQuantity: 0 };
  let nonZeroItems = 0;
  let totalQuantity = 0;
  for (const item of arr) {
    if (!item || typeof item !== "object") continue;
    const rawQty = item.quantity !== undefined ? item.quantity : (item.qty !== undefined ? item.qty : item.count);
    const qty = Math.max(0, toAsciiNum(rawQty));
    if (qty > 0) {
      nonZeroItems += 1;
      totalQuantity += qty;
    }
  }
  return { totalItems: arr.length, nonZeroItems, totalQuantity };
}
const SYSTEM_DBS = new Set(["admin", "local", "config"]);
const URI_ENV_CANDIDATES = ["MONGODB_URI", "MONGO_URI", "DATABASE_URL", "MONGO_URL"];
let MONGODB_URI = "";
let MONGO_ENV_VAR = null;
for (const k of URI_ENV_CANDIDATES) {
  const val = cleanEnvVal(process.env[k]);
  if (val) {
    MONGODB_URI = val;
    MONGO_ENV_VAR = k;
    break;
  }
}
const EXPLICIT_DB_NAME = cleanEnvVal(process.env.DB_NAME);
const URI_DB_NAME = extractDbNameFromUri(MONGODB_URI);
const DEFAULT_DB_NAME = "boteh";
let activeDbName = EXPLICIT_DB_NAME || URI_DB_NAME || DEFAULT_DB_NAME;
const COLLECTION_NAME = "boteh_data";
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || "*";
const SESSION_SECRET = process.env.SESSION_SECRET || "";
const BOOTSTRAP_MANAGER_CODE = process.env.BOOTSTRAP_MANAGER_CODE || "";
const BOOTSTRAP_MANAGER_PASSWORD = process.env.BOOTSTRAP_MANAGER_PASSWORD || "";
const SESSION_TTL_MS = 1000 * 60 * 60 * 12;
const VERSION = "v13.10";

/* ----------------------------- SMS config ----------------------------- */
const SMS_PROVIDER = String(process.env.SMS_PROVIDER || "none").trim().toLowerCase();
const SMS_API_KEY = process.env.SMS_API_KEY || "";
const SMS_SENDER = process.env.SMS_SENDER || "";
const SMS_CUSTOM_URL = process.env.SMS_CUSTOM_URL || "";
const SMS_CUSTOM_METHOD = String(process.env.SMS_CUSTOM_METHOD || "POST").toUpperCase();
const SMS_CUSTOM_HEADERS = process.env.SMS_CUSTOM_HEADERS || "";
const SMS_CUSTOM_BODY = process.env.SMS_CUSTOM_BODY || "";
/* ملی‌پیامک (melipayamak) */
const MELIPAYAMAK_USERNAME = process.env.MELIPAYAMAK_USERNAME || "";
const MELIPAYAMAK_URL = process.env.MELIPAYAMAK_URL || "https://rest.payamak-panel.com/api/SendSMS/SendSMS";
const MELIPAYAMAK_PATTERN_URL = process.env.MELIPAYAMAK_PATTERN_URL || "https://rest.payamak-panel.com/api/SendSMS/BaseServiceNumber";
/* متد اول (SOAP) — SendByBaseNumber */
const MELIPAYAMAK_SOAP_URL = process.env.MELIPAYAMAK_SOAP_URL || "https://api.payamak-panel.com/post/send.asmx";
const MELIPAYAMAK_PATTERN_METHOD = String(process.env.MELIPAYAMAK_PATTERN_METHOD || "rest").trim().toLowerCase();
const SMS_RETRY = Number.isFinite(Number(process.env.SMS_RETRY)) ? Math.max(0, Math.min(5, Number(process.env.SMS_RETRY))) : 2;
const SMS_MAX_LEN = 320;
/* در ملی‌پیامک، پیام خودکار فقط با پترن (خط خدماتی) ارسال می‌شود.
   اگر پترن تنظیم نشده باشد، ارسال با خط تبلیغاتی مسدود می‌شود تا کد ۱۱ تکرار نشود. */
const SMS_ALLOW_PLAIN_AUTO = String(process.env.SMS_ALLOW_PLAIN_AUTO || "false").trim().toLowerCase() === "true";
const SMS_MAX_RECIPIENTS = 20;
const SMS_RATE_MAX = 20;
const SMS_RATE_WINDOW_MS = 10 * 60 * 1000;
// اگر پرووایدر انتخاب شده ولی کلید نداریم، در حالت تمرینی (dry-run) فقط لاگ می‌شود.
const SMS_DRY_RUN =
  String(process.env.SMS_DRY_RUN || "").trim().toLowerCase() === "true" ||
  SMS_PROVIDER === "none" ||
  (SMS_PROVIDER === "custom" ? !SMS_CUSTOM_URL : !SMS_API_KEY);

const LOCATIONS = {
  branch1: "شعبه ۱",
  central: "شعبه مرکزی",
  warehouse: "انبار مرکزی",
};
const ROLES = {
  ceo: "مدیرعامل",
  branch_manager: "سرپرست شعبه",
  staff: "کارمند",
};

const KEY_USERS = "boteh-users";
const KEY_ORDERS = "boteh-central-orders";
const KEY_SMS_SETTINGS = "boteh-sms-settings";
const KEY_SMS_LOG = "boteh-sms-log";
const KEY_CATALOG_META = "boteh-catalog-meta";
const KEY_WASTE_LOG = "boteh-waste-log";
const KEY_AUDIT_LOG = "boteh-audit-log";
const KEY_BRAND_CONFIG = "boteh-brand-config";
const KEY_HR_DATA = "boteh-hr-data";
const KEY_FINANCE_DATA = "boteh-finance-data";

const DEFAULT_SMS_SETTINGS = {
  enabled: true,
  autoOnShip: false,
  autoOnReceive: false,
  multiPartSms: true,
  partCharLimit: 140,
  templates: {
    order_created: "بوته | ثبت درخواست {branch} — {count} قلم، کد {code}",
    order_shipped: "بوته | سفارش {code} برای {branch} ارسال شد: {items}",
    order_received: "بوته | {branch} دریافت سفارش {code} را تأیید کرد.",
  },
  recipients: { branch1: [], central: [], warehouse: [] },
  extraNumbers: [],
  /* کد پترن (BodyId) هر قالب در پنل ملی‌پیامک؛ اگر خالی باشد ارسال با متن آزاد انجام می‌شود. */
  patterns: { order_created: "", order_shipped: "", order_received: "" },
};

if (!MONGODB_URI) console.error("❌ MONGODB_URI تنظیم نشده.");
if (!SESSION_SECRET) console.error("❌ SESSION_SECRET تنظیم نشده.");
if (SMS_PROVIDER !== "none" && SMS_DRY_RUN) console.warn("⚠️  پیامک در حالت تمرینی (dry-run) است.");

const app = express();
app.use(express.json({ limit: "2mb" }));
app.use(cors({ origin: ALLOWED_ORIGIN === "*" ? true : ALLOWED_ORIGIN.split(",").map((s) => s.trim()) }));

/* ------------------------------- database ------------------------------ */
let client = null;
let dbInstance = null;
let collection = null;
let connectPromise = null;
let alternateDbHint = null;

function resetDbState() {
  collection = null;
  dbInstance = null;
  connectPromise = null;
}

function parseInventoryKeyMeta(key) {
  const k = String(key || "");
  if (k === "boteh-inventory-items") {
    return { isInventory: true, location: "legacy", isLegacy: true, isBackup: false };
  }
  if (k.startsWith("boteh-inventory-items:")) {
    return { isInventory: true, location: k.slice("boteh-inventory-items:".length), isLegacy: false, isBackup: false };
  }
  if (k.startsWith("boteh-backup-inventory:")) {
    const rest = k.slice("boteh-backup-inventory:".length);
    return { isInventory: true, location: rest.split(":")[0] || "branch1", isLegacy: false, isBackup: true };
  }
  return { isInventory: false, location: "", isLegacy: false, isBackup: false };
}

async function inspectKvCollection(cli, dbName, colName) {
  const col = cli.db(dbName).collection(colName);
  const docsCount = await col.countDocuments();
  if (!docsCount) {
    return {
      dbName,
      collection: colName,
      docsCount: 0,
      inventoryKeys: [],
      nonZeroInventoryItems: 0,
      totalInventoryItems: 0,
      hasUsers: false,
      hasOrders: false,
      ordersCount: 0,
      latestUpdatedAt: 0,
    };
  }
  const docs = await col.find({}, { projection: { _id: 0, key: 1, value: 1, updatedAt: 1 } }).limit(200).toArray();
  const inventoryKeys = [];
  let nonZeroInventoryItems = 0;
  let totalInventoryItems = 0;
  let hasUsers = false;
  let hasOrders = false;
  let ordersCount = 0;
  let latestUpdatedAt = 0;

  for (const d of docs) {
    if (!d || typeof d.key !== "string") continue;
    if (d.updatedAt && d.updatedAt > latestUpdatedAt) latestUpdatedAt = d.updatedAt;
    if (d.key === "boteh-users") hasUsers = true;
    if (d.key === "boteh-central-orders") {
      hasOrders = true;
      try {
        const parsedOrders = JSON.parse(d.value || "[]");
        if (Array.isArray(parsedOrders)) ordersCount = parsedOrders.length;
      } catch {}
    }
    const meta = parseInventoryKeyMeta(d.key);
    if (meta.isInventory) {
      const s = summarizeInventoryValue(d.value);
      inventoryKeys.push({
        key: d.key,
        location: meta.location,
        totalItems: s.totalItems,
        nonZeroItems: s.nonZeroItems,
        totalQuantity: s.totalQuantity,
        updatedAt: d.updatedAt || 0,
        isLegacy: meta.isLegacy,
        isBackup: meta.isBackup,
      });
      if (!meta.isBackup) {
        nonZeroInventoryItems += s.nonZeroItems;
        totalInventoryItems += s.totalItems;
      }
    }
  }

  return {
    dbName,
    collection: colName,
    docsCount,
    inventoryKeys,
    nonZeroInventoryItems,
    totalInventoryItems,
    hasUsers,
    hasOrders,
    ordersCount,
    latestUpdatedAt,
  };
}

async function scanAllAccessibleDatabases(cli) {
  const dbNames = new Set([DEFAULT_DB_NAME]);
  if (URI_DB_NAME) dbNames.add(URI_DB_NAME);
  if (EXPLICIT_DB_NAME) dbNames.add(EXPLICIT_DB_NAME);
  try {
    const listed = await cli.db().admin().listDatabases();
    for (const d of listed.databases || []) {
      if (d?.name && !SYSTEM_DBS.has(d.name)) dbNames.add(d.name);
    }
  } catch {
    // Cluster-wide listDatabases may be restricted; keep known candidate DB names
    ["my-app", "boteh", "bouteh", "test"].forEach((n) => dbNames.add(n));
  }

  const results = [];
  for (const dbName of dbNames) {
    if (SYSTEM_DBS.has(dbName)) continue;
    let colNames = [COLLECTION_NAME];
    try {
      const cols = await cli.db(dbName).listCollections({}, { nameOnly: true }).toArray();
      if (cols.length) {
        colNames = cols.map((c) => c.name).filter((n) => n && !n.startsWith("system."));
      }
    } catch {
      colNames = [COLLECTION_NAME];
    }
    for (const colName of colNames) {
      try {
        const info = await inspectKvCollection(cli, dbName, colName);
        if (info.docsCount > 0 || (dbName === activeDbName && colName === COLLECTION_NAME)) {
          results.push(info);
        }
      } catch {}
    }
  }
  return results;
}

function pickBestDatabase(scanned) {
  if (EXPLICIT_DB_NAME) return EXPLICIT_DB_NAME;
  const botehCols = scanned.filter((s) => s.collection === COLLECTION_NAME && s.docsCount > 0);
  if (!botehCols.length) return URI_DB_NAME || DEFAULT_DB_NAME;
  const sorted = [...botehCols].sort((a, b) => {
    if (a.nonZeroInventoryItems !== b.nonZeroInventoryItems) {
      return b.nonZeroInventoryItems - a.nonZeroInventoryItems;
    }
    const aRich = (a.hasUsers ? 1 : 0) + (a.hasOrders ? 1 : 0);
    const bRich = (b.hasUsers ? 1 : 0) + (b.hasOrders ? 1 : 0);
    if (aRich !== bRich) return bRich - aRich;
    if (a.docsCount !== b.docsCount) return b.docsCount - a.docsCount;
    if (a.dbName === DEFAULT_DB_NAME && b.dbName !== DEFAULT_DB_NAME) return -1;
    if (b.dbName === DEFAULT_DB_NAME && a.dbName !== DEFAULT_DB_NAME) return 1;
    if (a.dbName === URI_DB_NAME && b.dbName !== URI_DB_NAME) return -1;
    if (b.dbName === URI_DB_NAME && a.dbName !== URI_DB_NAME) return 1;
    return (b.latestUpdatedAt || 0) - (a.latestUpdatedAt || 0);
  });
  return sorted[0].dbName;
}

async function connectDB() {
  if (!MONGODB_URI) {
    throw new Error("MONGODB_URI تنظیم نشده است (هیچ‌کدام از MONGODB_URI / MONGO_URI / DATABASE_URL مقدار ندارند).");
  }
  if (collection) return collection;
  if (connectPromise) return connectPromise;

  connectPromise = (async () => {
    const cli = new MongoClient(MONGODB_URI, {
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      maxPoolSize: 20,
    });
    try {
      await cli.connect();
      const scanned = await scanAllAccessibleDatabases(cli);
      const chosenDb = pickBestDatabase(scanned);

      alternateDbHint = null;
      const chosenInfo = scanned.find((s) => s.dbName === chosenDb && s.collection === COLLECTION_NAME);
      const altWithStock = scanned.find(
        (s) => s.dbName !== chosenDb && s.nonZeroInventoryItems > 0
      );
      if (altWithStock && (!chosenInfo || chosenInfo.nonZeroInventoryItems === 0)) {
        alternateDbHint = {
          dbName: altWithStock.dbName,
          collection: altWithStock.collection,
          docsCount: altWithStock.docsCount,
          nonZeroInventoryItems: altWithStock.nonZeroInventoryItems,
        };
      }

      const db = cli.db(chosenDb);
      await db.command({ ping: 1 });
      const col = db.collection(COLLECTION_NAME);
      await col.createIndex({ key: 1 }, { unique: true });

      cli.on("error", (err) => {
        console.error("MongoDB client error:", sanitizeDbError(err));
        if (client === cli) resetDbState();
      });
      cli.on("close", () => {
        if (client === cli) resetDbState();
      });

      client = cli;
      dbInstance = db;
      collection = col;
      activeDbName = chosenDb;
      const docsCount = await col.countDocuments();
      console.log(`✅ MongoDB connected (env: ${MONGO_ENV_VAR}, db: ${activeDbName}, collection: ${COLLECTION_NAME}, docs: ${docsCount})`);
      return col;
    } catch (e) {
      resetDbState();
      try { await cli.close(); } catch {}
      throw e;
    }
  })();

  return connectPromise;
}
async function readValue(key, fallbackValue) {
  const col = await connectDB();
  const doc = await col.findOne({ key });
  if (!doc) return { value: fallbackValue, updatedAt: 0, exists: false };
  return { value: doc.value, updatedAt: doc.updatedAt || 0, exists: true };
}
async function writeValue(key, value) {
  const col = await connectDB();
  const updatedAt = Date.now();
  await col.updateOne({ key }, { $set: { key, value, updatedAt } }, { upsert: true });
  return updatedAt;
}
async function readJSON(key, fallback) {
  const { value } = await readValue(key, null);
  if (value === null || value === undefined || value === "") return fallback;
  try {
    const parsed = JSON.parse(value);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

/* عملیات هم‌زمان روی یک کلید را سری می‌کند تا دو خواندن/نوشتن با هم تلاقی نکنند. */
const keyChains = new Map();
function withKeyLock(key, fn) {
  const prev = keyChains.get(key) || Promise.resolve();
  const run = prev.then(fn, fn);
  keyChains.set(
    key,
    run.then(
      () => undefined,
      () => undefined
    )
  );
  return run;
}

/* -------------------------------- helpers ------------------------------ */
function b64url(buf) {
  return Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function sign(data) {
  return b64url(crypto.createHmac("sha256", SESSION_SECRET).update(data).digest());
}
function makeToken(user) {
  const payload = { sub: user.id, code: user.code, role: user.role, location: user.location, name: user.name, iat: Date.now() };
  const raw = b64url(Buffer.from(JSON.stringify(payload)));
  return `${raw}.${sign(raw)}`;
}
function readToken(token) {
  if (!SESSION_SECRET || !token) return null;
  const [raw, sig] = token.split(".");
  if (!raw || !sig) return null;
  const expected = sign(raw);
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (!p.iat || Date.now() - p.iat > SESSION_TTL_MS) return null;
    return p;
  } catch {
    return null;
  }
}
function auth(req, res, next) {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  const user = readToken(token);
  if (!user) return res.status(401).json({ ok: false, error: "unauthorized" });
  req.user = user;
  next();
}
function isCEO(u) { return u?.role === "ceo"; }
function isBranchManager(u) { return u?.role === "branch_manager"; }
function canManageUsers(u) { return isCEO(u) || isBranchManager(u); }
/* ارسال پیامک: مدیرعامل و سرپرست شعبه می‌توانند به شمارهٔ دلخواه هم بفرستند؛ کارمند فقط به گیرندگان ذخیره‌شده */
function canSendSmsToAnyNumber(u) { return isCEO(u) || isBranchManager(u); }
function normalizeCode(v) {
  return String(v || "").trim().toLowerCase().replace(/\s+/g, "");
}
function faDigitsToEn(s) {
  return String(s ?? "")
    .replace(/[۰-۹]/g, (c) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(c)))
    .replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c)));
}
/* شماره موبایل را به شکل استاندارد 09XXXXXXXXX برمی‌گرداند، وگرنه رشته خالی */
function normalizePhone(v) {
  let s = faDigitsToEn(v).replace(/[^\d+]/g, "");
  if (s.startsWith("+98")) s = "0" + s.slice(3);
  else if (s.startsWith("0098")) s = "0" + s.slice(4);
  else if (s.startsWith("98") && s.length === 12) s = "0" + s.slice(2);
  else if (s.length === 10 && s.startsWith("9")) s = "0" + s;
  return /^09\d{9}$/.test(s) ? s : "";
}
function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.pbkdf2Sync(String(password), salt, 120000, 32, "sha256").toString("hex");
  return { salt, hash };
}
function verifyPassword(password, record) {
  if (!record?.hash || !record?.salt) return false;
  const { hash } = hashPassword(password, record.salt);
  try {
    return crypto.timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(record.hash, "hex"));
  } catch {
    return false;
  }
}
function safeUser(u) {
  return {
    id: u.id,
    code: u.code,
    name: u.name,
    role: u.role,
    roleLabel: ROLES[u.role] || u.role,
    location: u.location || "branch1",
    locationLabel: u.location === "all" ? "همه" : LOCATIONS[u.location] || u.location || "شعبه ۱",
    active: u.active !== false,
    mustChangePassword: !!u.mustChangePassword,
    phone: u.phone || "",
  };
}
const maskPhone = (p) => (p ? `****${String(p).slice(-4)}` : "");

/* --------------------------------- users ------------------------------- */
async function getUsers() {
  const users = await readJSON(KEY_USERS, []);
  let changed = false;
  const migrated = (Array.isArray(users) ? users : []).map((u) => {
    const x = { ...u };
    // مهاجرت نسخه قبلی: manager => CEO، قدیمی‌ها => کارمند شعبه ۱
    if (x.role === "manager") { x.role = "ceo"; x.location = "all"; changed = true; }
    if (!x.location) { x.location = x.role === "ceo" ? "all" : "branch1"; changed = true; }
    if (x.phone === undefined) { x.phone = ""; changed = true; }
    return x;
  });
  if (changed) await saveUsers(migrated);
  return migrated;
}
async function saveUsers(users) {
  await withKeyLock(KEY_USERS, () => writeValue(KEY_USERS, JSON.stringify(users)));
}

/* ------------------------------- permissions --------------------------- */
function storageAllowedRead(key, u) {
  if (isCEO(u)) return true;
  if (key === KEY_SMS_SETTINGS || key === KEY_CATALOG_META || key === KEY_BRAND_CONFIG || key === KEY_HR_DATA || key === KEY_FINANCE_DATA) return true; // خواندن تنظیمات پیامک، دسته‌ها، برند، منابع انسانی و مالی
  if (key === KEY_WASTE_LOG || key === KEY_AUDIT_LOG) return true; // مشاهده گزارش ضایعات و حسابرسی
  if (key === KEY_SMS_LOG) return isBranchManager(u);
  if (key === KEY_ORDERS) return ["branch_manager", "staff"].includes(u.role) || u.location === "central" || u.location === "warehouse";
  if (key.startsWith("boteh-inventory-items:")) return key.split(":")[1] === u.location;
  if (key.startsWith("boteh-order-suggestions:")) return key.split(":")[1] === u.location;
  return false;
}
function storageAllowedWrite(key, u) {
  if (isCEO(u)) return true;
  if (key === KEY_CATALOG_META) return isBranchManager(u);
  if (key === KEY_WASTE_LOG || key === KEY_AUDIT_LOG || key === KEY_HR_DATA || key === KEY_FINANCE_DATA) return true; // ثبت ضایعات، لاگ انبارگردانی، داده‌های منابع انسانی و مالی
  if (key === KEY_SMS_SETTINGS || key === KEY_SMS_LOG || key === KEY_BRAND_CONFIG) return false;   // فقط مدیرعامل
  if (key === KEY_ORDERS) return u.role === "branch_manager" || u.location === "central";
  if (key.startsWith("boteh-inventory-items:")) return key.split(":")[1] === u.location;
  if (key.startsWith("boteh-order-suggestions:")) return key.split(":")[1] === u.location;
  return false;
}
function canTouchLocation(u, loc) {
  if (isCEO(u)) return true;
  return u.location === loc;
}

/* -------------------------------- orders ------------------------------- */
const ORDER_STATUSES = ["در انتظار بررسی", "در حال بارگیری", "ارسال شد", "دریافت شد"];
const ACTION_TO_STATUS = { load: "در حال بارگیری", ship: "ارسال شد", quick_ship: "ارسال شد", receive: "دریافت شد" };

function applyInventoryDelta(inventory, items, mode) {
  const list = Array.isArray(inventory) ? inventory : [];
  let touched = 0;
  const next = list.map((it) => {
    const line = (items || []).find((x) => x.itemId === it.id);
    if (!line) return it;
    const qty = Number(line.quantity) || 0;
    if (!qty) return it;
    touched += 1;
    const current = Number(it.quantity) || 0;
    const value = mode === "out" ? Math.max(0, current - qty) : current + qty;
    return { ...it, quantity: value };
  });
  return { next, touched };
}

/* ------------------------- sms: provider adapters ---------------------- */
function smsConfigured() {
  if (SMS_PROVIDER === "none") return false;
  if (SMS_PROVIDER === "custom") return Boolean(SMS_CUSTOM_URL);
  if (SMS_PROVIDER === "melipayamak") return Boolean(SMS_API_KEY && MELIPAYAMAK_USERNAME && SMS_SENDER);
  return Boolean(SMS_API_KEY);
}
/* کدهای بازگشتی وب‌سرویس ملی‌پیامک (طبق مستندات خودشان) */
const MELIPAYAMAK_ERRORS = {
  0: "نام کاربری یا کلید API اشتباه است.",
  2: "اعتبار پنل کافی نیست؛ پنل ملی‌پیامک را شارژ کنید.",
  3: "محدودیت ارسال روزانه.",
  4: "محدودیت حجم ارسال.",
  5: "شمارهٔ فرستنده (خط) معتبر نیست.",
  6: "سامانه در حال به‌روزرسانی است؛ بعداً تلاش کنید.",
  7: "متن پیامک حاوی کلمهٔ فیلترشده است.",
  9: "ارسال از خطوط عمومی از طریق وب‌سرویس ممکن نیست؛ باید خط خدماتی/اختصاصی داشته باشید.",
  10: "کاربر فعال نیست.",
  11: "ارسال نشد (کد ۱۱). معمولاً موقتی است؛ اگر تکرار شد متن را کمی تغییر دهید (متن کاملاً تکراری رد می‌شود).",
  12: "مدارک کاربر کامل نیست.",
  14: "متن پیامک حاوی لینک است.",
  15: "ارسال به بیش از یک شماره بدون «لغو11» ممکن نیست.",
  16: "شمارهٔ گیرنده یافت نشد.",
  17: "متن پیامک خالی است.",
  18: "شمارهٔ گیرنده نامعتبر است.",
  35: "شمارهٔ گیرنده در لیست سیاه مخابرات است.",
  "-108": "IP سرور به دلیل تلاش ناموفق مسدود شده است.",
  "-109": "باید IP سرور را در پنل به‌عنوان IP مجاز ثبت کنید.",
  "-110": "پنل شما الزام کرده به‌جای رمز عبور از ApiKey استفاده شود؛ کلید API را در SMS_API_KEY بگذارید.",
  /* کدهای مخصوص ارسال با پترن (SendByBaseNumber) */
  "-1": "دسترسی ارسال با پترن در پنل شما غیرفعال است؛ با پشتیبانی ملی‌پیامک تماس بگیرید.",
  "-2": "در ارسال با پترن فقط یک گیرنده در هر درخواست مجاز است.",
  "-3": "خط ارسالی در سامانه تعریف نشده است؛ با پشتیبانی ملی‌پیامک تماس بگیرید.",
  "-4": "کد پترن اشتباه است یا هنوز توسط ملی‌پیامک تأیید نشده.",
  "-5": "تعداد یا ترتیب متغیرها با متن پترن همخوانی ندارد.",
  "-6": "خطای داخلی ملی‌پیامک؛ بعداً تلاش کنید.",
  "-7": "خطا در شمارهٔ فرستنده؛ با پشتیبانی ملی‌پیامک تماس بگیرید.",
  "-10": "یکی از متغیرهای ارسالی شامل لینک است.",
  "-111": "IP درخواست‌کننده نامعتبر است.",
  19: "از محدودیت ساعتی ارسال پترن فراتر رفته‌اید.",
};
function renderTemplate(tpl, vars) {
  return String(tpl || "").replace(/\{(\w+)\}/g, (_, k) => (vars[k] === undefined || vars[k] === null ? "" : String(vars[k])));
}
function shortBranchLabel(label) {
  const s = String(label || "").trim();
  return s.replace(/^شعبه\s+/u, "").trim() || s;
}
function splitOrderItemsIntoChunks(items, maxChunkLen = 140) {
  const formatted = (items || []).map(
    (l) => `${l.name} ×${l.quantity}${l.unit ? " " + l.unit : ""}`
  );
  if (!formatted.length) return ["—"];
  const full = formatted.join("، ");
  if (full.length <= maxChunkLen) return [full];
  const rawChunks = [];
  let current = "";
  const effectiveMax = Math.max(40, maxChunkLen - 12);
  for (const part of formatted) {
    const candidate = current ? `${current}، ${part}` : part;
    if (candidate.length <= effectiveMax) {
      current = candidate;
    } else {
      if (current) rawChunks.push(current);
      current = part.length > effectiveMax ? part.slice(0, effectiveMax) : part;
    }
  }
  if (current) rawChunks.push(current);
  if (rawChunks.length <= 1) return rawChunks;
  return rawChunks.map((ch, idx) => `(بخش ${idx + 1}/${rawChunks.length}) ${ch}`);
}
function splitPlainMessage(text, maxChunkLen = 150) {
  const clean = String(text || "").trim();
  if (!clean) return [];
  if (clean.length <= maxChunkLen) return [clean];
  const words = clean.split(/\s+/);
  const rawChunks = [];
  let current = "";
  const effectiveMax = Math.max(40, maxChunkLen - 12);
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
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
  return rawChunks.map((ch, idx) => `(${idx + 1}/${rawChunks.length}) ${ch}`);
}
function orderVars(order, stripBranchPrefix = false, customItemsText) {
  const items = (order?.items || []).map((l) => `${l.name} ×${l.quantity}${l.unit ? " " + l.unit : ""}`);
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
}
/* ترتیب متغیرهای هر پترن — باید با متن پترن تأییدشده در پنل ملی‌پیامک یکی باشد. */
/* واژه‌گان ثابت متغیرها: هر کلید همیشه یک معنی دارد و در همهٔ پترن‌ها ثابت است */
const SMS_VARS = {
  code: "کد سفارش",
  branch: "نام شعبه",
  items: "فهرست اقلام",
  count: "تعداد اقلام",
  status: "وضعیت سفارش",
  date: "تاریخ و ساعت",
};
/* ترتیبی که اگر کاربر چیزی انتخاب نکرد، به‌صورت پیش‌فرض فرستاده می‌شود */
/* ترتیب یکسان در همهٔ پترن‌ها: ۰ کد سفارش، ۱ نام شعبه، ۲ فهرست اقلام، ۳ تعداد، ۴ وضعیت، ۵ تاریخ */
const DEFAULT_PATTERN_VARS = {
  order_created: ["code", "branch", "items"],
  order_shipped: ["code", "branch", "items"],
  order_received: ["code", "branch"],
};
const MAX_PATTERN_VARS = 5;

/* ساختار پترن ممکن است رشته (نسخهٔ قدیم) یا آبجکت {id, vars} باشد */
function patternSpecFor(settings, kind) {
  const raw = settings?.patterns?.[kind];
  if (!raw) return null;
  if (typeof raw === "string") {
    const id = Number(raw);
    return id > 0 ? { id, vars: DEFAULT_PATTERN_VARS[kind] || [] } : null;
  }
  const id = Number(raw.id);
  if (!Number.isFinite(id) || id <= 0) return null;
  const vars = Array.isArray(raw.vars) && raw.vars.length ? raw.vars.filter((v) => SMS_VARS[v]) : DEFAULT_PATTERN_VARS[kind] || [];
  return { id, vars: vars.slice(0, MAX_PATTERN_VARS) };
}
function patternValuesFor(spec, vars) {
  return (spec?.vars || []).map((k) => {
    let v = vars?.[k] ?? "";
    if (k === "items") v = String(v).slice(0, 160);
    return String(v);
  });
}

async function providerSend(to, message) {
  if (!smsConfigured()) {
    const err = new Error("sms_not_configured");
    err.httpStatus = 503;
    throw err;
  }
  if (SMS_DRY_RUN) return { dryRun: true, provider: SMS_PROVIDER, raw: null };

  if (SMS_PROVIDER === "kavenegar") {
    const url = `https://api.kavenegar.com/v1/${encodeURIComponent(SMS_API_KEY)}/sms/send.json`;
    const form = new URLSearchParams({ receptor: to.join(","), message });
    if (SMS_SENDER) form.set("sender", SMS_SENDER);
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
      signal: AbortSignal.timeout(20000),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok || j?.return?.status !== 200) {
      const err = new Error(`kavenegar_failed:${j?.return?.status || r.status}:${j?.return?.message || ""}`);
      err.httpStatus = 502;
      err.raw = j;
      throw err;
    }
    return { provider: "kavenegar", raw: j };
  }

  if (SMS_PROVIDER === "smsir") {
    const body = { lineNumber: Number(SMS_SENDER) || 0, messageText: message, mobiles: to, sendDateTime: null };
    const r = await fetch("https://api.sms.ir/v1/send/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/plain", "x-api-key": SMS_API_KEY },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
    const j = await r.json().catch(() => null);
    const st = j?.status;
    const okStatus = st === undefined || st === null || st === 1 || st === 200 || j?.data !== undefined;
    if (!r.ok || !okStatus) {
      const err = new Error(`smsir_failed:${st ?? r.status}:${j?.message || ""}`);
      err.httpStatus = 502;
      err.raw = j;
      throw err;
    }
    return { provider: "smsir", raw: j };
  }

  if (SMS_PROVIDER === "melipayamak") {
    /* هر گیرنده جداگانه ارسال می‌شود: ارسال تکی پایدارتر است و خطای یک شماره
       بقیه را از کار نمی‌اندازد. کدهای موقتی با فاصلهٔ کوتاه دوباره تلاش می‌شوند. */
    const TRANSIENT = new Set([3, 4, 6, 11]);
    const sendOne = async (phone) => {
      const form = new URLSearchParams({
        username: MELIPAYAMAK_USERNAME,
        password: SMS_API_KEY,
        to: phone,
        from: SMS_SENDER,
        text: message,
      });
      const r = await fetch(MELIPAYAMAK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
        signal: AbortSignal.timeout(20000),
      });
      const text = (await r.text().catch(() => "")).trim();
      let value = text;
      try {
        const j = JSON.parse(text);
        value = j?.Value ?? j?.value ?? j?.ReturnValue ?? j?.result ?? j;
      } catch { /* پاسخ متنی یا XML */ }
      const numText = String(value ?? "").replace(/[^\d-]/g, "");
      const num = numText === "" ? NaN : Number(numText);
      const hint = MELIPAYAMAK_ERRORS[String(num)] || "";
      const ok = r.ok && Number.isFinite(num) && num > 0 && !hint;
      return { ok, phone, code: Number.isFinite(num) ? num : null, hint, httpStatus: r.status, raw: text.slice(0, 200) };
    };

    const sentTo = [];
    const failed = [];
    for (const phone of to) {
      let res = null;
      for (let attempt = 0; attempt <= SMS_RETRY; attempt++) {
        if (attempt > 0) await new Promise((r) => setTimeout(r, 1200 * attempt));
        try {
          res = await sendOne(phone);
        } catch (e) {
          res = { ok: false, phone, code: null, hint: "", network: true, error: e.message };
        }
        if (res.ok) break;
        const transient = res.network || (res.code !== null && TRANSIENT.has(res.code));
        if (!transient) break;
      }
      if (res?.ok) sentTo.push(phone);
      else failed.push({ phone, code: res?.code ?? null, hint: res?.hint || (res?.network ? "خطای شبکه/تایم‌اوت" : "ارسال نشد"), raw: res?.raw || "" });
    }

    if (!sentTo.length) {
      const first = failed[0] || {};
      const err = new Error(first.hint ? `melipayamak: ${first.hint}` : `melipayamak_failed:${first.code ?? "unknown"}`);
      err.httpStatus = 502;
      err.raw = first.raw;
      err.failed = failed;
      throw err;
    }
    return { provider: "melipayamak", raw: "", sentTo, failed };
  }

  if (SMS_PROVIDER === "custom") {
    let headers = { "Content-Type": "application/json" };
    if (SMS_CUSTOM_HEADERS.trim()) {
      try { headers = { ...headers, ...JSON.parse(SMS_CUSTOM_HEADERS) }; } catch { /* ignore */ }
    }
    let bodyTemplate = SMS_CUSTOM_BODY.trim() || '{"to":"{to}","message":"{message}","sender":"{sender}"}';
    const rendered = bodyTemplate
      .replace(/\{to\}/g, to.join(","))
      .replace(/\{message\}/g, message.replace(/"/g, '\\"').replace(/\n/g, "\\n"))
      .replace(/\{sender\}/g, SMS_SENDER)
      .replace(/\{apiKey\}/g, SMS_API_KEY);
    const r = await fetch(SMS_CUSTOM_URL, {
      method: SMS_CUSTOM_METHOD,
      headers,
      body: SMS_CUSTOM_METHOD === "GET" ? undefined : rendered,
      signal: AbortSignal.timeout(20000),
    });
    const text = await r.text().catch(() => "");
    if (!r.ok) {
      const err = new Error(`custom_failed:${r.status}`);
      err.httpStatus = 502;
      err.raw = text;
      throw err;
    }
    return { provider: "custom", raw: text.slice(0, 500) };
  }

  const err = new Error(`unknown_provider:${SMS_PROVIDER}`);
  err.httpStatus = 500;
  throw err;
}
const SMS_DEDUP_WINDOW_MS = 60 * 1000;
const recentSmsDedup = new Map();
function isDuplicateSms(phone, sig) {
  const now = Date.now();
  for (const [k, ts] of recentSmsDedup.entries()) {
    if (now - ts > SMS_DEDUP_WINDOW_MS) recentSmsDedup.delete(k);
  }
  const key = `${phone}|${sig}`;
  const last = recentSmsDedup.get(key);
  if (last && now - last < SMS_DEDUP_WINDOW_MS) return true;
  recentSmsDedup.set(key, now);
  return false;
}
const smsRate = new Map();
function rateLimitSms(userId) {
  const now = Date.now();
  const stamps = (smsRate.get(userId) || []).filter((t) => now - t < SMS_RATE_WINDOW_MS);
  if (stamps.length >= SMS_RATE_MAX) return false;
  stamps.push(now);
  smsRate.set(userId, stamps);
  return true;
}
async function getSmsSettings() {
  const s = await readJSON(KEY_SMS_SETTINGS, null);
  if (!s || typeof s !== "object") return { ...DEFAULT_SMS_SETTINGS };
  return {
    ...DEFAULT_SMS_SETTINGS,
    ...s,
    templates: { ...DEFAULT_SMS_SETTINGS.templates, ...(s.templates || {}) },
    recipients: { ...DEFAULT_SMS_SETTINGS.recipients, ...(s.recipients || {}) },
    extraNumbers: Array.isArray(s.extraNumbers) ? s.extraNumbers : [],
    patterns: { ...DEFAULT_SMS_SETTINGS.patterns, ...(s.patterns || {}) },
  };
}
async function pushSmsLog(entry) {
  return withKeyLock(KEY_SMS_LOG, async () => {
    const log = await readJSON(KEY_SMS_LOG, []);
    const list = [entry, ...(Array.isArray(log) ? log : [])].slice(0, 200);
    await writeValue(KEY_SMS_LOG, JSON.stringify(list));
  });
}
/* گیرندگان مجاز بر اساس نقش و محل */
async function allowedRecipients(user, location) {
  const settings = await getSmsSettings();
  const users = await getUsers();
  const out = [];
  const push = (label, phone, group) => {
    const p = normalizePhone(phone);
    if (p && !out.some((x) => x.phone === p)) out.push({ label, phone: p, group });
  };
  if (location && LOCATIONS[location]) {
    users
      .filter((u) => u.role === "branch_manager" && u.location === location && u.active !== false)
      .forEach((u) => push(`سرپرست ${LOCATIONS[location]} (${u.name})`, u.phone, "branch_manager"));
  }
  (settings.recipients[location] || []).forEach((p, i) => push(`گیرنده ذخیره‌شدهٔ ${LOCATIONS[location] || ""} #${i + 1}`, p, "branch"));
  (settings.recipients.central || []).forEach((p, i) => push(`گیرنده ذخیره‌شدهٔ مرکزی #${i + 1}`, p, "central"));
  if (isCEO(user) || canManageUsers(user)) {
    Object.entries(settings.recipients).forEach(([loc, arr]) => {
      if (loc === location) return;
      (arr || []).forEach((p, i) => push(`گیرنده ذخیره‌شدهٔ ${LOCATIONS[loc] || loc} #${i + 1}`, p, "other"));
    });
  }
  settings.extraNumbers.forEach((p, i) => push(`شمارهٔ عمومی #${i + 1}`, p, "extra"));
  return out;
}
/* ارسال با پترن تأییدشده (خط خدماتی اشتراکی) — هر درخواست فقط یک گیرنده */
/* ------------------- متد اول: SendByBaseNumber روی SOAP ------------------- */
function xmlEsc(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function soapPatternXml(bodyId, to, values) {
  const items = (values || []).map((v) => `<string>${xmlEsc(v)}</string>`).join("");
  return `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <SendByBaseNumber xmlns="http://tempuri.org/">
      <username>${xmlEsc(MELIPAYAMAK_USERNAME)}</username>
      <password>${xmlEsc(SMS_API_KEY)}</password>
      <text>${items}</text>
      <to>${xmlEsc(to)}</to>
      <bodyId>${Number(bodyId) || 0}</bodyId>
    </SendByBaseNumber>
  </soap:Body>
</soap:Envelope>`;
}
async function soapPatternSendOne(to, bodyId, values) {
  const xml = soapPatternXml(bodyId, to, values);
  const call = (url) =>
    fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "text/xml; charset=utf-8",
        SOAPAction: '"http://tempuri.org/SendByBaseNumber"',
      },
      body: xml,
      signal: AbortSignal.timeout(20000),
    });
  let r;
  try {
    r = await call(MELIPAYAMAK_SOAP_URL);
  } catch {
    r = await call(MELIPAYAMAK_SOAP_URL.replace(/^https:/, "http:"));
  }
  const raw = (await r.text().catch(() => "")).trim();
  const fault = raw.match(/<faultstring[^>]*>([\s\S]*?)<\/faultstring>/i);
  const m = raw.match(/<SendByBaseNumberResult[^>]*>([\s\S]*?)<\/SendByBaseNumberResult>/i);
  const value = m ? m[1].trim() : "";
  const digits = value.replace(/[^\d-]/g, "");
  const num = digits === "" || digits === "-" ? NaN : Number(digits);
  const hint = MELIPAYAMAK_ERRORS[String(num)] || (fault ? String(fault[1]).trim() : "");
  const ok = r.ok && Number.isFinite(num) && num > 0 && !hint;
  return { ok, phone: to, code: Number.isFinite(num) ? num : null, hint, raw: raw.slice(0, 300), transport: "soap" };
}
async function providerSendPattern(to, bodyId, values) {
  if (!smsConfigured()) {
    const err = new Error("sms_not_configured");
    err.httpStatus = 503;
    throw err;
  }
  if (SMS_DRY_RUN) return { dryRun: true, provider: SMS_PROVIDER, raw: null, sentTo: to, failed: [] };
  const TRANSIENT = new Set([3, 4, 6, 11, 19]);
  const sendOne = async (phone) => {
    if (MELIPAYAMAK_PATTERN_METHOD === "soap") return soapPatternSendOne(phone, bodyId, values);
    const form = new URLSearchParams({
      username: MELIPAYAMAK_USERNAME,
      password: SMS_API_KEY,
      text: values.join(";"),
      to: phone,
      bodyId: String(bodyId),
    });
    const r = await fetch(MELIPAYAMAK_PATTERN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
      signal: AbortSignal.timeout(20000),
    });
    const raw = (await r.text().catch(() => "")).trim();
    let value = raw;
    try {
      const j = JSON.parse(raw);
      value = j?.Value ?? j?.value ?? j?.ReturnValue ?? j?.result ?? j;
    } catch {}
    const digits = String(value ?? "").replace(/[^\d-]/g, "");
    const num = digits === "" || digits === "-" ? NaN : Number(digits);
    const hint = MELIPAYAMAK_ERRORS[String(num)] || "";
    const ok = r.ok && Number.isFinite(num) && num > 0 && !hint;
    return { ok, phone, code: Number.isFinite(num) ? num : null, hint, raw };
  };
  const sentTo = [];
  const failed = [];
  for (const phone of to) {
    let res = null;
    for (let attempt = 0; attempt <= SMS_RETRY; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 1500 * attempt));
      try {
        res = await sendOne(phone);
      } catch (e) {
        res = { ok: false, phone, code: null, hint: "", network: true };
      }
      if (res.ok) break;
      const transient = res.network || (res.code !== null && TRANSIENT.has(res.code));
      if (!transient) break;
    }
    if (res?.ok) sentTo.push(phone);
    else failed.push({ phone, code: res?.code ?? null, hint: res?.hint || (res?.network ? "خطای شبکه" : ""), raw: res?.raw || null });
  }
  if (!sentTo.length) {
    const first = failed[0] || {};
    const msg = first.hint ? `melipayamak(پترن): ${first.hint}` : `melipayamak_pattern_failed:${first.code ?? "unknown"}`;
    const err = new Error(msg);
    err.httpStatus = 502;
    err.failed = failed;
    err.code = first.code ?? null;
    err.hint = first.hint || "";
    err.raw = first.raw || null;
    err.bodyId = bodyId;
    err.values = values;
    throw err;
  }
  return { provider: "melipayamak", pattern: true, raw: "", sentTo, failed };
}

const SMS_KIND_LABELS = {
  order_created: "ثبت درخواست",
  order_shipped: "ارسال سفارش",
  order_received: "تأیید دریافت",
};
async function sendSms({ to, message, user, order, kind, pattern, partIndex = 1, totalParts = 1 }) {
  const recipients = (Array.isArray(to) ? to : [to]).map(normalizePhone).filter(Boolean);
  const unique = Array.from(new Set(recipients));
  if (!unique.length) {
    const err = new Error("no_recipients");
    err.httpStatus = 400;
    throw err;
  }
  if (unique.length > SMS_MAX_RECIPIENTS) {
    const err = new Error("too_many_recipients");
    err.httpStatus = 400;
    throw err;
  }
  const text = String(message || "").trim();
  if (!text) {
    const err = new Error("empty_message");
    err.httpStatus = 400;
    throw err;
  }
  if (text.length > SMS_MAX_LEN) {
    const err = new Error("message_too_long");
    err.httpStatus = 400;
    throw err;
  }

  let result = null;
  let errorText = "";
  let failedList = [];
  const bodyId = Number(pattern?.bodyId);
  const usePattern = SMS_PROVIDER === "melipayamak" && Number.isFinite(bodyId) && bodyId > 0;
  /* پیام خودکار فقط با پترن؛ ارسال متن آزاد روی خط تبلیغاتی ممنوع */
  const autoKind = String(kind || "").startsWith("auto:");
  const blockPlain = SMS_PROVIDER === "melipayamak" && !usePattern && autoKind && !SMS_ALLOW_PLAIN_AUTO;
  if (blockPlain) {
    errorText = "no_pattern_code: کد پترن برای این پیام خودکار تنظیم نشده است؛ ارسال با خط تبلیغاتی مسدود شد";
  } else {
    try {
      result = usePattern
        ? await providerSendPattern(unique, bodyId, Array.isArray(pattern?.values) ? pattern.values : [])
        : await providerSend(unique, text);
    } catch (e) {
      errorText = e.message;
      if (Array.isArray(e.failed)) failedList = e.failed;
    }
  }
  /* ارسال جزئی: بخشی از شماره‌ها رفته، بخشی نرفته */
  if (!errorText && Array.isArray(result?.failed) && result.failed.length) {
    failedList = result.failed;
    const sentCount = unique.length - failedList.length;
    const detail = failedList
      .map((f) => `${f.phone}${f.code ? ` (کد ${f.code})` : ""}: ${f.hint || "ارسال نشد"}`)
      .join(" | ");
    errorText = `${sentCount} از ${unique.length} شماره ارسال شد — ${detail}`;
  }
  const entry = {
    id: crypto.randomUUID(),
    at: Date.now(),
    atLabel: new Date().toLocaleString("fa-IR", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }),
    by: user?.name || "",
    byId: user?.sub || "",
    kind: kind || "manual",
    orderId: order?.id || null,
    orderCode: order ? String(order.id).slice(-6).toUpperCase() : null,
    to: unique,
    message: text,
    provider: SMS_PROVIDER,
    pattern: usePattern ? bodyId : null,
    patternValues: usePattern ? pattern?.values || [] : null,
    partIndex,
    totalParts,
    mode: usePattern ? "pattern" : blockPlain ? "blocked" : "plain",
    dryRun: Boolean(result?.dryRun),
    ok: !errorText,
    error: errorText,
    sentTo: Array.isArray(result?.sentTo) ? result.sentTo : (errorText ? [] : unique),
    failed: failedList,
  };
  await pushSmsLog(entry);
  if (errorText) {
    const err = new Error(errorText);
    err.httpStatus = 502;
    throw err;
  }
  return entry;
}
async function sendMultiPartOrderSms({ to, user, order, patternKind, settings, isAuto }) {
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
      kind: isAuto ? `auto:${patternKind}` : patternKind,
      pattern: pat,
      partIndex: i + 1,
      totalParts: itemChunks.length,
    });
    entries.push(entry);
  }
  return entries;
}
/* ارسال خودکار (بهترین‌تلاش؛ خطا باعث خطای درخواست نمی‌شود) */
async function autoSendForOrder(order, kind) {
  try {
    const settings = await getSmsSettings();
    if (!settings.enabled) return null;
    if (kind === "order_shipped" && !settings.autoOnShip) return null;
    if (kind === "order_received" && !settings.autoOnReceive) return null;
    const targets =
      kind === "order_shipped"
        ? [...(settings.recipients[order.sourceLocation] || []), ...(settings.recipients.central || [])]
        : [...(settings.recipients.central || []), ...(settings.recipients[order.sourceLocation] || [])];
    const extra = [];
    if (kind === "order_shipped") {
      const users = await getUsers();
      users
        .filter((u) => u.role === "branch_manager" && u.location === order.sourceLocation && u.active !== false)
        .forEach((u) => extra.push(u.phone));
    }
    const to = Array.from(new Set([...targets, ...extra].map(normalizePhone).filter(Boolean)));
    if (!to.length) return null;
    const entries = await sendMultiPartOrderSms({
      to,
      user: { name: "سیستم", sub: "system" },
      order,
      patternKind: kind,
      settings,
      isAuto: true,
    });
    return entries[0] || null;
  } catch (e) {
    console.error("auto SMS failed:", e.message);
    return null;
  }
}

/* --------------------------------- health ------------------------------ */
app.get("/", (req, res) => res.json({ ok: true, service: "boteh-backend", version: VERSION }));
app.get("/health", async (req, res) => {
  const strict = req.query.strict === "1" || req.query.strict === "true";
  try {
    const t0 = Date.now();
    const col = await Promise.race([
      connectDB(),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("db_ping_timeout_4000ms")), 4000)
      ),
    ]);
    if (dbInstance) await dbInstance.command({ ping: 1 });
    const dbPingMs = Date.now() - t0;
    const activeInfo = await inspectKvCollection(client, activeDbName, COLLECTION_NAME);
    const scanned = await scanAllAccessibleDatabases(client);
    const docs = await col.find({}, { projection: { _id: 0, key: 1 } }).toArray();
    const keySet = new Set(docs.map((d) => d.key));
    const inventoryLocationsCount = docs.filter((d) =>
      String(d.key).startsWith("boteh-inventory-items:")
    ).length;
    res.json({
      ok: true,
      version: VERSION,
      db: "connected",
      dbPingMs,
      dbName: activeDbName,
      uriDbName: URI_DB_NAME || null,
      dbEnvVar: MONGO_ENV_VAR,
      collection: COLLECTION_NAME,
      documentsCount: docs.length,
      hasUsers: keySet.has(KEY_USERS),
      hasOrders: keySet.has(KEY_ORDERS),
      ordersCount: activeInfo.ordersCount,
      hasHrData: keySet.has(KEY_HR_DATA),
      inventoryLocationsCount,
      inventorySummary: activeInfo.inventoryKeys,
      databasesScanned: scanned.map((s) => ({
        dbName: s.dbName,
        collection: s.collection,
        docsCount: s.docsCount,
        nonZeroInventoryItems: s.nonZeroInventoryItems,
        totalInventoryItems: s.totalInventoryItems,
        hasUsers: s.hasUsers,
        hasOrders: s.hasOrders,
        isActive: s.dbName === activeDbName && s.collection === COLLECTION_NAME,
      })),
      ...(alternateDbHint ? { alternateDbWithData: alternateDbHint } : {}),
      bootstrapConfigured: Boolean(BOOTSTRAP_MANAGER_CODE) && Boolean(BOOTSTRAP_MANAGER_PASSWORD),
      smsConfigured: smsConfigured(),
      smsProvider: SMS_PROVIDER,
      smsDryRun: SMS_DRY_RUN,
      smsSenderSet: Boolean(SMS_SENDER),
      melipayamakUserSet: Boolean(MELIPAYAMAK_USERNAME),
      patternsEnabled: Boolean(SMS_PROVIDER === "melipayamak"),
      patternMethod: MELIPAYAMAK_PATTERN_METHOD,
      patternOnlyForAuto: !SMS_ALLOW_PLAIN_AUTO,
    });
  } catch (e) {
    res.status(strict ? 503 : 200).json({
      ok: false,
      version: VERSION,
      db: "error",
      dbConfigured: Boolean(MONGODB_URI),
      dbEnvVar: MONGO_ENV_VAR,
      dbName: activeDbName,
      error: sanitizeDbError(e),
    });
  }
});

/* -------- CEO-only DB Diagnostics & Inventory Recovery Endpoints -------- */
const SAFE_IDENT_RE = /^[a-zA-Z0-9_.-]{1,64}$/;
const SAFE_INV_KEY_RE = /^(?:boteh-inventory-items(?::[a-zA-Z0-9_-]{1,32})?|boteh-backup-inventory:[a-zA-Z0-9_:-]{1,64})$/;
const SAFE_LOC_RE = /^[a-zA-Z0-9_-]{1,32}$/;

app.get("/api/admin/db-diagnostics", auth, async (req, res) => {
  if (!isCEO(req.user)) return res.status(403).json({ ok: false, error: "ceo_only" });
  try {
    await connectDB();
    const activeInfo = await inspectKvCollection(client, activeDbName, COLLECTION_NAME);
    const scanned = await scanAllAccessibleDatabases(client);
    res.json({
      ok: true,
      version: VERSION,
      dbName: activeDbName,
      uriDbName: URI_DB_NAME || null,
      collection: COLLECTION_NAME,
      storageMode: "mongodb",
      documentsCount: activeInfo.docsCount,
      ordersCount: activeInfo.ordersCount,
      inventoryKeys: activeInfo.inventoryKeys,
      databases: scanned.map((s) => ({
        dbName: s.dbName,
        collection: s.collection,
        docsCount: s.docsCount,
        inventoryKeys: s.inventoryKeys,
        nonZeroInventoryItems: s.nonZeroInventoryItems,
        hasUsers: s.hasUsers,
        hasOrders: s.hasOrders,
        isActive: s.dbName === activeDbName && s.collection === COLLECTION_NAME,
      })),
    });
  } catch (e) {
    res.status(503).json({ ok: false, error: sanitizeDbError(e) });
  }
});

app.post("/api/admin/db-recover", auth, async (req, res) => {
  if (!isCEO(req.user)) return res.status(403).json({ ok: false, error: "ceo_only" });
  try {
    await connectDB();
    const sourceDb = String(req.body?.sourceDb || "").trim();
    const sourceCollection = String(req.body?.sourceCollection || "").trim();
    const sourceKey = String(req.body?.sourceKey || "").trim();
    const targetLocation = String(req.body?.targetLocation || "").trim();

    if (
      !SAFE_IDENT_RE.test(sourceDb) ||
      SYSTEM_DBS.has(sourceDb) ||
      !SAFE_IDENT_RE.test(sourceCollection) ||
      !SAFE_INV_KEY_RE.test(sourceKey) ||
      !SAFE_LOC_RE.test(targetLocation)
    ) {
      return res.status(400).json({ ok: false, error: "invalid_recovery_params" });
    }

    const srcDoc = await client.db(sourceDb).collection(sourceCollection).findOne({ key: sourceKey });
    if (!srcDoc || typeof srcDoc.value !== "string") {
      return res.status(404).json({ ok: false, error: "source_not_found" });
    }
    const summary = summarizeInventoryValue(srcDoc.value);
    if (summary.totalItems === 0) {
      return res.status(400).json({ ok: false, error: "source_inventory_empty" });
    }

    const targetKey = `boteh-inventory-items:${targetLocation}`;
    await withKeyLock(targetKey, async () => {
      const existing = await readValue(targetKey, null);
      if (existing.exists && existing.value) {
        const prevSummary = summarizeInventoryValue(existing.value);
        if (prevSummary.nonZeroItems > 0) {
          await writeValue(`boteh-backup-inventory:${targetLocation}`, existing.value);
        }
      }
      await writeValue(targetKey, srcDoc.value);
    });

    res.json({
      ok: true,
      targetKey,
      restoredItems: summary.totalItems,
      nonZeroItems: summary.nonZeroItems,
      totalQuantity: summary.totalQuantity,
    });
  } catch (e) {
    console.error("db-recover error:", sanitizeDbError(e));
    res.status(503).json({ ok: false, error: "db_recover_failed" });
  }
});

/* --------------------------------- auth -------------------------------- */
app.post("/api/auth/bootstrap-manager", async (req, res) => {
  try {
    if (!BOOTSTRAP_MANAGER_CODE || !BOOTSTRAP_MANAGER_PASSWORD) return res.status(503).json({ ok: false, error: "bootstrap_disabled" });
    const users = await getUsers();
    if (users.some((u) => u.role === "ceo" && u.active !== false)) return res.status(409).json({ ok: false, error: "manager_already_exists" });
    const code = normalizeCode(req.body?.code);
    const password = String(req.body?.password || "");
    if (code !== normalizeCode(BOOTSTRAP_MANAGER_CODE) || password !== BOOTSTRAP_MANAGER_PASSWORD)
      return res.status(403).json({ ok: false, error: "invalid_bootstrap_credentials" });
    const hp = hashPassword(password);
    const ceo = { id: crypto.randomUUID(), code, name: "مدیرعامل", role: "ceo", location: "all", active: true, phone: "", passwordHash: hp.hash, passwordSalt: hp.salt, createdAt: Date.now() };
    users.push(ceo);
    await saveUsers(users);
    res.json({ ok: true, user: safeUser(ceo), token: makeToken(ceo) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, error: "server_error" });
  }
});
app.post("/api/auth/login", async (req, res) => {
  try {
    const code = normalizeCode(req.body?.code);
    const password = String(req.body?.password || "");
    const role = String(req.body?.role || "");
    const location = String(req.body?.location || "");
    if (!code || !password || !role || !location) return res.status(400).json({ ok: false, error: "missing_credentials" });
    const users = await getUsers();
    const user = users.find((u) => u.code === code);
    if (!user || user.active === false) return res.status(401).json({ ok: false, error: "invalid_credentials" });
    if (user.role !== role || (user.role !== "ceo" && user.location !== location)) return res.status(403).json({ ok: false, error: "wrong_role_or_location" });
    if (!user.passwordHash) return res.status(403).json({ ok: false, error: "password_not_set" });
    if (!verifyPassword(password, { hash: user.passwordHash, salt: user.passwordSalt })) return res.status(401).json({ ok: false, error: "invalid_credentials" });
    res.json({ ok: true, user: safeUser(user), token: makeToken(user) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, error: "server_error" });
  }
});
app.get("/api/auth/me", auth, async (req, res) => {
  const users = await getUsers();
  const u = users.find((x) => x.id === req.user.sub);
  if (!u || u.active === false) return res.status(401).json({ ok: false, error: "unauthorized" });
  res.json({ ok: true, user: safeUser(u), token: makeToken(u) });
});
app.post("/api/auth/change-password", auth, async (req, res) => {
  try {
    const current = String(req.body?.currentPassword || "");
    const next = String(req.body?.newPassword || "");
    if (next.length < 6) return res.status(400).json({ ok: false, error: "password_too_short" });
    const users = await getUsers();
    const u = users.find((x) => x.id === req.user.sub);
    if (!u || u.active === false) return res.status(401).json({ ok: false, error: "unauthorized" });
    if (!verifyPassword(current, { hash: u.passwordHash, salt: u.passwordSalt })) return res.status(401).json({ ok: false, error: "invalid_password" });
    const hp = hashPassword(next);
    u.passwordHash = hp.hash;
    u.passwordSalt = hp.salt;
    u.mustChangePassword = false;
    await saveUsers(users);
    res.json({ ok: true });
  } catch {
    res.status(500).json({ ok: false, error: "server_error" });
  }
});

/* --------------------------------- users ------------------------------- */
app.get("/api/users", auth, async (req, res) => {
  if (!canManageUsers(req.user)) return res.status(403).json({ ok: false, error: "manager_only" });
  const users = await getUsers();
  const visible = isCEO(req.user) ? users : users.filter((u) => u.location === req.user.location && u.role !== "ceo");
  res.json({ ok: true, users: visible.map(safeUser) });
});
app.post("/api/users", auth, async (req, res) => {
  try {
    if (!canManageUsers(req.user)) return res.status(403).json({ ok: false, error: "manager_only" });
    const code = normalizeCode(req.body?.code);
    const name = String(req.body?.name || "").trim();
    const role = String(req.body?.role || "staff");
    const location = String(req.body?.location || req.user.location || "branch1");
    const tempPassword = String(req.body?.tempPassword || "");
    const phoneRaw = req.body?.phone === undefined ? "" : String(req.body.phone).trim();
    const phone = phoneRaw ? normalizePhone(phoneRaw) : "";
    if (phoneRaw && !phone) return res.status(400).json({ ok: false, error: "invalid_phone" });
    if (!code || !name || !ROLES[role] || !LOCATIONS[location] || tempPassword.length < 6) return res.status(400).json({ ok: false, error: "invalid_user_data" });
    if (role === "ceo") return res.status(403).json({ ok: false, error: "cannot_create_ceo" });
    if (isBranchManager(req.user) && (location !== req.user.location || role !== "staff")) return res.status(403).json({ ok: false, error: "branch_scope" });
    const users = await getUsers();
    if (users.some((u) => u.code === code)) return res.status(409).json({ ok: false, error: "code_exists" });
    const hp = hashPassword(tempPassword);
    const user = {
      id: crypto.randomUUID(), code, name, role, location, phone, active: true,
      passwordHash: hp.hash, passwordSalt: hp.salt, mustChangePassword: true,
      createdAt: Date.now(), createdBy: req.user.sub,
    };
    users.push(user);
    await saveUsers(users);
    res.json({ ok: true, user: safeUser(user) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, error: "server_error" });
  }
});
app.patch("/api/users/:id", auth, async (req, res) => {
  try {
    if (!canManageUsers(req.user)) return res.status(403).json({ ok: false, error: "manager_only" });
    const users = await getUsers();
    const u = users.find((x) => x.id === req.params.id);
    if (!u) return res.status(404).json({ ok: false, error: "user_not_found" });
    if (u.role === "ceo" && !isCEO(req.user)) return res.status(403).json({ ok: false, error: "forbidden" });
    if (isBranchManager(req.user) && (u.location !== req.user.location || u.role === "ceo")) return res.status(403).json({ ok: false, error: "branch_scope" });
    if (req.body?.name !== undefined) u.name = String(req.body.name).trim();
    if (req.body?.code !== undefined) {
      const code = normalizeCode(req.body.code);
      if (!code) return res.status(400).json({ ok: false, error: "invalid_code" });
      if (users.some((x) => x.id !== u.id && x.code === code)) return res.status(409).json({ ok: false, error: "code_exists" });
      u.code = code;
    }
    if (req.body?.phone !== undefined) {
      const phoneRaw = String(req.body.phone || "").trim();
      const phone = phoneRaw ? normalizePhone(phoneRaw) : "";
      if (phoneRaw && !phone) return res.status(400).json({ ok: false, error: "invalid_phone" });
      u.phone = phone;
    }
    if (typeof req.body?.active === "boolean" && u.id !== req.user.sub) u.active = req.body.active;
    if (isCEO(req.user)) {
      if (req.body?.role && ROLES[req.body.role] && req.body.role !== "ceo") u.role = req.body.role;
      if (req.body?.location && (LOCATIONS[req.body.location] || req.body.location === "all")) u.location = req.body.location;
    }
    if (req.body?.resetPassword) {
      const hp = hashPassword(String(req.body.resetPassword));
      u.passwordHash = hp.hash;
      u.passwordSalt = hp.salt;
      u.mustChangePassword = true;
    }
    await saveUsers(users);
    res.json({ ok: true, user: safeUser(u) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, error: "server_error" });
  }
});
app.delete("/api/users/:id", auth, async (req, res) => {
  try {
    if (!canManageUsers(req.user)) return res.status(403).json({ ok: false, error: "manager_only" });
    if (req.params.id === req.user.sub) return res.status(400).json({ ok: false, error: "cannot_delete_self" });
    const users = await getUsers();
    const target = users.find((x) => x.id === req.params.id);
    if (!target) return res.status(404).json({ ok: false, error: "user_not_found" });
    if (isBranchManager(req.user) && (target.location !== req.user.location || target.role !== "staff")) return res.status(403).json({ ok: false, error: "branch_scope" });
    if (target.role === "ceo") return res.status(403).json({ ok: false, error: "cannot_delete_ceo" });
    await saveUsers(users.filter((x) => x.id !== target.id));
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, error: "server_error" });
  }
});
/* فهرست کاربران یک محل (بدون رمز) — برای نمایش «چه کسی در دسترس است» */
app.get("/api/users/public", auth, async (req, res) => {
  const users = await getUsers();
  const loc = String(req.query.location || "");
  const visible = isCEO(req.user)
    ? users
    : users.filter((u) => u.location === req.user.location || u.location === loc);
  res.json({
    ok: true,
    users: visible.filter((u) => u.active !== false).map((u) => ({
      id: u.id, name: u.name, role: u.role, roleLabel: ROLES[u.role] || u.role,
      location: u.location,
      locationLabel: u.location === "all" ? "همه" : LOCATIONS[u.location] || u.location,
      phone: isCEO(req.user) || canManageUsers(req.user) ? u.phone || "" : maskPhone(u.phone),
    })),
  });
});

/* -------------------------------- orders ------------------------------- */
app.get("/api/orders", auth, async (req, res) => {
  try {
    const orders = await readJSON(KEY_ORDERS, []);
    const list = Array.isArray(orders) ? orders : [];
    const scoped =
      isCEO(req.user) || req.user.location === "central" || req.user.location === "warehouse"
        ? list
        : list.filter((o) => o.sourceLocation === req.user.location);
    res.json({ ok: true, orders: scoped, updatedAt: (await readValue(KEY_ORDERS, null)).updatedAt });
  } catch {
    res.status(500).json({ ok: false, error: "server_error" });
  }
});
app.post("/api/orders", auth, async (req, res) => {
  try {
    if (!isBranchManager(req.user) && !isCEO(req.user)) return res.status(403).json({ ok: false, error: "manager_only" });
    const sourceLocation = isCEO(req.user) ? String(req.body?.sourceLocation || req.user.location || "branch1") : req.user.location;
    const lines = Array.isArray(req.body?.items) ? req.body.items : [];
    if (!lines.length) return res.status(400).json({ ok: false, error: "empty_order" });
    const clean = lines
      .map((l) => ({ itemId: String(l.itemId || ""), name: String(l.name || ""), unit: String(l.unit || ""), quantity: Number(l.quantity) || 0 }))
      .filter((l) => l.itemId && l.quantity > 0);
    if (!clean.length) return res.status(400).json({ ok: false, error: "empty_order" });
    const ts = new Date().toLocaleString("fa-IR", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
    const order = {
      id: crypto.randomUUID(),
      clientId: String(req.body?.clientId || ""),
      sourceLocation,
      sourceLabel: LOCATIONS[sourceLocation] || sourceLocation,
      requestedBy: req.user.name,
      createdAt: ts,
      createdAtMs: Date.now(),
      status: "در انتظار بررسی",
      items: clean,
      history: [{ status: "ثبت شد", at: ts, by: req.user.name }],
    };
    const saved = await withKeyLock(KEY_ORDERS, async () => {
      const current = await readJSON(KEY_ORDERS, []);
      const list = Array.isArray(current) ? current : [];
      // اگر همین سفارش قبلاً ثبت شده (تلاش دوباره پس از قطعی نت) دوباره اضافه نشود
      if (order.clientId && list.some((o) => o.clientId === order.clientId)) return list.find((o) => o.clientId === order.clientId);
      const next = [order, ...list];
      await writeValue(KEY_ORDERS, JSON.stringify(next));
      return order;
    });
    const settings = await getSmsSettings();
    if (settings.enabled) {
      const template = settings.templates.order_created || DEFAULT_SMS_SETTINGS.templates.order_created;
      const targets = [...(settings.recipients.central || [])];
      const to = Array.from(new Set(targets.map(normalizePhone).filter(Boolean)));
      if (to.length) {
        const vars = orderVars(saved);
        const spec = patternSpecFor(settings, "order_created");
        const pattern = spec ? { bodyId: spec.id, values: patternValuesFor(spec, vars) } : null;
        sendSms({ to, message: renderTemplate(template, vars), user: { name: "سیستم", sub: "system" }, order: saved, kind: "auto:order_created", pattern }).catch(() => {});
      }
    }
    res.json({ ok: true, order: saved });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, error: "server_error" });
  }
});
/* تغییر وضعیت یک سفارش؛ اثرش روی موجودی هم همین‌جا (سمت سرور) اعمال می‌شود */
app.patch("/api/orders/:id", auth, async (req, res) => {
  try {
    const action = String(req.body?.action || "");
    const status = ACTION_TO_STATUS[action];
    if (!status) return res.status(400).json({ ok: false, error: "invalid_action" });
    const result = await withKeyLock(KEY_ORDERS, async () => {
      const list = await readJSON(KEY_ORDERS, []);
      const orders = Array.isArray(list) ? list : [];
      const idx = orders.findIndex((o) => o.id === req.params.id);
      if (idx < 0) return { error: ["order_not_found", 404] };
      const order = { ...orders[idx] };
      const isBranch = String(order.sourceLocation || "").startsWith("branch");
      /* ۱) دسترسی نقش/محل */
      if (isCEO(req.user)) {
        /* مدیرعامل هر تغییری می‌تواند بدهد */
      } else if (action === "load" || action === "ship" || action === "quick_ship") {
        if (req.user.location !== "central") return { error: ["central_only", 403] };
      } else if (action === "receive") {
        if (!isBranch || req.user.location !== order.sourceLocation) return { error: ["branch_scope", 403] };
      }
      /* ۲) تکرار همان وضعیت (مثلاً وقتی صف آفلاین یک بار دیگر تلاش می‌کند) بی‌اثر و بی‌خطا برگردد */
      if (order.status === status) return { ok: true, order, unchanged: true, effects: [] };
      /* ۳) ترتیب درست وضعیت‌ها */
      if (action === "load" && order.status !== "در انتظار بررسی") return { error: ["invalid_transition", 409] };
      if ((action === "ship" || action === "quick_ship") && !["در انتظار بررسی", "در حال بارگیری"].includes(order.status))
        return { error: ["invalid_transition", 409] };
      if (action === "receive" && order.status !== "ارسال شد") return { error: ["invalid_transition", 409] };
      const ts = new Date().toLocaleString("fa-IR", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
      const history = [...(order.history || []), { status, at: ts, by: req.user.name }];
      order.status = status;
      order.history = history;
      order.updatedAt = ts;
      order.updatedAtMs = Date.now();
      if (status === "ارسال شد") order.shippedBy = req.user.name;
      if (status === "دریافت شد") order.receivedBy = req.user.name;
      if (status === "در حال بارگیری") order.loadingBy = req.user.name;

      const effects = [`status:${status}`];
      /* کسر از انبار مرکزی فقط یک‌بار، هنگام ارسال */
      if (status === "ارسال شد" && !order.stockOut) {
        const key = `boteh-inventory-items:central`;
        const inv = await readJSON(key, null);
        if (Array.isArray(inv)) {
          const { next, touched } = applyInventoryDelta(inv, order.items, "out");
          await writeValue(key, JSON.stringify(next));
          order.stockOut = true;
          effects.push(`out:central:${touched}`);
        }
      }
      /* افزودن به انبار شعبه فقط یک‌بار، هنگام دریافت */
      if (status === "دریافت شد" && !order.stockIn) {
        const key = `boteh-inventory-items:${order.sourceLocation}`;
        const inv = await readJSON(key, null);
        if (Array.isArray(inv)) {
          const { next, touched } = applyInventoryDelta(inv, order.items, "in");
          await writeValue(key, JSON.stringify(next));
          order.stockIn = true;
          effects.push(`in:${order.sourceLocation}:${touched}`);
        }
      }
      orders[idx] = order;
      await writeValue(KEY_ORDERS, JSON.stringify(orders));
      return { ok: true, order, effects };
    });
    if (result.error) return res.status(result.error[1]).json({ ok: false, error: result.error[0] });
    if (result.effects?.includes("status:ارسال شد")) autoSendForOrder(result.order, "order_shipped").catch(() => {});
    if (result.effects?.includes("status:دریافت شد")) autoSendForOrder(result.order, "order_received").catch(() => {});
    res.json({ ok: true, order: result.order, effects: result.effects || [], unchanged: !!result.unchanged });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, error: "server_error" });
  }
});

/* ------------------------------- inventory ----------------------------- */
/* ویرایش فقط-تعدادی موجودی یک محل (برای کارمندی که در زیرزمین نت ضعیف دارد):
   به جای فرستادن کل آرایه، فقط «قلم/تعداد» فرستاده می‌شود؛ پس تغییر بقیه افراد از بین نمی‌رود. */
app.post("/api/inventory/:loc/quantities", auth, async (req, res) => {
  try {
    const loc = String(req.params.loc || "");
    let allowedLocs = { ...LOCATIONS };
    try {
      const bc = await readJSON(KEY_BRAND_CONFIG, null);
      if (bc && bc.locations && typeof bc.locations === "object") {
        allowedLocs = { ...allowedLocs, ...bc.locations };
      }
    } catch {}
    if (!allowedLocs[loc]) return res.status(400).json({ ok: false, error: "invalid_location" });
    if (!canTouchLocation(req.user, loc)) return res.status(403).json({ ok: false, error: "forbidden" });
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (!items.length) return res.status(400).json({ ok: false, error: "empty_patch" });
    const key = `boteh-inventory-items:${loc}`;
    const out = await withKeyLock(key, async () => {
      const inv = await readJSON(key, []);
      const list = Array.isArray(inv) ? inv : [];
      const map = new Map(items.map((x) => [String(x.id), Math.max(0, Number(x.quantity) || 0)]));
      let touched = 0;
      const next = list.map((it) => {
        if (!map.has(String(it.id))) return it;
        const q = map.get(String(it.id));
        if (Number(it.quantity) === q) return it;
        touched += 1;
        return { ...it, quantity: q };
      });
      if (touched) await writeValue(key, JSON.stringify(next));
      return { value: JSON.stringify(next), touched, updatedAt: Date.now() };
    });
    res.json({ ok: true, key, value: out.value, updatedAt: out.updatedAt, touched: out.touched });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, error: "server_error" });
  }
});

/* --------------------------------- sms --------------------------------- */
app.get("/api/sms/status", auth, async (req, res) => {
  const settings = await getSmsSettings();
  res.json({
    ok: true,
    configured: smsConfigured(),
    provider: SMS_PROVIDER,
    sender: SMS_SENDER ? String(SMS_SENDER) : "",
    dryRun: SMS_DRY_RUN,
    enabled: settings.enabled,
    autoOnShip: settings.autoOnShip,
    autoOnReceive: settings.autoOnReceive,
    canEditSettings: isCEO(req.user),
    canSend: ["ceo", "branch_manager"].includes(req.user.role),
    canSendToAnyNumber: canSendSmsToAnyNumber(req.user),
    patternMethod: MELIPAYAMAK_PATTERN_METHOD,
    patternOnlyForAuto: !SMS_ALLOW_PLAIN_AUTO,
    /* کدهای پترن ثبت‌شده — null یعنی برای این حالت پترن نداریم و ارسال خودکار مسدود می‌شود */
    patterns: {
      order_created: patternSpecFor(settings, "order_created")?.id || null,
      order_shipped: patternSpecFor(settings, "order_shipped")?.id || null,
      order_received: patternSpecFor(settings, "order_received")?.id || null,
    },
  });
});
app.get("/api/sms/recipients", auth, async (req, res) => {
  try {
    const location = String(req.query.location || req.user.location || "");
    const recipients = await allowedRecipients(req.user, location);
    res.json({ ok: true, recipients });
  } catch {
    res.status(500).json({ ok: false, error: "server_error" });
  }
});
app.get("/api/sms/log", auth, async (req, res) => {
  if (!canManageUsers(req.user)) return res.status(403).json({ ok: false, error: "manager_only" });
  const log = await readJSON(KEY_SMS_LOG, []);
  res.json({ ok: true, log: Array.isArray(log) ? log.slice(0, 100) : [] });
});
/* تست پترن: پاسخ خام ملی‌پیامک برمی‌گردد تا مشخص شود مشکل سمت پنل است یا اپ */
app.post("/api/sms/test-pattern", auth, async (req, res) => {
  try {
    if (!isCEO(req.user)) return res.status(403).json({ ok: false, error: "ceo_only" });
    if (SMS_PROVIDER !== "melipayamak") return res.status(400).json({ ok: false, error: "provider_not_melipayamak" });
    const kind = String(req.body?.kind || "");
    if (!SMS_KIND_LABELS[kind]) return res.status(400).json({ ok: false, error: "bad_kind" });
    const phone = normalizePhone(req.body?.to);
    if (!phone) return res.status(400).json({ ok: false, error: "bad_phone" });
    const settings = await getSmsSettings();
    const spec = patternSpecFor(settings, kind);
    if (!spec?.id) return res.status(400).json({ ok: false, error: "no_pattern_code" });

    const sample = {
      code: "TEST01",
      branch: LOCATIONS[req.user.location] || "شعبه ۱",
      items: "کالای نمونه ×1",
      count: "1",
      status: "ارسال شد",
      date: new Date().toLocaleString("fa-IR", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }),
    };
    const values = patternValuesFor(spec, sample);
    const out = await providerSendPattern([phone], spec.id, values);
    return res.json({ ok: true, dryRun: SMS_DRY_RUN, provider: "melipayamak", bodyId: spec.id, values, result: out });
  } catch (e) {
    return res.status(502).json({
      ok: false,
      error: e.code || null,
      hint: e.hint || e.message || "",
      raw: e.raw || null,
      bodyId: e.bodyId || null,
      values: e.values || null,
    });
  }
});

app.post("/api/sms/send", auth, async (req, res) => {
  try {
    if (!smsConfigured()) return res.status(503).json({ ok: false, error: "sms_not_configured" });
    if (!rateLimitSms(req.user.sub)) return res.status(429).json({ ok: false, error: "sms_rate_limited" });
    let to = Array.isArray(req.body?.to) ? req.body.to : [req.body?.to];
    const orderId = req.body?.orderId ? String(req.body.orderId) : null;
    let order = null;
    if (orderId) {
      const list = await readJSON(KEY_ORDERS, []);
      order = (Array.isArray(list) ? list : []).find((o) => o.id === orderId) || null;
      if (order && !isCEO(req.user) && !["central", "warehouse"].includes(req.user.location) && req.user.location !== order.sourceLocation)
        return res.status(403).json({ ok: false, error: "order_out_of_scope" });
    }
    let location = req.body?.location ? String(req.body.location) : order?.sourceLocation || req.user.location;
    /* کاربر شعبه فقط برای شعبهٔ خودش می‌تواند پیام بفرستد */
    if (!isCEO(req.user) && !["central", "warehouse"].includes(req.user.location) && LOCATIONS[req.user.location]) location = req.user.location;
    const allowed = await allowedRecipients(req.user, location);
    const allowedSet = new Set(allowed.map((r) => r.phone));
    const extra = (Array.isArray(to) ? to : []).map(normalizePhone).filter((p) => p && !allowedSet.has(p));
    if (extra.length && !canSendSmsToAnyNumber(req.user)) return res.status(403).json({ ok: false, error: "recipient_not_allowed" });
    /* اگر شماره‌ای داده نشد، از قالب و گیرندگان ذخیره‌شده استفاده کن */
    if (!(Array.isArray(to) ? to.filter(Boolean) : []).length) {
      const settings = await getSmsSettings();
      to = [...(settings.recipients[location] || []), ...(settings.recipients.central || [])];
    }
    /* ملی‌پیامک: هر پیام مربوط به سفارش (حتی اگر از دکمه پیامک دستی روی کارت سفارش باز شده باشد)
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
          hint: `برای «${label}» کد پترن در تنظیمات پیامک ثبت نشده است؛ ارسال با خط تبلیغاتی انجام نمی‌شود.`,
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
    res.json({ ok: true, entry: entries[0], entries, totalParts: entries.length });
  } catch (e) {
    console.error("sms send failed:", e.message);
    res.status(e.httpStatus || 500).json({ ok: false, error: e.message, raw: e.raw ?? null });
  }
});

/* -------------------------------- storage ------------------------------ */
app.get("/api/storage/:key", auth, async (req, res) => {
  try {
    const key = req.params.key;
    if (!storageAllowedRead(key, req.user)) return res.status(403).json({ ok: false, error: "forbidden" });
    let doc = await readValue(key, null);
    // سازگاری با نسخه قبلی: انبار شعبه ۱ قبلاً زیر یک کلید بدون محل ذخیره می‌شد
    if (!doc.exists && key === "boteh-inventory-items:branch1") {
      const legacy = await readValue("boteh-inventory-items", null);
      if (legacy.exists) {
        await writeValue(key, legacy.value);
        doc = { value: legacy.value, updatedAt: legacy.updatedAt, exists: true };
      }
    }
    if (!doc.exists) return res.status(404).json({ ok: false, error: "not_found" });
    res.json({ ok: true, key, value: doc.value, updatedAt: doc.updatedAt });
  } catch (e) {
    console.error("storage GET error:", sanitizeDbError(e));
    res.status(503).json({ ok: false, error: "db_unavailable" });
  }
});
function inventoryStaffEditAllowed(oldValueStr, newValueStr) {
  let oldArr = [], newArr = [];
  try { oldArr = oldValueStr ? JSON.parse(oldValueStr) : []; } catch { oldArr = []; }
  try { newArr = JSON.parse(newValueStr); } catch { return false; }
  if (!Array.isArray(newArr)) return false;
  if (oldArr.length === 0) return true;
  if (oldArr.length !== newArr.length) return false;
  const oldMap = new Map(oldArr.map((x) => [x.id, x]));
  for (const item of newArr) {
    const prev = oldMap.get(item.id);
    if (!prev) return false;
    if (String(prev.name) !== String(item.name)) return false;
    if (String(prev.category) !== String(item.category)) return false;
    if (String(prev.unit) !== String(item.unit)) return false;
    if (Number(prev.minThreshold) !== Number(item.minThreshold)) return false;
    if (String(prev.group || "") !== String(item.group || "")) return false;
  }
  return true;
}
app.put("/api/storage/:key", auth, async (req, res) => {
  try {
    const key = req.params.key;
    const { value } = req.body || {};
    if (typeof value !== "string") return res.status(400).json({ ok: false, error: "value_must_be_string" });
    if (key === "boteh-role-passwords") return res.status(410).json({ ok: false, error: "legacy_auth_removed" });
    if (!storageAllowedWrite(key, req.user)) return res.status(403).json({ ok: false, error: "forbidden" });
    if (key === KEY_SMS_SETTINGS) {
      try {
        const parsed = JSON.parse(value);
        if (typeof parsed !== "object" || parsed === null) throw new Error("bad");
      } catch {
        return res.status(400).json({ ok: false, error: "invalid_settings" });
      }
    }
    const out = await withKeyLock(key, async () => {
      if (key.startsWith("boteh-inventory-items:") && !isCEO(req.user) && !isBranchManager(req.user)) {
        const existing = await readValue(key, null);
        const oldValueStr = existing.exists ? existing.value : "[]";
        if (!inventoryStaffEditAllowed(oldValueStr, value)) {
          return { forbidden: true, oldValue: existing.exists ? existing.value : "" };
        }
      }
      if (key.startsWith("boteh-inventory-items:")) {
        const prevDoc = await readValue(key, null);
        if (prevDoc.exists && prevDoc.value) {
          const prevSum = summarizeInventoryValue(prevDoc.value);
          const nextSum = summarizeInventoryValue(value);
          if (prevSum.nonZeroItems > 0 && nextSum.nonZeroItems === 0) {
            const locPart = key.slice("boteh-inventory-items:".length);
            await writeValue(`boteh-backup-inventory:${locPart}`, prevDoc.value);
            console.warn(`⚠️ Saved backup boteh-backup-inventory:${locPart} (${prevSum.nonZeroItems} non-zero items) before zero overwrite.`);
          }
        }
      }
      const updatedAt = await writeValue(key, value);
      return { updatedAt };
    });
    if (out.forbidden) {
      return res.status(403).json({ ok: false, error: "staff_can_only_edit_quantity", value: out.oldValue, updatedAt: Date.now() });
    }
    res.json({ ok: true, key, value, updatedAt: out.updatedAt });
  } catch (e) {
    console.error("storage PUT error:", sanitizeDbError(e));
    res.status(503).json({ ok: false, error: "db_unavailable" });
  }
});
app.delete("/api/storage/:key", auth, async (req, res) => {
  try {
    if (!isCEO(req.user)) return res.status(403).json({ ok: false, error: "ceo_only" });
    const col = await connectDB();
    await col.deleteOne({ key: req.params.key });
    res.json({ ok: true });
  } catch {
    res.status(500).json({ ok: false, error: "server_error" });
  }
});

process.on("unhandledRejection", (reason) => {
  console.error("⚠️ Unhandled rejection:", sanitizeDbError(reason));
});
async function initDbWithRetry(attempt = 1) {
  try {
    await connectDB();
  } catch (e) {
    console.error(`❌ DB init failed (attempt ${attempt}):`, sanitizeDbError(e));
    if (MONGODB_URI && attempt < 5) {
      setTimeout(() => initDbWithRetry(attempt + 1), 4000 * attempt);
    }
  }
}
const srv = app.listen(PORT, "0.0.0.0", () => {
  console.log(`🚀 boteh-backend ${VERSION} on 0.0.0.0:${PORT} (dbEnv=${MONGO_ENV_VAR || "MISSING"}, targetDb=${activeDbName})`);
  initDbWithRetry(1);
});
const shutdown = async () => {
  try {
    if (client) await client.close();
  } catch {}
  srv.close(() => process.exit(0));
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
