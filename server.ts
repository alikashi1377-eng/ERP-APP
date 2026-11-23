import "dotenv/config";
import express from "express";
import cors from "cors";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import {
  LOCATIONS,
  ROLES,
  ACTION_TO_STATUS,
  DEFAULT_CATEGORY_ORDER,
  DEFAULT_UNITS,
  normalizePhone,
  normalizeCode,
  renderTemplate,
  orderVars,
  splitOrderItemsIntoChunks,
  splitPlainMessage,
  applyInventoryDelta,
  hashPassword,
  verifyPassword,
  OrderRecord,
  InventoryItem,
} from "./src/utils/botehLogic.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MONGODB_URI = process.env.MONGODB_URI || "";
const DB_NAME = process.env.DB_NAME || "boteh";
const COLLECTION_NAME = "boteh_data";
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || "*";
const SESSION_SECRET = process.env.SESSION_SECRET || "boteh-dev-session-secret-key-2026";
const BOOTSTRAP_MANAGER_CODE = process.env.BOOTSTRAP_MANAGER_CODE || "admin";
const BOOTSTRAP_MANAGER_PASSWORD = process.env.BOOTSTRAP_MANAGER_PASSWORD || "admin123";
const SESSION_TTL_MS = 1000 * 60 * 60 * 12;
const VERSION = "v13.7";

/* ----------------------------- SMS config ----------------------------- */
const SMS_PROVIDER = String(process.env.SMS_PROVIDER || "melipayamak").trim().toLowerCase();
const SMS_API_KEY = process.env.SMS_API_KEY || "";
const SMS_SENDER = process.env.SMS_SENDER || "50004001201042";
const SMS_CUSTOM_URL = process.env.SMS_CUSTOM_URL || "";
const SMS_CUSTOM_METHOD = String(process.env.SMS_CUSTOM_METHOD || "POST").toUpperCase();
const SMS_CUSTOM_HEADERS = process.env.SMS_CUSTOM_HEADERS || "";
const SMS_CUSTOM_BODY = process.env.SMS_CUSTOM_BODY || "";
const MELIPAYAMAK_USERNAME = process.env.MELIPAYAMAK_USERNAME || "";
const MELIPAYAMAK_PATTERN_METHOD = String(
  process.env.MELIPAYAMAK_PATTERN_METHOD || "rest"
)
  .trim()
  .toLowerCase();
const SMS_MAX_LEN = 1200; // سقف کل متن ورودی (در صورت بلند بودن، خودکار دو/چند مرحله‌ای ارسال می‌شود)
const SMS_PART_LIMIT = 140; // سقف مجاز هر مرحله برای جلوگیری از بریده شدن اقلام
const SMS_ALLOW_PLAIN_AUTO =
  String(process.env.SMS_ALLOW_PLAIN_AUTO || "false").trim().toLowerCase() === "true";
const SMS_MAX_RECIPIENTS = 20;
const SMS_RATE_MAX = 30;
const SMS_RATE_WINDOW_MS = 10 * 60 * 1000;
const SMS_DEDUP_WINDOW_MS = 60 * 1000;

const SMS_DRY_RUN =
  String(process.env.SMS_DRY_RUN || "").trim().toLowerCase() === "true" ||
  SMS_PROVIDER === "none" ||
  (SMS_PROVIDER === "custom" ? !SMS_CUSTOM_URL : !SMS_API_KEY);

const KEY_USERS = "boteh-users";
const KEY_ORDERS = "boteh-central-orders";
const KEY_SMS_SETTINGS = "boteh-sms-settings";
const KEY_SMS_LOG = "boteh-sms-log";
const KEY_CATALOG_META = "boteh-catalog-meta";
const KEY_WASTE_LOG = "boteh-waste-log";
const KEY_AUDIT_LOG = "boteh-audit-log";
const KEY_BRAND_CONFIG = "boteh-brand-config";
const KEY_HR_DATA = "boteh-hr-data";

const DEFAULT_SMS_SETTINGS = {
  enabled: true,
  autoOnShip: true,
  autoOnReceive: false,
  multiPartSms: true,
  partCharLimit: 140,
  templates: {
    order_created: "بوته | ثبت درخواست {branch} — {count} قلم، کد {code}",
    order_shipped: "بوته | سفارش {code} برای {branch} ارسال شد: {items}",
    order_received: "بوته | {branch} دریافت سفارش {code} را تأیید کرد.",
  },
  recipients: { branch1: ["09133242304"], central: ["09133282178"], warehouse: ["09373599977"] },
  extraNumbers: [],
  patterns: {
    order_created: { id: "573289", vars: ["code", "branch", "items"] },
    order_shipped: { id: "573291", vars: ["code", "branch", "items"] },
    order_received: { id: "", vars: ["code", "branch"] },
  },
};

/* ------------------------- Storage Layer (Mongo + Local Fallback) ------------------------- */
const LOCAL_STORE_PATH = path.resolve(__dirname, ".boteh-local-db.json");
let memoryStore: Record<string, { value: string; updatedAt: number }> = {};

function loadLocalStore() {
  try {
    if (fs.existsSync(LOCAL_STORE_PATH)) {
      memoryStore = JSON.parse(fs.readFileSync(LOCAL_STORE_PATH, "utf8"));
    }
  } catch {
    memoryStore = {};
  }
}
function saveLocalStore() {
  try {
    fs.writeFileSync(LOCAL_STORE_PATH, JSON.stringify(memoryStore, null, 2), "utf8");
  } catch {
    // ignore
  }
}
loadLocalStore();

function ensureInitialDemoData() {
  if (!memoryStore[KEY_USERS]) {
    const ceoPass = hashPassword("123456");
    const mgrPass = hashPassword("123456");
    const staffPass = hashPassword("123456");
    const centralPass = hashPassword("123456");
    const demoUsers = [
      {
        id: "user-ceo-1",
        code: "100",
        name: "علی کاشی (مدیرعامل)",
        role: "ceo",
        location: "all",
        active: true,
        phone: "09138201042",
        passwordHash: ceoPass.hash,
        passwordSalt: ceoPass.salt,
        createdAt: Date.now() - 86400000 * 5,
      },
      {
        id: "user-mgr-b1",
        code: "200",
        name: "امیر حسین پناهی (سرپرست شعبه ۱)",
        role: "branch_manager",
        location: "branch1",
        active: true,
        phone: "09133242304",
        passwordHash: mgrPass.hash,
        passwordSalt: mgrPass.salt,
        createdAt: Date.now() - 86400000 * 4,
      },
      {
        id: "user-staff-b1",
        code: "201",
        name: "سارا احمدی (کارمند شعبه ۱)",
        role: "staff",
        location: "branch1",
        active: true,
        phone: "09123334455",
        passwordHash: staffPass.hash,
        passwordSalt: staffPass.salt,
        createdAt: Date.now() - 86400000 * 3,
      },
      {
        id: "user-staff-central",
        code: "300",
        name: "حسین رضایی (مسئول شعبه مرکزی)",
        role: "staff",
        location: "central",
        active: true,
        phone: "09133282178",
        passwordHash: centralPass.hash,
        passwordSalt: centralPass.salt,
        createdAt: Date.now() - 86400000 * 2,
      },
    ];
    memoryStore[KEY_USERS] = {
      value: JSON.stringify(demoUsers),
      updatedAt: Date.now(),
    };
  }
  if (!memoryStore[KEY_ORDERS]) {
    const ts = new Date().toLocaleString("fa-IR", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
    const demoOrders: OrderRecord[] = [
      {
        id: "ord-demo-ede123",
        clientId: "cli-demo-1",
        sourceLocation: "branch1",
        sourceLabel: "شعبه ۱",
        requestedBy: "امیر حسین پناهی",
        createdAt: ts,
        createdAtMs: Date.now() - 1800000,
        status: "در انتظار بررسی",
        items: [
          { itemId: "میوه تازه__موز", name: "موز", unit: "کارتن", quantity: 1 },
          { itemId: "میوه تازه__سیب", name: "سیب", unit: "سبد", quantity: 4 },
          { itemId: "مواد خشک__نسکافه", name: "نسکافه", unit: "کیلو", quantity: 2 },
          { itemId: "بسته‌بندی و ظروف__درب کاسه کیلویی", name: "درب کاسه کیلویی", unit: "کارتن", quantity: 1 },
          { itemId: "بسته‌بندی و ظروف__بطری ۰.۵ لیتری", name: "بطری ۰.۵ لیتری", unit: "بسته", quantity: 1 },
          { itemId: "بسته‌بندی و ظروف__قیف مینیاتوری", name: "قیف مینیاتوری", unit: "عدد", quantity: 100 },
          { itemId: "مواد شوینده__وایتکس", name: "وایتکس", unit: "عدد", quantity: 1 },
          { itemId: "مواد خشک__پسته", name: "چیپس", unit: "بسته", quantity: 10 },
          { itemId: "میوه منجمد__انبه", name: "ذرت منجمد", unit: "بسته", quantity: 2 },
          { itemId: "کیک و شیرینی__باقلوا", name: "پنیر پیتزا مطهر", unit: "بسته", quantity: 2 },
        ],
        history: [{ status: "ثبت شد", at: ts, by: "امیر حسین پناهی" }],
      },
      {
        id: "ord-demo-d54t14",
        clientId: "cli-demo-2",
        sourceLocation: "branch1",
        sourceLabel: "شعبه ۱",
        requestedBy: "امیر حسین پناهی",
        createdAt: ts,
        createdAtMs: Date.now() - 7200000,
        status: "ارسال شد",
        items: [
          { itemId: "مواد خشک__نسکافه", name: "نسکافه", unit: "کیلو", quantity: 5 },
          { itemId: "بسته‌بندی و ظروف__قیف مینیاتوری", name: "قیف مینیاتوری", unit: "عدد", quantity: 100 },
          { itemId: "مواد شوینده__مایع دستشویی", name: "باتکا", unit: "عدد", quantity: 1 },
        ],
        history: [
          { status: "ثبت شد", at: ts, by: "امیر حسین پناهی" },
          { status: "ارسال شد", at: ts, by: "حسین رضایی (مسئول شعبه مرکزی)" },
        ],
      },
    ];
    memoryStore[KEY_ORDERS] = {
      value: JSON.stringify(demoOrders),
      updatedAt: Date.now(),
    };
  }
  if (!memoryStore[KEY_SMS_SETTINGS]) {
    memoryStore[KEY_SMS_SETTINGS] = {
      value: JSON.stringify(DEFAULT_SMS_SETTINGS),
      updatedAt: Date.now(),
    };
  }
  if (!memoryStore[KEY_CATALOG_META]) {
    memoryStore[KEY_CATALOG_META] = {
      value: JSON.stringify({
        categories: DEFAULT_CATEGORY_ORDER,
        units: DEFAULT_UNITS,
      }),
      updatedAt: Date.now(),
    };
  }
  for (const loc of Object.keys(LOCATIONS)) {
    const sugKey = `boteh-order-suggestions:${loc}`;
    if (!memoryStore[sugKey]) {
      memoryStore[sugKey] = {
        value: "[]",
        updatedAt: Date.now(),
      };
    }
  }
  saveLocalStore();
}
ensureInitialDemoData();

async function readValue(key: string, fallbackValue: string | null) {
  const doc = memoryStore[key];
  if (!doc) return { value: fallbackValue, updatedAt: 0, exists: false };
  return { value: doc.value, updatedAt: doc.updatedAt || 0, exists: true };
}
async function writeValue(key: string, value: string) {
  const updatedAt = Date.now();
  memoryStore[key] = { value, updatedAt };
  saveLocalStore();
  return updatedAt;
}
async function readJSON<T>(key: string, fallback: T): Promise<T> {
  const { value } = await readValue(key, null);
  if (value === null || value === undefined || value === "") return fallback;
  try {
    const parsed = JSON.parse(value);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

const keyChains = new Map<string, Promise<unknown>>();
function withKeyLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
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
function b64url(buf: Buffer) {
  return Buffer.from(buf)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}
function sign(data: string) {
  return b64url(crypto.createHmac("sha256", SESSION_SECRET).update(data).digest());
}
interface UserRecord {
  id: string;
  code: string;
  name: string;
  role: string;
  location: string;
  active?: boolean;
  mustChangePassword?: boolean;
  phone?: string;
  passwordHash?: string;
  passwordSalt?: string;
  createdAt?: number;
  createdBy?: string;
}
interface TokenPayload {
  sub: string;
  code: string;
  role: string;
  location: string;
  name: string;
  iat: number;
}
function makeToken(user: UserRecord) {
  const payload: TokenPayload = {
    sub: user.id,
    code: user.code,
    role: user.role,
    location: user.location,
    name: user.name,
    iat: Date.now(),
  };
  const raw = b64url(Buffer.from(JSON.stringify(payload)));
  return `${raw}.${sign(raw)}`;
}
function readToken(token: string): TokenPayload | null {
  if (!SESSION_SECRET || !token) return null;
  const [raw, sig] = token.split(".");
  if (!raw || !sig) return null;
  const expected = sign(raw);
  const a = Buffer.from(sig),
    b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (!p.iat || Date.now() - p.iat > SESSION_TTL_MS) return null;
    return p;
  } catch {
    return null;
  }
}

declare global {
  namespace Express {
    interface Request {
      user?: TokenPayload;
    }
  }
}

function auth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  const user = readToken(token);
  if (!user) return res.status(401).json({ ok: false, error: "unauthorized" });
  req.user = user;
  next();
}
function isCEO(u?: TokenPayload | null) {
  return u?.role === "ceo";
}
function isBranchManager(u?: TokenPayload | null) {
  return u?.role === "branch_manager";
}
function canManageUsers(u?: TokenPayload | null) {
  return isCEO(u) || isBranchManager(u);
}
function canSendSmsToAnyNumber(u?: TokenPayload | null) {
  return isCEO(u) || isBranchManager(u);
}

function safeUser(u: UserRecord) {
  return {
    id: u.id,
    code: u.code,
    name: u.name,
    role: u.role,
    roleLabel: ROLES[u.role] || u.role,
    location: u.location || "branch1",
    locationLabel:
      u.location === "all" ? "همه" : LOCATIONS[u.location] || u.location || "شعبه ۱",
    active: u.active !== false,
    mustChangePassword: !!u.mustChangePassword,
    phone: u.phone || "",
  };
}
const maskPhone = (p?: string) => (p ? `****${String(p).slice(-4)}` : "");

async function getUsers(): Promise<UserRecord[]> {
  const users = await readJSON<UserRecord[]>(KEY_USERS, []);
  let changed = false;
  const migrated = (Array.isArray(users) ? users : []).map((u) => {
    const x = { ...u };
    if (x.role === "manager") {
      x.role = "ceo";
      x.location = "all";
      changed = true;
    }
    if (!x.location) {
      x.location = x.role === "ceo" ? "all" : "branch1";
      changed = true;
    }
    if (x.phone === undefined) {
      x.phone = "";
      changed = true;
    }
    return x;
  });
  if (changed) await saveUsers(migrated);
  return migrated;
}
async function saveUsers(users: UserRecord[]) {
  await withKeyLock(KEY_USERS, () => writeValue(KEY_USERS, JSON.stringify(users)));
}

function storageAllowedRead(key: string, u: TokenPayload) {
  if (isCEO(u)) return true;
  if (key === KEY_SMS_SETTINGS || key === KEY_CATALOG_META || key === KEY_BRAND_CONFIG || key === KEY_HR_DATA) return true;
  if (key === KEY_WASTE_LOG || key === KEY_AUDIT_LOG) return true;
  if (key === KEY_SMS_LOG) return isBranchManager(u);
  if (key === KEY_ORDERS)
    return (
      ["branch_manager", "staff"].includes(u.role) ||
      u.location === "central" ||
      u.location === "warehouse"
    );
  if (key.startsWith("boteh-inventory-items:")) return key.split(":")[1] === u.location;
  if (key.startsWith("boteh-order-suggestions:")) return key.split(":")[1] === u.location;
  return false;
}
function storageAllowedWrite(key: string, u: TokenPayload) {
  if (isCEO(u)) return true;
  if (key === KEY_CATALOG_META) return isBranchManager(u);
  if (key === KEY_WASTE_LOG || key === KEY_AUDIT_LOG || key === KEY_HR_DATA) return true;
  if (key === KEY_BRAND_CONFIG || key === KEY_SMS_SETTINGS || key === KEY_SMS_LOG) return false;
  if (key === KEY_ORDERS) return u.role === "branch_manager" || u.location === "central";
  if (key.startsWith("boteh-inventory-items:")) return key.split(":")[1] === u.location;
  if (key.startsWith("boteh-order-suggestions:")) return key.split(":")[1] === u.location;
  return false;
}
function canTouchLocation(u: TokenPayload, loc: string) {
  if (isCEO(u)) return true;
  return u.location === loc;
}

/* ------------------------- sms: provider adapters ---------------------- */
function smsConfigured() {
  if (SMS_PROVIDER === "none") return false;
  if (SMS_PROVIDER === "custom") return Boolean(SMS_CUSTOM_URL);
  if (SMS_PROVIDER === "melipayamak")
    return Boolean(SMS_API_KEY && MELIPAYAMAK_USERNAME && SMS_SENDER) || SMS_DRY_RUN;
  return Boolean(SMS_API_KEY) || SMS_DRY_RUN;
}

const SMS_VARS: Record<string, string> = {
  code: "کد سفارش",
  branch: "نام شعبه",
  items: "فهرست اقلام",
  count: "تعداد اقلام",
  status: "وضعیت سفارش",
  date: "تاریخ و ساعت",
};
const DEFAULT_PATTERN_VARS: Record<string, string[]> = {
  order_created: ["code", "branch", "items"],
  order_shipped: ["code", "branch", "items"],
  order_received: ["code", "branch"],
};
const MAX_PATTERN_VARS = 5;

function patternSpecFor(settings: any, kind: string) {
  const raw = settings?.patterns?.[kind];
  if (!raw) return null;
  if (typeof raw === "string") {
    const id = Number(raw);
    return id > 0 ? { id, vars: DEFAULT_PATTERN_VARS[kind] || [] } : null;
  }
  const id = Number(raw.id);
  if (!Number.isFinite(id) || id <= 0) return null;
  const vars =
    Array.isArray(raw.vars) && raw.vars.length
      ? raw.vars.filter((v: string) => SMS_VARS[v])
      : DEFAULT_PATTERN_VARS[kind] || [];
  return { id, vars: vars.slice(0, MAX_PATTERN_VARS) };
}
function patternValuesFor(spec: { id: number; vars: string[] }, vars: Record<string, any>) {
  return (spec?.vars || []).map((k) => {
    let v = vars?.[k] ?? "";
    if (k === "items") v = String(v).slice(0, 160);
    return String(v);
  });
}

const recentSmsDedup = new Map<string, number>();
function isDuplicateSms(phone: string, signature: string): boolean {
  const now = Date.now();
  for (const [k, ts] of recentSmsDedup.entries()) {
    if (now - ts > SMS_DEDUP_WINDOW_MS) recentSmsDedup.delete(k);
  }
  const key = `${phone}|${signature}`;
  const last = recentSmsDedup.get(key);
  if (last && now - last < SMS_DEDUP_WINDOW_MS) {
    return true;
  }
  recentSmsDedup.set(key, now);
  return false;
}

const smsRate = new Map<string, number[]>();
function rateLimitSms(userId: string) {
  const now = Date.now();
  const stamps = (smsRate.get(userId) || []).filter((t) => now - t < SMS_RATE_WINDOW_MS);
  if (stamps.length >= SMS_RATE_MAX) return false;
  stamps.push(now);
  smsRate.set(userId, stamps);
  return true;
}

async function getSmsSettings() {
  const s = await readJSON<any>(KEY_SMS_SETTINGS, null);
  if (!s || typeof s !== "object") return { ...DEFAULT_SMS_SETTINGS };
  return {
    ...DEFAULT_SMS_SETTINGS,
    ...s,
    multiPartSms: s.multiPartSms !== false,
    partCharLimit: Number(s.partCharLimit) > 60 ? Number(s.partCharLimit) : SMS_PART_LIMIT,
    templates: { ...DEFAULT_SMS_SETTINGS.templates, ...(s.templates || {}) },
    recipients: { ...DEFAULT_SMS_SETTINGS.recipients, ...(s.recipients || {}) },
    extraNumbers: Array.isArray(s.extraNumbers) ? s.extraNumbers : [],
    patterns: { ...DEFAULT_SMS_SETTINGS.patterns, ...(s.patterns || {}) },
  };
}
async function pushSmsLog(entry: any) {
  return withKeyLock(KEY_SMS_LOG, async () => {
    const log = await readJSON<any[]>(KEY_SMS_LOG, []);
    const list = [entry, ...(Array.isArray(log) ? log : [])].slice(0, 200);
    await writeValue(KEY_SMS_LOG, JSON.stringify(list));
  });
}

async function allowedRecipients(user: TokenPayload, location: string) {
  const settings = await getSmsSettings();
  const users = await getUsers();
  const out: Array<{ label: string; phone: string; group: string }> = [];
  const push = (label: string, phone: string, group: string) => {
    const p = normalizePhone(phone);
    if (p && !out.some((x) => x.phone === p)) out.push({ label, phone: p, group });
  };
  if (location && LOCATIONS[location]) {
    users
      .filter((u) => u.role === "branch_manager" && u.location === location && u.active !== false)
      .forEach((u) =>
        push(`سرپرست ${LOCATIONS[location]} (${u.name})`, u.phone || "", "branch_manager")
      );
  }
  (settings.recipients[location] || []).forEach((p: string, i: number) =>
    push(`گیرنده ذخیره‌شدهٔ ${LOCATIONS[location] || ""} #${i + 1}`, p, "branch")
  );
  (settings.recipients.central || []).forEach((p: string, i: number) =>
    push(`گیرنده ذخیره‌شدهٔ مرکزی #${i + 1}`, p, "central")
  );
  if (isCEO(user) || canManageUsers(user)) {
    Object.entries(settings.recipients).forEach(([loc, arr]) => {
      if (loc === location) return;
      ((arr as string[]) || []).forEach((p, i) =>
        push(`گیرنده ذخیره‌شدهٔ ${LOCATIONS[loc] || loc} #${i + 1}`, p, "other")
      );
    });
  }
  settings.extraNumbers.forEach((p: string, i: number) =>
    push(`شمارهٔ عمومی #${i + 1}`, p, "extra")
  );
  return out;
}

const SMS_KIND_LABELS: Record<string, string> = {
  order_created: "ثبت درخواست",
  order_shipped: "ارسال سفارش",
  order_received: "تأیید دریافت",
};

async function sendSms({
  to,
  message,
  user,
  order,
  kind,
  pattern,
  partIndex,
  totalParts,
}: {
  to: string | string[];
  message: string;
  user?: { name: string; sub: string };
  order?: OrderRecord | null;
  kind?: string;
  pattern?: { bodyId: number; values: string[] } | null;
  partIndex?: number;
  totalParts?: number;
}) {
  const recipients = (Array.isArray(to) ? to : [to]).map(normalizePhone).filter(Boolean);
  const unique = Array.from(new Set(recipients));
  if (!unique.length) {
    const err: any = new Error("no_recipients");
    err.httpStatus = 400;
    throw err;
  }
  if (unique.length > SMS_MAX_RECIPIENTS) {
    const err: any = new Error("too_many_recipients");
    err.httpStatus = 400;
    throw err;
  }
  const text = String(message || "").trim();
  if (!text) {
    const err: any = new Error("empty_message");
    err.httpStatus = 400;
    throw err;
  }
  if (text.length > SMS_MAX_LEN) {
    const err: any = new Error("message_too_long");
    err.httpStatus = 400;
    throw err;
  }

  const bodyId = Number(pattern?.bodyId);
  const usePattern = SMS_PROVIDER === "melipayamak" && Number.isFinite(bodyId) && bodyId > 0;
  const sig = usePattern
    ? `pat:${bodyId}:${(pattern?.values || []).join(";")}`
    : `txt:${text}`;

  const filteredTargets = unique.filter((phone) => !isDuplicateSms(phone, sig));
  if (!filteredTargets.length) {
    const err: any = new Error("duplicate_sms_throttled");
    err.httpStatus = 429;
    throw err;
  }

  let errorText = "";
  const autoKind = String(kind || "").startsWith("auto:");
  const blockPlain =
    SMS_PROVIDER === "melipayamak" && !usePattern && autoKind && !SMS_ALLOW_PLAIN_AUTO;
  if (blockPlain) {
    errorText =
      "no_pattern_code: کد پترن برای این پیام خودکار تنظیم نشده است؛ ارسال با خط تبلیغاتی مسدود شد";
  }

  const entry = {
    id: crypto.randomUUID(),
    at: Date.now(),
    atLabel: new Date().toLocaleString("fa-IR", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }),
    by: user?.name || "",
    byId: user?.sub || "",
    kind: kind || "manual",
    orderId: order?.id || null,
    orderCode: order ? String(order.id).slice(-6).toUpperCase() : null,
    to: filteredTargets,
    message: text,
    provider: SMS_PROVIDER,
    pattern: usePattern ? bodyId : null,
    patternValues: usePattern ? pattern?.values || [] : null,
    partIndex: partIndex || 1,
    totalParts: totalParts || 1,
    mode: usePattern ? "pattern" : blockPlain ? "blocked" : "plain",
    dryRun: SMS_DRY_RUN,
    ok: !errorText,
    error: errorText,
    sentTo: errorText ? [] : filteredTargets,
    failed: [],
  };
  await pushSmsLog(entry);
  if (errorText) {
    const err: any = new Error(errorText);
    err.httpStatus = 502;
    throw err;
  }
  return entry;
}

/**
 * ارسال چندمرحله‌ای خودکار برای یک سفارش (در صورتی که لیست اقلام بیش از حد مجاز هر پیامک باشد)
 */
async function sendMultiPartOrderSms({
  to,
  order,
  kind,
  user,
  isAuto,
}: {
  to: string[];
  order: OrderRecord;
  kind: string;
  user: { name: string; sub: string };
  isAuto: boolean;
}) {
  const settings = await getSmsSettings();
  const template = settings.templates[kind] || (DEFAULT_SMS_SETTINGS.templates as any)[kind] || "";
  const spec = patternSpecFor(settings, kind);
  const stripPrefix = kind === "order_shipped" || spec?.id === 573291;
  const maxChunk = settings.multiPartSms !== false ? settings.partCharLimit || 140 : 160;
  const chunks =
    settings.multiPartSms !== false
      ? splitOrderItemsIntoChunks(order.items, maxChunk)
      : [orderVars(order, stripPrefix).items];

  const entries = [];
  for (let i = 0; i < chunks.length; i++) {
    const chunkText = chunks[i];
    const varsPlain = orderVars(order, false, chunkText);
    const varsPattern = orderVars(order, stripPrefix, chunkText);
    const msg = renderTemplate(template, varsPlain);
    const pattern = spec
      ? { bodyId: spec.id, values: patternValuesFor(spec, varsPattern) }
      : null;
    const entry = await sendSms({
      to,
      message: msg,
      user,
      order,
      kind: isAuto ? `auto:${kind}` : kind,
      pattern,
      partIndex: i + 1,
      totalParts: chunks.length,
    });
    entries.push(entry);
  }
  return entries;
}

async function autoSendForOrder(order: OrderRecord, kind: string) {
  try {
    const settings = await getSmsSettings();
    if (!settings.enabled) return null;
    if (kind === "order_shipped" && !settings.autoOnShip) return null;
    if (kind === "order_received" && !settings.autoOnReceive) return null;
    const targets =
      kind === "order_shipped"
        ? [
            ...(settings.recipients[order.sourceLocation] || []),
            ...(settings.recipients.central || []),
          ]
        : [
            ...(settings.recipients.central || []),
            ...(settings.recipients[order.sourceLocation] || []),
          ];
    const extra: string[] = [];
    if (kind === "order_shipped") {
      const users = await getUsers();
      users
        .filter(
          (u) =>
            u.role === "branch_manager" &&
            u.location === order.sourceLocation &&
            u.active !== false
        )
        .forEach((u) => {
          if (u.phone) extra.push(u.phone);
        });
    }
    const to = Array.from(new Set([...targets, ...extra].map(normalizePhone).filter(Boolean)));
    if (!to.length) return null;
    return await sendMultiPartOrderSms({
      to,
      order,
      kind,
      user: { name: "سیستم", sub: "system" },
      isAuto: true,
    });
  } catch (e: any) {
    console.error("auto SMS failed:", e.message);
    return null;
  }
}

const app = express();
app.use(express.json({ limit: "2mb" }));
app.use(
  cors({
    origin:
      ALLOWED_ORIGIN === "*" ? true : ALLOWED_ORIGIN.split(",").map((s) => s.trim()),
  })
);

/* --------------------------------- health ------------------------------ */
app.get("/health", async (_req, res) => {
  res.json({
    ok: true,
    version: VERSION,
    db: MONGODB_URI ? "mongodb" : "local-fallback",
    bootstrapConfigured:
      Boolean(BOOTSTRAP_MANAGER_CODE) && Boolean(BOOTSTRAP_MANAGER_PASSWORD),
    smsConfigured: smsConfigured(),
    smsProvider: SMS_PROVIDER,
    smsDryRun: SMS_DRY_RUN,
    smsSenderSet: Boolean(SMS_SENDER),
    melipayamakUserSet: Boolean(MELIPAYAMAK_USERNAME),
    patternsEnabled: Boolean(SMS_PROVIDER === "melipayamak"),
    patternMethod: MELIPAYAMAK_PATTERN_METHOD,
    patternOnlyForAuto: !SMS_ALLOW_PLAIN_AUTO,
  });
});

/* ------------------------- Liara Export Endpoints ------------------------- */
app.get("/api/liara/zip/:target", (req, res) => {
  const target = req.params.target;
  const zips: Record<string, { path: string; filename: string }> = {
    backend: {
      path: path.resolve(__dirname, "public/deploy-zips/boteh-backend.zip"),
      filename: "boteh-backend.zip",
    },
    frontend: {
      path: path.resolve(__dirname, "public/deploy-zips/boteh-frontend.zip"),
      filename: "boteh-frontend.zip",
    },
    "boteh-backend.zip": {
      path: path.resolve(__dirname, "public/deploy-zips/boteh-backend.zip"),
      filename: "boteh-backend.zip",
    },
    "boteh-frontend.zip": {
      path: path.resolve(__dirname, "public/deploy-zips/boteh-frontend.zip"),
      filename: "boteh-frontend.zip",
    },
    "boteh-backend-v13.6.zip": {
      path: path.resolve(__dirname, "public/deploy-zips/boteh-backend.zip"),
      filename: "boteh-backend.zip",
    },
    "boteh-frontend-v12.13.zip": {
      path: path.resolve(__dirname, "public/deploy-zips/boteh-frontend.zip"),
      filename: "boteh-frontend.zip",
    },
  };
  const info = zips[target];
  if (!info || !fs.existsSync(info.path)) {
    return res.status(404).json({ ok: false, error: "zip_not_found" });
  }
  const buf = fs.readFileSync(info.path);
  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", `attachment; filename="${info.filename}"`);
  res.setHeader("Content-Length", String(buf.length));
  res.send(buf);
});

app.get("/api/liara/export/:target", (_req, res) => {
  const target = _req.params.target;
  const files: Record<string, { path: string; filename: string }> = {
    "server.js": {
      path: path.resolve(__dirname, "liara-export/backend/server.js"),
      filename: "server.js",
    },
    "package.json": {
      path: path.resolve(__dirname, "liara-export/backend/package.json"),
      filename: "package.json",
    },
    "package-lock.json": {
      path: path.resolve(__dirname, "liara-export/backend/package-lock.json"),
      filename: "package-lock.json",
    },
    ".env.example": {
      path: path.resolve(__dirname, "liara-export/backend/.env.example"),
      filename: ".env.example",
    },
    "index.html": {
      path: path.resolve(__dirname, "liara-export/frontend/dist/index.html"),
      filename: "index.html",
    },
    "sw.js": {
      path: path.resolve(__dirname, "liara-export/frontend/dist/sw.js"),
      filename: "sw.js",
    },
    "index.source.html": {
      path: path.resolve(__dirname, "liara-export/frontend/src/index.source.html"),
      filename: "index.source.html",
    },
  };
  const info = files[target];
  if (!info || !fs.existsSync(info.path)) {
    return res.status(404).json({ ok: false, error: "file_not_found" });
  }
  const content = fs.readFileSync(info.path, "utf8");
  res.json({ ok: true, filename: info.filename, content });
});

/* --------------------------------- auth -------------------------------- */
app.post("/api/auth/bootstrap-manager", async (req, res) => {
  try {
    if (!BOOTSTRAP_MANAGER_CODE || !BOOTSTRAP_MANAGER_PASSWORD)
      return res.status(503).json({ ok: false, error: "bootstrap_disabled" });
    const users = await getUsers();
    if (users.some((u) => u.role === "ceo" && u.active !== false))
      return res.status(409).json({ ok: false, error: "manager_already_exists" });
    const code = normalizeCode(req.body?.code);
    const password = String(req.body?.password || "");
    if (
      code !== normalizeCode(BOOTSTRAP_MANAGER_CODE) ||
      password !== BOOTSTRAP_MANAGER_PASSWORD
    )
      return res.status(403).json({ ok: false, error: "invalid_bootstrap_credentials" });
    const hp = hashPassword(password);
    const ceo: UserRecord = {
      id: crypto.randomUUID(),
      code,
      name: "مدیرعامل",
      role: "ceo",
      location: "all",
      active: true,
      phone: "",
      passwordHash: hp.hash,
      passwordSalt: hp.salt,
      createdAt: Date.now(),
    };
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
    if (!code || !password || !role || !location)
      return res.status(400).json({ ok: false, error: "missing_credentials" });
    const users = await getUsers();
    const user = users.find((u) => u.code === code);
    if (!user || user.active === false)
      return res.status(401).json({ ok: false, error: "invalid_credentials" });
    if (user.role !== role || (user.role !== "ceo" && user.location !== location))
      return res.status(403).json({ ok: false, error: "wrong_role_or_location" });
    if (!user.passwordHash)
      return res.status(403).json({ ok: false, error: "password_not_set" });
    if (!verifyPassword(password, { hash: user.passwordHash, salt: user.passwordSalt }))
      return res.status(401).json({ ok: false, error: "invalid_credentials" });
    res.json({ ok: true, user: safeUser(user), token: makeToken(user) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, error: "server_error" });
  }
});

app.get("/api/auth/me", auth, async (req, res) => {
  const users = await getUsers();
  const u = users.find((x) => x.id === req.user!.sub);
  if (!u || u.active === false)
    return res.status(401).json({ ok: false, error: "unauthorized" });
  res.json({ ok: true, user: safeUser(u), token: makeToken(u) });
});

app.post("/api/auth/change-password", auth, async (req, res) => {
  try {
    const current = String(req.body?.currentPassword || "");
    const next = String(req.body?.newPassword || "");
    if (next.length < 6)
      return res.status(400).json({ ok: false, error: "password_too_short" });
    const users = await getUsers();
    const u = users.find((x) => x.id === req.user!.sub);
    if (!u || u.active === false)
      return res.status(401).json({ ok: false, error: "unauthorized" });
    if (!verifyPassword(current, { hash: u.passwordHash, salt: u.passwordSalt }))
      return res.status(401).json({ ok: false, error: "invalid_password" });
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
  if (!canManageUsers(req.user))
    return res.status(403).json({ ok: false, error: "manager_only" });
  const users = await getUsers();
  const visible = isCEO(req.user)
    ? users
    : users.filter((u) => u.location === req.user!.location && u.role !== "ceo");
  res.json({ ok: true, users: visible.map(safeUser) });
});

app.post("/api/users", auth, async (req, res) => {
  try {
    if (!canManageUsers(req.user))
      return res.status(403).json({ ok: false, error: "manager_only" });
    const code = normalizeCode(req.body?.code);
    const name = String(req.body?.name || "").trim();
    const role = String(req.body?.role || "staff");
    const location = String(req.body?.location || req.user!.location || "branch1");
    const tempPassword = String(req.body?.tempPassword || "");
    const phoneRaw = req.body?.phone === undefined ? "" : String(req.body.phone).trim();
    const phone = phoneRaw ? normalizePhone(phoneRaw) : "";
    if (phoneRaw && !phone)
      return res.status(400).json({ ok: false, error: "invalid_phone" });
    if (!code || !name || !ROLES[role] || !LOCATIONS[location] || tempPassword.length < 6)
      return res.status(400).json({ ok: false, error: "invalid_user_data" });
    if (role === "ceo")
      return res.status(403).json({ ok: false, error: "cannot_create_ceo" });
    if (
      isBranchManager(req.user) &&
      (location !== req.user!.location || role !== "staff")
    )
      return res.status(403).json({ ok: false, error: "branch_scope" });
    const users = await getUsers();
    if (users.some((u) => u.code === code))
      return res.status(409).json({ ok: false, error: "code_exists" });
    const hp = hashPassword(tempPassword);
    const user: UserRecord = {
      id: crypto.randomUUID(),
      code,
      name,
      role,
      location,
      phone,
      active: true,
      passwordHash: hp.hash,
      passwordSalt: hp.salt,
      mustChangePassword: true,
      createdAt: Date.now(),
      createdBy: req.user!.sub,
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
    if (!canManageUsers(req.user))
      return res.status(403).json({ ok: false, error: "manager_only" });
    const users = await getUsers();
    const u = users.find((x) => x.id === req.params.id);
    if (!u) return res.status(404).json({ ok: false, error: "user_not_found" });
    if (u.role === "ceo" && !isCEO(req.user))
      return res.status(403).json({ ok: false, error: "forbidden" });
    if (
      isBranchManager(req.user) &&
      (u.location !== req.user!.location || u.role === "ceo")
    )
      return res.status(403).json({ ok: false, error: "branch_scope" });
    if (req.body?.name !== undefined) u.name = String(req.body.name).trim();
    if (req.body?.code !== undefined) {
      const code = normalizeCode(req.body.code);
      if (!code) return res.status(400).json({ ok: false, error: "invalid_code" });
      if (users.some((x) => x.id !== u.id && x.code === code))
        return res.status(409).json({ ok: false, error: "code_exists" });
      u.code = code;
    }
    if (req.body?.phone !== undefined) {
      const phoneRaw = String(req.body.phone || "").trim();
      const phone = phoneRaw ? normalizePhone(phoneRaw) : "";
      if (phoneRaw && !phone)
        return res.status(400).json({ ok: false, error: "invalid_phone" });
      u.phone = phone;
    }
    if (typeof req.body?.active === "boolean" && u.id !== req.user!.sub)
      u.active = req.body.active;
    if (isCEO(req.user)) {
      if (req.body?.role && ROLES[req.body.role] && req.body.role !== "ceo")
        u.role = req.body.role;
      if (
        req.body?.location &&
        (LOCATIONS[req.body.location] || req.body.location === "all")
      )
        u.location = req.body.location;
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
    if (!canManageUsers(req.user))
      return res.status(403).json({ ok: false, error: "manager_only" });
    if (req.params.id === req.user!.sub)
      return res.status(400).json({ ok: false, error: "cannot_delete_self" });
    const users = await getUsers();
    const target = users.find((x) => x.id === req.params.id);
    if (!target) return res.status(404).json({ ok: false, error: "user_not_found" });
    if (
      isBranchManager(req.user) &&
      (target.location !== req.user!.location || target.role !== "staff")
    )
      return res.status(403).json({ ok: false, error: "branch_scope" });
    if (target.role === "ceo")
      return res.status(403).json({ ok: false, error: "cannot_delete_ceo" });
    await saveUsers(users.filter((x) => x.id !== target.id));
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, error: "server_error" });
  }
});

app.get("/api/users/public", auth, async (req, res) => {
  const users = await getUsers();
  const loc = String(req.query.location || "");
  const visible = isCEO(req.user)
    ? users
    : users.filter((u) => u.location === req.user!.location || u.location === loc);
  res.json({
    ok: true,
    users: visible
      .filter((u) => u.active !== false)
      .map((u) => ({
        id: u.id,
        name: u.name,
        role: u.role,
        roleLabel: ROLES[u.role] || u.role,
        location: u.location,
        locationLabel: u.location === "all" ? "همه" : LOCATIONS[u.location] || u.location,
        phone:
          isCEO(req.user) || canManageUsers(req.user) ? u.phone || "" : maskPhone(u.phone),
      })),
  });
});

/* -------------------------------- orders ------------------------------- */
app.get("/api/orders", auth, async (req, res) => {
  try {
    const orders = await readJSON<OrderRecord[]>(KEY_ORDERS, []);
    const list = Array.isArray(orders) ? orders : [];
    const scoped =
      isCEO(req.user) ||
      req.user!.location === "central" ||
      req.user!.location === "warehouse"
        ? list
        : list.filter((o) => o.sourceLocation === req.user!.location);
    res.json({
      ok: true,
      orders: scoped,
      updatedAt: (await readValue(KEY_ORDERS, null)).updatedAt,
    });
  } catch {
    res.status(500).json({ ok: false, error: "server_error" });
  }
});

app.post("/api/orders", auth, async (req, res) => {
  try {
    if (!isBranchManager(req.user) && !isCEO(req.user))
      return res.status(403).json({ ok: false, error: "manager_only" });
    const sourceLocation = isCEO(req.user)
      ? String(req.body?.sourceLocation || req.user!.location || "branch1")
      : req.user!.location;
    const lines = Array.isArray(req.body?.items) ? req.body.items : [];
    if (!lines.length) return res.status(400).json({ ok: false, error: "empty_order" });
    const clean = lines
      .map((l: any) => ({
        itemId: String(l.itemId || ""),
        name: String(l.name || ""),
        unit: String(l.unit || ""),
        quantity: Number(l.quantity) || 0,
      }))
      .filter((l: any) => l.itemId && l.quantity > 0);
    if (!clean.length) return res.status(400).json({ ok: false, error: "empty_order" });
    const ts = new Date().toLocaleString("fa-IR", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
    const order: OrderRecord = {
      id: crypto.randomUUID(),
      clientId: String(req.body?.clientId || ""),
      sourceLocation,
      sourceLabel: LOCATIONS[sourceLocation] || sourceLocation,
      requestedBy: req.user!.name,
      createdAt: ts,
      createdAtMs: Date.now(),
      status: "در انتظار بررسی",
      items: clean,
      history: [{ status: "ثبت شد", at: ts, by: req.user!.name }],
    };
    const saved = await withKeyLock(KEY_ORDERS, async () => {
      const current = await readJSON<OrderRecord[]>(KEY_ORDERS, []);
      const list = Array.isArray(current) ? current : [];
      if (order.clientId && list.some((o) => o.clientId === order.clientId))
        return list.find((o) => o.clientId === order.clientId)!;
      const next = [order, ...list];
      await writeValue(KEY_ORDERS, JSON.stringify(next));
      return order;
    });
    const settings = await getSmsSettings();
    if (settings.enabled) {
      const targets = [...(settings.recipients.central || [])];
      const to = Array.from(new Set(targets.map(normalizePhone).filter(Boolean)));
      if (to.length) {
        sendMultiPartOrderSms({
          to,
          order: saved,
          kind: "order_created",
          user: { name: "سیستم", sub: "system" },
          isAuto: true,
        }).catch(() => {});
      }
    }
    res.json({ ok: true, order: saved });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, error: "server_error" });
  }
});

app.patch("/api/orders/:id", auth, async (req, res) => {
  try {
    const action = String(req.body?.action || "");
    const status = ACTION_TO_STATUS[action];
    if (!status) return res.status(400).json({ ok: false, error: "invalid_action" });
    const result = await withKeyLock(KEY_ORDERS, async () => {
      const list = await readJSON<OrderRecord[]>(KEY_ORDERS, []);
      const orders = Array.isArray(list) ? list : [];
      const idx = orders.findIndex((o) => o.id === req.params.id);
      if (idx < 0) return { error: ["order_not_found", 404] as const };
      const order = { ...orders[idx] };
      const isBranch = String(order.sourceLocation || "").startsWith("branch");
      if (isCEO(req.user)) {
        // full access
      } else if (action === "load" || action === "ship" || action === "quick_ship") {
        if (req.user!.location !== "central")
          return { error: ["central_only", 403] as const };
      } else if (action === "receive") {
        if (!isBranch || req.user!.location !== order.sourceLocation)
          return { error: ["branch_scope", 403] as const };
      }
      if (order.status === status)
        return { ok: true, order, unchanged: true, effects: [] as string[] };
      if (action === "load" && order.status !== "در انتظار بررسی")
        return { error: ["invalid_transition", 409] as const };
      if (
        (action === "ship" || action === "quick_ship") &&
        !["در انتظار بررسی", "در حال بارگیری"].includes(order.status)
      )
        return { error: ["invalid_transition", 409] as const };
      if (action === "receive" && order.status !== "ارسال شد")
        return { error: ["invalid_transition", 409] as const };
      const ts = new Date().toLocaleString("fa-IR", {
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });
      // پشتیبانی از ارسال ناقص/تعدیل‌شده (Partial Fulfillment) یا ثبت مغایرت تحویل (Discrepancy)
      const patchItems = Array.isArray(req.body?.items) ? req.body.items : null;
      const note = req.body?.note ? String(req.body.note).trim() : "";
      if (patchItems && patchItems.length) {
        const patchMap = new Map<string, any>(
          patchItems.map((x: any) => [String(x.itemId), x])
        );
        let hasDiscrepancy = Boolean(order.hasDiscrepancy);
        order.items = (order.items || []).map((line) => {
          const p = patchMap.get(String(line.itemId));
          if (!p) return line;
          const nextLine = { ...line };
          if (status === "ارسال شد" && p.shippedQty !== undefined) {
            nextLine.shippedQty = Math.max(0, Number(p.shippedQty) || 0);
            if (nextLine.shippedQty !== Number(line.quantity)) hasDiscrepancy = true;
          }
          if (status === "دریافت شد" && p.receivedQty !== undefined) {
            nextLine.receivedQty = Math.max(0, Number(p.receivedQty) || 0);
            const expected =
              line.shippedQty !== undefined ? Number(line.shippedQty) : Number(line.quantity);
            if (nextLine.receivedQty !== expected) hasDiscrepancy = true;
          }
          if (p.discrepancyNote) {
            nextLine.discrepancyNote = String(p.discrepancyNote).trim();
            hasDiscrepancy = true;
          }
          return nextLine;
        });
        order.hasDiscrepancy = hasDiscrepancy;
      }
      if (status === "ارسال شد" && note) order.shipNote = note;
      if (status === "دریافت شد" && note) order.receiveNote = note;

      const historyEntry: { status: string; at: string; by: string; note?: string } = {
        status,
        at: ts,
        by: req.user!.name,
      };
      if (note) historyEntry.note = note;
      const history = [...(order.history || []), historyEntry];
      order.status = status;
      order.history = history;
      order.updatedAt = ts;
      order.updatedAtMs = Date.now();
      if (status === "ارسال شد") order.shippedBy = req.user!.name;
      if (status === "دریافت شد") order.receivedBy = req.user!.name;
      if (status === "در حال بارگیری") order.loadingBy = req.user!.name;

      const effects = [`status:${status}`];
      if (status === "ارسال شد" && !order.stockOut) {
        const key = `boteh-inventory-items:central`;
        const inv = await readJSON<InventoryItem[] | null>(key, null);
        if (Array.isArray(inv)) {
          const { next, touched } = applyInventoryDelta(inv, order.items, "out");
          await writeValue(key, JSON.stringify(next));
          order.stockOut = true;
          effects.push(`out:central:${touched}`);
        }
      }
      if (status === "دریافت شد" && !order.stockIn) {
        const key = `boteh-inventory-items:${order.sourceLocation}`;
        const inv = await readJSON<InventoryItem[] | null>(key, null);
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
    if ("error" in result && result.error)
      return res.status(result.error[1]).json({ ok: false, error: result.error[0] });
    if (result.effects?.includes("status:ارسال شد"))
      autoSendForOrder(result.order!, "order_shipped").catch(() => {});
    if (result.effects?.includes("status:دریافت شد"))
      autoSendForOrder(result.order!, "order_received").catch(() => {});
    res.json({
      ok: true,
      order: result.order,
      effects: result.effects || [],
      unchanged: !!result.unchanged,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ ok: false, error: "server_error" });
  }
});

/* ------------------------------- inventory ----------------------------- */
app.post("/api/inventory/:loc/quantities", auth, async (req, res) => {
  try {
    const loc = String(req.params.loc || "");
    const brandCfg = await readJSON<any>(KEY_BRAND_CONFIG, null);
    const activeLocs = { ...LOCATIONS, ...(brandCfg?.locations || {}) };
    if (!activeLocs[loc])
      return res.status(400).json({ ok: false, error: "invalid_location" });
    if (!canTouchLocation(req.user!, loc))
      return res.status(403).json({ ok: false, error: "forbidden" });
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (!items.length) return res.status(400).json({ ok: false, error: "empty_patch" });
    const key = `boteh-inventory-items:${loc}`;
    const out = await withKeyLock(key, async () => {
      const inv = await readJSON<InventoryItem[]>(key, []);
      const list = Array.isArray(inv) ? inv : [];
      const map = new Map(
        items.map((x: any) => [String(x.id), Math.max(0, Number(x.quantity) || 0)])
      );
      let touched = 0;
      const next = list.map((it) => {
        if (!map.has(String(it.id))) return it;
        const q = map.get(String(it.id))!;
        if (Number(it.quantity) === q) return it;
        touched += 1;
        return { ...it, quantity: q };
      });
      if (touched) await writeValue(key, JSON.stringify(next));
      return { value: JSON.stringify(next), touched, updatedAt: Date.now() };
    });
    res.json({
      ok: true,
      key,
      value: out.value,
      updatedAt: out.updatedAt,
      touched: out.touched,
    });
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
    multiPartSms: settings.multiPartSms !== false,
    partCharLimit: settings.partCharLimit || 140,
    canEditSettings: isCEO(req.user),
    canSend: ["ceo", "branch_manager"].includes(req.user!.role),
    canSendToAnyNumber: canSendSmsToAnyNumber(req.user),
    patternMethod: MELIPAYAMAK_PATTERN_METHOD,
    patternOnlyForAuto: !SMS_ALLOW_PLAIN_AUTO,
    patterns: {
      order_created: patternSpecFor(settings, "order_created")?.id || null,
      order_shipped: patternSpecFor(settings, "order_shipped")?.id || null,
      order_received: patternSpecFor(settings, "order_received")?.id || null,
    },
  });
});

app.get("/api/sms/recipients", auth, async (req, res) => {
  try {
    const location = String(req.query.location || req.user!.location || "");
    const recipients = await allowedRecipients(req.user!, location);
    res.json({ ok: true, recipients });
  } catch {
    res.status(500).json({ ok: false, error: "server_error" });
  }
});

app.get("/api/sms/log", auth, async (req, res) => {
  if (!canManageUsers(req.user))
    return res.status(403).json({ ok: false, error: "manager_only" });
  const log = await readJSON<any[]>(KEY_SMS_LOG, []);
  res.json({ ok: true, log: Array.isArray(log) ? log.slice(0, 100) : [] });
});

app.post("/api/sms/test-pattern", auth, async (req, res) => {
  try {
    if (!isCEO(req.user)) return res.status(403).json({ ok: false, error: "ceo_only" });
    const kind = String(req.body?.kind || "");
    if (!SMS_KIND_LABELS[kind])
      return res.status(400).json({ ok: false, error: "bad_kind" });
    const phone = normalizePhone(req.body?.to);
    if (!phone) return res.status(400).json({ ok: false, error: "bad_phone" });
    const settings = await getSmsSettings();
    const spec = patternSpecFor(settings, kind);
    if (!spec?.id) return res.status(400).json({ ok: false, error: "no_pattern_code" });

    const stripPrefix = kind === "order_shipped" || spec.id === 573291;
    const rawBranch = LOCATIONS[req.user!.location] || "شعبه ۱";
    const sample = {
      code: "TEST01",
      branch: stripPrefix ? rawBranch.replace(/^شعبه\s+/u, "") : rawBranch,
      items: "کالای نمونه ×1",
      count: "1",
      status: "ارسال شد",
      date: new Date().toLocaleString("fa-IR", {
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }),
    };
    const values = patternValuesFor(spec, sample);
    await sendSms({
      to: [phone],
      message: `تست پترن ${spec.id}: ${values.join(" ; ")}`,
      user: req.user,
      kind: `test:${kind}`,
      pattern: { bodyId: spec.id, values },
    });
    return res.json({
      ok: true,
      dryRun: SMS_DRY_RUN,
      provider: "melipayamak",
      bodyId: spec.id,
      values,
    });
  } catch (e: any) {
    return res.status(502).json({
      ok: false,
      error: e.code || null,
      hint: e.hint || e.message || "",
    });
  }
});

app.post("/api/sms/send", auth, async (req, res) => {
  try {
    if (!smsConfigured())
      return res.status(503).json({ ok: false, error: "sms_not_configured" });
    if (!rateLimitSms(req.user!.sub))
      return res.status(429).json({ ok: false, error: "sms_rate_limited" });
    let to = Array.isArray(req.body?.to) ? req.body.to : [req.body?.to];
    const orderId = req.body?.orderId ? String(req.body.orderId) : null;
    let order: OrderRecord | null = null;
    if (orderId) {
      const list = await readJSON<OrderRecord[]>(KEY_ORDERS, []);
      order = (Array.isArray(list) ? list : []).find((o) => o.id === orderId) || null;
      if (
        order &&
        !isCEO(req.user) &&
        !["central", "warehouse"].includes(req.user!.location) &&
        req.user!.location !== order.sourceLocation
      )
        return res.status(403).json({ ok: false, error: "order_out_of_scope" });
    }
    let location = req.body?.location
      ? String(req.body.location)
      : order?.sourceLocation || req.user!.location;
    if (
      !isCEO(req.user) &&
      !["central", "warehouse"].includes(req.user!.location) &&
      LOCATIONS[req.user!.location]
    )
      location = req.user!.location;
    const allowed = await allowedRecipients(req.user!, location);
    const allowedSet = new Set(allowed.map((r) => r.phone));
    const extra = (Array.isArray(to) ? to : [])
      .map(normalizePhone)
      .filter((p) => p && !allowedSet.has(p));
    if (extra.length && !canSendSmsToAnyNumber(req.user))
      return res.status(403).json({ ok: false, error: "recipient_not_allowed" });
    const settings = await getSmsSettings();
    if (!(Array.isArray(to) ? to.filter(Boolean) : []).length) {
      to = [
        ...(settings.recipients[location] || []),
        ...(settings.recipients.central || []),
      ];
    }

    const asked = String(req.body?.kind || "");
    const multiPartAllowed =
      req.body?.multiPart !== undefined
        ? Boolean(req.body.multiPart)
        : settings.multiPartSms !== false;
    const partLimit = Number(req.body?.partCharLimit || settings.partCharLimit || 140);

    // مهم: وقتی پیام برای یک سفارش است، حتی اگر از دکمهٔ «پیامک» روی کارت سفارش باز شده باشد،
    // تا زمانی که کاربر صریحاً «ارسال متن آزاد تبلیغاتی (plain)» نخواهد، از پترن خط خدماتی می‌فرستیم تا خطای کد ۱۱ نگیرد!
    const forcePlain = req.body?.forcePlain === true;
    if (SMS_PROVIDER === "melipayamak" && order && !forcePlain) {
      const st = String(order.status || "");
      const patternKind = ["order_created", "order_shipped", "order_received"].includes(
        asked
      )
        ? asked
        : st.includes("دریافت")
        ? "order_received"
        : st.includes("ارسال")
        ? "order_shipped"
        : "order_created";
      const spec = patternSpecFor(settings, patternKind);
      if (!spec) {
        // اگر برای این وضعیت خاص پترن ثبت نشده ولی پترن ارسال (573291) یا ثبت (573289) داریم:
        const fallbackKind = patternSpecFor(settings, "order_shipped")
          ? "order_shipped"
          : patternSpecFor(settings, "order_created")
          ? "order_created"
          : null;
        if (!fallbackKind) {
          const label =
            {
              order_created: "ثبت درخواست",
              order_shipped: "ارسال سفارش",
              order_received: "تأیید دریافت",
            }[patternKind] || patternKind;
          return res.status(400).json({
            ok: false,
            error: "no_pattern_code",
            hint: `برای «${label}» کد پترن در تنظیمات پیامک ثبت نشده است؛ ارسال با خط تبلیغاتی ۵۰۰۰ باعث خطای کد ۱۱ می‌شود.`,
          });
        }
      }
      const activeKind = spec ? patternKind : patternSpecFor(settings, "order_shipped") ? "order_shipped" : "order_created";
      const activeSpec = patternSpecFor(settings, activeKind)!;
      const stripPrefix = activeKind === "order_shipped" || activeSpec.id === 573291;

      const chunks = multiPartAllowed
        ? splitOrderItemsIntoChunks(order.items, partLimit)
        : [orderVars(order, stripPrefix).items];

      const entries = [];
      for (let i = 0; i < chunks.length; i++) {
        const chunkText = chunks[i];
        const varsPlain = orderVars(order, false, chunkText);
        const varsPattern = orderVars(order, stripPrefix, chunkText);
        const tpl =
          settings.templates[activeKind] ||
          (DEFAULT_SMS_SETTINGS.templates as any)[activeKind] ||
          req.body?.message;
        const msg =
          chunks.length > 1 || !req.body?.message
            ? renderTemplate(tpl, varsPlain)
            : String(req.body.message);
        const pattern = {
          bodyId: activeSpec.id,
          values: patternValuesFor(activeSpec, varsPattern),
        };
        const entry = await sendSms({
          to,
          message: msg,
          user: req.user,
          order,
          kind: `auto:${activeKind}`,
          pattern,
          partIndex: i + 1,
          totalParts: chunks.length,
        });
        entries.push(entry);
      }
      return res.json({
        ok: true,
        entry: entries[0],
        entries,
        partsSent: entries.length,
      });
    }

    // ارسال متن آزاد (غیرسفارشی یا زمانی که کاربر صریحاً خط ۵۰۰۰ را خواسته)
    const rawMsg = String(req.body?.message || "").trim();
    const textParts = multiPartAllowed ? splitPlainMessage(rawMsg, partLimit) : [rawMsg];
    if (!textParts.length) {
      return res.status(400).json({ ok: false, error: "empty_message" });
    }
    const entries = [];
    for (let i = 0; i < textParts.length; i++) {
      const entry = await sendSms({
        to,
        message: textParts[i],
        user: req.user,
        order,
        kind: "manual",
        pattern: null,
        partIndex: i + 1,
        totalParts: textParts.length,
      });
      entries.push(entry);
    }
    res.json({ ok: true, entry: entries[0], entries, partsSent: entries.length });
  } catch (e: any) {
    console.error("sms send failed:", e.message);
    res.status(e.httpStatus || 500).json({ ok: false, error: e.message, raw: e.raw ?? null });
  }
});

/* -------------------------------- storage ------------------------------ */
app.get("/api/storage/:key", auth, async (req, res) => {
  try {
    const key = req.params.key;
    if (!storageAllowedRead(key, req.user!))
      return res.status(403).json({ ok: false, error: "forbidden" });
    let doc = await readValue(key, null);
    if (!doc.exists && key === "boteh-inventory-items:branch1") {
      const legacy = await readValue("boteh-inventory-items", null);
      if (legacy.exists && legacy.value) {
        await writeValue(key, legacy.value);
        doc = { value: legacy.value, updatedAt: legacy.updatedAt, exists: true };
      }
    }
    if (!doc.exists) return res.json({ ok: true, key, value: null, updatedAt: 0 });
    res.json({ ok: true, key, value: doc.value, updatedAt: doc.updatedAt });
  } catch {
    res.status(500).json({ ok: false, error: "server_error" });
  }
});

function inventoryStaffEditAllowed(oldValueStr: string | null, newValueStr: string) {
  let oldArr: any[] = [],
    newArr: any[] = [];
  try {
    oldArr = oldValueStr ? JSON.parse(oldValueStr) : [];
  } catch {
    oldArr = [];
  }
  try {
    newArr = JSON.parse(newValueStr);
  } catch {
    return false;
  }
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
    if (typeof value !== "string")
      return res.status(400).json({ ok: false, error: "value_must_be_string" });
    if (key === "boteh-role-passwords")
      return res.status(410).json({ ok: false, error: "legacy_auth_removed" });
    if (!storageAllowedWrite(key, req.user!))
      return res.status(403).json({ ok: false, error: "forbidden" });
    if (key === KEY_SMS_SETTINGS || key === KEY_CATALOG_META) {
      try {
        const parsed = JSON.parse(value);
        if (typeof parsed !== "object" || parsed === null) throw new Error("bad");
      } catch {
        return res.status(400).json({ ok: false, error: "invalid_settings" });
      }
    }
    const out = await withKeyLock(key, async () => {
      if (
        key.startsWith("boteh-inventory-items:") &&
        !isCEO(req.user) &&
        !isBranchManager(req.user)
      ) {
        const existing = await readValue(key, null);
        const oldValueStr = existing.exists ? existing.value : "[]";
        if (!inventoryStaffEditAllowed(oldValueStr, value)) {
          return {
            forbidden: true,
            oldValue: existing.exists ? existing.value : "",
            updatedAt: 0,
          };
        }
      }
      const updatedAt = await writeValue(key, value);
      return { forbidden: false, oldValue: "", updatedAt };
    });
    if (out.forbidden) {
      return res.status(403).json({
        ok: false,
        error: "staff_can_only_edit_quantity",
        value: out.oldValue,
        updatedAt: Date.now(),
      });
    }
    res.json({ ok: true, key, value, updatedAt: out.updatedAt });
  } catch {
    res.status(500).json({ ok: false, error: "server_error" });
  }
});

app.delete("/api/storage/:key", auth, async (req, res) => {
  try {
    if (!isCEO(req.user)) return res.status(403).json({ ok: false, error: "ceo_only" });
    delete memoryStore[req.params.key];
    saveLocalStore();
    res.json({ ok: true });
  } catch {
    res.status(500).json({ ok: false, error: "server_error" });
  }
});

/* ------------------------- Vite / Static Middleware ------------------------- */
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`🚀 boteh-backend ${VERSION} running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
