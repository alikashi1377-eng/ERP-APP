import "dotenv/config";
import express from "express";
import cors from "cors";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { MongoClient, Collection, Db } from "mongodb";
import { Pool as PgPool } from "pg";
import {
  resolveMongoConfig,
  rankCandidateDatabases,
  summarizeInventoryValue,
  sanitizeMongoError,
  CandidateDbStats,
} from "./src/utils/mongoConfig.ts";
import {
  resolveDatabaseBackend,
  sanitizeDbError,
  validateExternalMongoMigrationUri,
} from "./src/utils/dbDriver.ts";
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
import {
  CustomFinanceAccess,
  getFinancePermissions,
  filterFinanceForRole,
  mergeFinanceWriteForRole,
  resolveFinanceState,
  sanitizeCustomFinanceAccess,
} from "./src/utils/financeLogic.ts";
import {
  buildBackupPayload,
  parseAndValidateBackupPayload,
} from "./src/utils/dbBackup.ts";

const RESOLVED_DIRNAME =
  typeof __dirname === "string"
    ? __dirname
    : path.dirname(fileURLToPath(import.meta.url));

const IS_PRODUCTION = process.env.NODE_ENV === "production";
const PORT = Number(process.env.PORT || 3000);
const DB_CFG = resolveDatabaseBackend(process.env, "boteh");
const DB_KIND = DB_CFG.kind;
const MONGO_CFG = resolveMongoConfig(process.env, "boteh");
const MONGODB_URI = DB_KIND === "mongodb" ? DB_CFG.uri : "";
const POSTGRES_URI = DB_KIND === "postgres" ? DB_CFG.uri : "";
const HAS_REMOTE_DB = DB_KIND === "postgres" || DB_KIND === "mongodb";
const COLLECTION_NAME = "boteh_data";
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || "*";
const SESSION_SECRET =
  process.env.SESSION_SECRET || (IS_PRODUCTION ? "" : "boteh-dev-session-secret-key-2026");
const BOOTSTRAP_MANAGER_CODE =
  process.env.BOOTSTRAP_MANAGER_CODE || (IS_PRODUCTION ? "" : "admin");
const BOOTSTRAP_MANAGER_PASSWORD =
  process.env.BOOTSTRAP_MANAGER_PASSWORD || (IS_PRODUCTION ? "" : "admin123");
const SESSION_TTL_MS = 1000 * 60 * 60 * 12;
const VERSION = "v13.13";

/* ----------------------------- SMS config ----------------------------- */
const SMS_PROVIDER = String(
  process.env.SMS_PROVIDER || (IS_PRODUCTION ? "none" : "melipayamak")
)
  .trim()
  .toLowerCase();
const SMS_API_KEY = process.env.SMS_API_KEY || "";
const SMS_SENDER = process.env.SMS_SENDER || (IS_PRODUCTION ? "" : "50004001201042");
const SMS_CUSTOM_URL = process.env.SMS_CUSTOM_URL || "";
const SMS_CUSTOM_METHOD = String(process.env.SMS_CUSTOM_METHOD || "POST").toUpperCase();
const SMS_CUSTOM_HEADERS = process.env.SMS_CUSTOM_HEADERS || "";
const SMS_CUSTOM_BODY = process.env.SMS_CUSTOM_BODY || "";
const MELIPAYAMAK_USERNAME = process.env.MELIPAYAMAK_USERNAME || "";
const MELIPAYAMAK_URL =
  process.env.MELIPAYAMAK_URL || "https://rest.payamak-panel.com/api/SendSMS/SendSMS";
const MELIPAYAMAK_PATTERN_URL =
  process.env.MELIPAYAMAK_PATTERN_URL ||
  "https://rest.payamak-panel.com/api/SendSMS/BaseServiceNumber";
const MELIPAYAMAK_SOAP_URL =
  process.env.MELIPAYAMAK_SOAP_URL || "https://api.payamak-panel.com/post/send.asmx";
const MELIPAYAMAK_PATTERN_METHOD = String(
  process.env.MELIPAYAMAK_PATTERN_METHOD || "rest"
)
  .trim()
  .toLowerCase();
const SMS_RETRY = Number.isFinite(Number(process.env.SMS_RETRY))
  ? Math.max(0, Math.min(5, Number(process.env.SMS_RETRY)))
  : 2;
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
const KEY_FINANCE_DATA = "boteh-finance-data";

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

/* ------------------------- Storage Layer (Real MongoDB + Dev Local Fallback) ------------------------- */
const LOCAL_STORE_PATH = path.resolve(RESOLVED_DIRNAME, ".boteh-local-db.json");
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

interface BotehKvDoc {
  key: string;
  value: string;
  updatedAt: number;
}

let mongoClient: MongoClient | null = null;
let mongoDb: Db | null = null;
let mongoCollection: Collection<BotehKvDoc> | null = null;
let pgPool: PgPool | null = null;
let pgReady = false;
let pgConnectPromise: Promise<PgPool> | null = null;
let activeDbName = DB_CFG.explicitDbName || DB_CFG.uriDbName || DB_CFG.defaultDbName;
let connectPromise: Promise<Collection<BotehKvDoc>> | null = null;
let alternateDbHint: {
  dbName: string;
  collection: string;
  docsCount: number;
  nonZeroInventoryItems: number;
} | null = null;
let useDevLocalFallback = !HAS_REMOTE_DB;
let lastMongoError = "";

const SCAN_SYSTEM_DBS = new Set(["admin", "local", "config"]);

function resetMongoState() {
  mongoCollection = null;
  mongoDb = null;
  connectPromise = null;
}

function resetPostgresState() {
  pgReady = false;
  pgConnectPromise = null;
}

function parseInventoryKeyForScan(key: string) {
  if (key === "boteh-inventory-items") {
    return { isInventory: true, location: "legacy", isLegacy: true, isBackup: false };
  }
  if (key.startsWith("boteh-inventory-items:")) {
    return {
      isInventory: true,
      location: key.slice("boteh-inventory-items:".length),
      isLegacy: false,
      isBackup: false,
    };
  }
  if (key.startsWith("boteh-backup-inventory:")) {
    const rest = key.slice("boteh-backup-inventory:".length);
    return {
      isInventory: true,
      location: rest.split(":")[0] || "branch1",
      isLegacy: false,
      isBackup: true,
    };
  }
  return { isInventory: false, location: "", isLegacy: false, isBackup: false };
}

interface ScannedDbInfo extends CandidateDbStats {
  collection: string;
  ordersCount: number;
  inventoryKeys: Array<{
    key: string;
    location: string;
    totalItems: number;
    nonZeroItems: number;
    totalQuantity: number;
    updatedAt: number;
    isLegacy: boolean;
    isBackup: boolean;
  }>;
}

async function inspectKvCollectionOnClient(
  cli: MongoClient,
  dbName: string,
  colName: string
): Promise<ScannedDbInfo> {
  const col = cli.db(dbName).collection<BotehKvDoc>(colName);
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
  const docs = await col
    .find({}, { projection: { _id: 0, key: 1, value: 1, updatedAt: 1 } })
    .limit(200)
    .toArray();
  const inventoryKeys: ScannedDbInfo["inventoryKeys"] = [];
  let nonZeroInventoryItems = 0;
  let totalInventoryItems = 0;
  let hasUsers = false;
  let hasOrders = false;
  let ordersCount = 0;
  let latestUpdatedAt = 0;

  for (const d of docs) {
    if (!d || typeof d.key !== "string") continue;
    if (d.updatedAt && d.updatedAt > latestUpdatedAt) latestUpdatedAt = d.updatedAt;
    if (d.key === KEY_USERS) hasUsers = true;
    if (d.key === KEY_ORDERS) {
      hasOrders = true;
      try {
        const parsedOrders = JSON.parse(d.value || "[]");
        if (Array.isArray(parsedOrders)) ordersCount = parsedOrders.length;
      } catch {
        // ignore
      }
    }
    const meta = parseInventoryKeyForScan(d.key);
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

async function scanAllAccessibleDatabases(cli: MongoClient): Promise<ScannedDbInfo[]> {
  const dbNames = new Set<string>([MONGO_CFG.defaultDbName]);
  if (MONGO_CFG.uriDbName) dbNames.add(MONGO_CFG.uriDbName);
  if (MONGO_CFG.explicitDbName) dbNames.add(MONGO_CFG.explicitDbName);
  try {
    const listed = await cli.db().admin().listDatabases();
    for (const d of listed.databases || []) {
      if (d?.name && !SCAN_SYSTEM_DBS.has(d.name)) dbNames.add(d.name);
    }
  } catch {
    ["my-app", "boteh", "bouteh", "test"].forEach((n) => dbNames.add(n));
  }

  const results: ScannedDbInfo[] = [];
  for (const dbName of dbNames) {
    if (SCAN_SYSTEM_DBS.has(dbName)) continue;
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
        const info = await inspectKvCollectionOnClient(cli, dbName, colName);
        if (info.docsCount > 0 || (dbName === activeDbName && colName === COLLECTION_NAME)) {
          results.push(info);
        }
      } catch {
        // ignore inaccessible collection
      }
    }
  }
  return results;
}

async function connectMongoDB(): Promise<Collection<BotehKvDoc>> {
  if (!MONGODB_URI) {
    throw new Error("mongodb_uri_missing");
  }
  if (mongoCollection) return mongoCollection;
  if (connectPromise) return connectPromise;

  connectPromise = (async () => {
    const cli = new MongoClient(MONGODB_URI, {
      serverSelectionTimeoutMS: IS_PRODUCTION ? 10000 : 2500,
      connectTimeoutMS: IS_PRODUCTION ? 10000 : 2500,
      socketTimeoutMS: 45000,
      maxPoolSize: 20,
    });
    cli.on("error", (err) => {
      lastMongoError = sanitizeMongoError(err);
      if (mongoClient === cli) resetMongoState();
    });
    try {
      await cli.connect();
      const scanned = await scanAllAccessibleDatabases(cli);
      const botehCols = scanned.filter(
        (s) => s.collection === COLLECTION_NAME && s.docsCount > 0
      );
      const chosenDb = rankCandidateDatabases(botehCols, {
        explicitDbName: MONGO_CFG.explicitDbName,
        uriDbName: MONGO_CFG.uriDbName,
        defaultDbName: MONGO_CFG.defaultDbName,
      });

      alternateDbHint = null;
      const chosenInfo = scanned.find(
        (s) => s.dbName === chosenDb && s.collection === COLLECTION_NAME
      );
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
      const col = db.collection<BotehKvDoc>(COLLECTION_NAME);
      await col.createIndex({ key: 1 }, { unique: true });

      cli.on("close", () => {
        if (mongoClient === cli) resetMongoState();
      });

      mongoClient = cli;
      mongoDb = db;
      mongoCollection = col;
      activeDbName = chosenDb;
      useDevLocalFallback = false;
      lastMongoError = "";
      const docsCount = await col.countDocuments();
      console.log(
        `✅ MongoDB connected (env: ${MONGO_CFG.envVar}, db: ${activeDbName}, collection: ${COLLECTION_NAME}, docs: ${docsCount})`
      );
      return col;
    } catch (err) {
      lastMongoError = sanitizeMongoError(err);
      resetMongoState();
      try {
        await cli.close();
      } catch {
        // ignore
      }
      throw err;
    }
  })();

  return connectPromise;
}

async function createPgPoolAndEnsureTable(sslOption: false | { rejectUnauthorized: boolean } | undefined): Promise<PgPool> {
  const pool = new PgPool({
    connectionString: POSTGRES_URI,
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: IS_PRODUCTION ? 10000 : 3000,
    ...(sslOption !== undefined ? { ssl: sslOption } : {}),
  });
  pool.on("error", (err) => {
    lastMongoError = sanitizeDbError(err);
    resetPostgresState();
  });
  try {
    await pool.query("SELECT 1");
    await pool.query(`
      CREATE TABLE IF NOT EXISTS boteh_data (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at BIGINT NOT NULL DEFAULT 0
      )
    `);
    return pool;
  } catch (err) {
    try {
      await pool.end();
    } catch {
      // ignore
    }
    throw err;
  }
}

async function connectPostgres(): Promise<PgPool> {
  if (!POSTGRES_URI) {
    throw new Error("postgres_uri_missing");
  }
  if (pgPool && pgReady) return pgPool;
  if (pgConnectPromise) return pgConnectPromise;

  pgConnectPromise = (async () => {
    const initialSsl =
      DB_CFG.sslMode === "require"
        ? { rejectUnauthorized: false }
        : DB_CFG.sslMode === "disable"
          ? false
          : undefined;
    try {
      let pool: PgPool;
      try {
        pool = await createPgPoolAndEnsureTable(initialSsl);
      } catch (firstErr) {
        if (DB_CFG.sslMode === "auto") {
          const msg = String((firstErr as any)?.message || "").toLowerCase();
          if (
            msg.includes("ssl") ||
            msg.includes("encryption") ||
            msg.includes("pg_hba.conf") ||
            msg.includes("no pg_hba")
          ) {
            pool = await createPgPoolAndEnsureTable({ rejectUnauthorized: false });
          } else {
            throw firstErr;
          }
        } else {
          throw firstErr;
        }
      }

      pgPool = pool;
      pgReady = true;
      activeDbName = DB_CFG.uriDbName || DB_CFG.explicitDbName || DB_CFG.defaultDbName;
      useDevLocalFallback = false;
      lastMongoError = "";
      const cntRes = await pool.query<{ cnt: string }>("SELECT COUNT(*)::text AS cnt FROM boteh_data");
      const docsCount = Number(cntRes.rows[0]?.cnt || 0);
      console.log(
        `✅ PostgreSQL connected (env: ${DB_CFG.envVar}, db: ${activeDbName}, table: ${COLLECTION_NAME}, docs: ${docsCount})`
      );
      return pool;
    } catch (err) {
      lastMongoError = sanitizeDbError(err);
      resetPostgresState();
      throw err;
    }
  })();

  return pgConnectPromise;
}

function summarizeDocsArray(
  dbName: string,
  colName: string,
  docs: Array<{ key: string; value: string; updatedAt: number }>
): ScannedDbInfo {
  const inventoryKeys: ScannedDbInfo["inventoryKeys"] = [];
  let nonZeroInventoryItems = 0;
  let totalInventoryItems = 0;
  let hasUsers = false;
  let hasOrders = false;
  let ordersCount = 0;
  let latestUpdatedAt = 0;

  for (const d of docs) {
    if (!d || typeof d.key !== "string") continue;
    if (d.updatedAt && d.updatedAt > latestUpdatedAt) latestUpdatedAt = d.updatedAt;
    if (d.key === KEY_USERS) hasUsers = true;
    if (d.key === KEY_ORDERS) {
      hasOrders = true;
      try {
        const parsedOrders = JSON.parse(d.value || "[]");
        if (Array.isArray(parsedOrders)) ordersCount = parsedOrders.length;
      } catch {
        // ignore
      }
    }
    const meta = parseInventoryKeyForScan(d.key);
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
    docsCount: docs.length,
    inventoryKeys,
    nonZeroInventoryItems,
    totalInventoryItems,
    hasUsers,
    hasOrders,
    ordersCount,
    latestUpdatedAt,
  };
}

if (!HAS_REMOTE_DB || !IS_PRODUCTION) {
  loadLocalStore();
}

function ensureInitialDemoData() {
  if (HAS_REMOTE_DB && IS_PRODUCTION) return;
  if (!memoryStore[KEY_USERS]) {
    const ceoPass = hashPassword("123456");
    const mgrPass = hashPassword("123456");
    const staffPass = hashPassword("123456");
    const centralPass = hashPassword("123456");
    const accPass = hashPassword("123456");
    const cashierPass = hashPassword("123456");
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
        id: "user-accountant-1",
        code: "101",
        name: "مهدی کریمی (مسئول مالی)",
        role: "accountant",
        location: "central",
        active: true,
        phone: "09131112233",
        passwordHash: accPass.hash,
        passwordSalt: accPass.salt,
        createdAt: Date.now() - 86400000 * 4,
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
        id: "user-cashier-b1",
        code: "202",
        name: "نگین شریفی (صندوقدار شعبه ۱)",
        role: "cashier",
        location: "branch1",
        active: true,
        phone: "09134445566",
        passwordHash: cashierPass.hash,
        passwordSalt: cashierPass.salt,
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
  } else {
    try {
      const existingUsers = JSON.parse(memoryStore[KEY_USERS].value || "[]");
      if (Array.isArray(existingUsers)) {
        let added = false;
        if (!existingUsers.some((u: any) => u.code === "101")) {
          const accPass = hashPassword("123456");
          existingUsers.push({
            id: "user-accountant-1",
            code: "101",
            name: "مهدی کریمی (مسئول مالی)",
            role: "accountant",
            location: "central",
            active: true,
            phone: "09131112233",
            passwordHash: accPass.hash,
            passwordSalt: accPass.salt,
            createdAt: Date.now() - 86400000 * 4,
          });
          added = true;
        }
        if (!existingUsers.some((u: any) => u.code === "202")) {
          const cashierPass = hashPassword("123456");
          existingUsers.push({
            id: "user-cashier-b1",
            code: "202",
            name: "نگین شریفی (صندوقدار شعبه ۱)",
            role: "cashier",
            location: "branch1",
            active: true,
            phone: "09134445566",
            passwordHash: cashierPass.hash,
            passwordSalt: cashierPass.salt,
            createdAt: Date.now() - 86400000 * 3,
          });
          added = true;
        }
        if (added) {
          memoryStore[KEY_USERS] = {
            value: JSON.stringify(existingUsers),
            updatedAt: Date.now(),
          };
        }
      }
    } catch {
      // ignore malformed dev file
    }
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
  if (POSTGRES_URI && !useDevLocalFallback) {
    try {
      const pool = await connectPostgres();
      const res = await pool.query<{ value: string; updated_at: string | number }>(
        "SELECT value, updated_at FROM boteh_data WHERE key = $1 LIMIT 1",
        [key]
      );
      if (!res.rows.length) return { value: fallbackValue, updatedAt: 0, exists: false };
      return {
        value: res.rows[0].value,
        updatedAt: Number(res.rows[0].updated_at || 0),
        exists: true,
      };
    } catch (err) {
      if (IS_PRODUCTION) throw err;
      useDevLocalFallback = true;
      lastMongoError = sanitizeDbError(err);
    }
  }
  if (MONGODB_URI && !useDevLocalFallback) {
    try {
      const col = await connectMongoDB();
      const doc = await col.findOne({ key });
      if (!doc) return { value: fallbackValue, updatedAt: 0, exists: false };
      return { value: doc.value, updatedAt: doc.updatedAt || 0, exists: true };
    } catch (err) {
      if (IS_PRODUCTION) throw err;
      useDevLocalFallback = true;
      lastMongoError = sanitizeDbError(err);
    }
  }
  const doc = memoryStore[key];
  if (!doc) return { value: fallbackValue, updatedAt: 0, exists: false };
  return { value: doc.value, updatedAt: doc.updatedAt || 0, exists: true };
}
async function writeValue(key: string, value: string) {
  const updatedAt = Date.now();
  if (POSTGRES_URI && !useDevLocalFallback) {
    try {
      const pool = await connectPostgres();
      await pool.query(
        `INSERT INTO boteh_data (key, value, updated_at)
         VALUES ($1, $2, $3)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
        [key, value, updatedAt]
      );
      return updatedAt;
    } catch (err) {
      if (IS_PRODUCTION) throw err;
      useDevLocalFallback = true;
      lastMongoError = sanitizeDbError(err);
    }
  }
  if (MONGODB_URI && !useDevLocalFallback) {
    try {
      const col = await connectMongoDB();
      await col.updateOne({ key }, { $set: { key, value, updatedAt } }, { upsert: true });
      return updatedAt;
    } catch (err) {
      if (IS_PRODUCTION) throw err;
      useDevLocalFallback = true;
      lastMongoError = sanitizeDbError(err);
    }
  }
  memoryStore[key] = { value, updatedAt };
  saveLocalStore();
  return updatedAt;
}
async function deleteValue(key: string) {
  if (POSTGRES_URI && !useDevLocalFallback) {
    try {
      const pool = await connectPostgres();
      await pool.query("DELETE FROM boteh_data WHERE key = $1", [key]);
      return;
    } catch (err) {
      if (IS_PRODUCTION) throw err;
      useDevLocalFallback = true;
      lastMongoError = sanitizeDbError(err);
    }
  }
  if (MONGODB_URI && !useDevLocalFallback) {
    try {
      const col = await connectMongoDB();
      await col.deleteOne({ key });
      return;
    } catch (err) {
      if (IS_PRODUCTION) throw err;
      useDevLocalFallback = true;
      lastMongoError = sanitizeDbError(err);
    }
  }
  delete memoryStore[key];
  saveLocalStore();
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
  financeAccess?: CustomFinanceAccess | null;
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
function isAccountant(u?: TokenPayload | null) {
  return u?.role === "accountant";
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
    financeAccess: u.financeAccess?.enabled ? u.financeAccess : null,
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

async function getLiveFinanceAccess(
  u: TokenPayload
): Promise<CustomFinanceAccess | null> {
  if (isCEO(u)) return null;
  const users = await getUsers();
  const rec = users.find((x) => x.id === u.sub);
  return rec?.financeAccess?.enabled ? rec.financeAccess : null;
}

function storageAllowedRead(
  key: string,
  u: TokenPayload,
  customFinanceAccess?: CustomFinanceAccess | null
) {
  if (isCEO(u)) return true;
  if (key === KEY_FINANCE_DATA)
    return getFinancePermissions(u.role, customFinanceAccess).canAccessFinance;
  if (
    key === KEY_SMS_SETTINGS ||
    key === KEY_CATALOG_META ||
    key === KEY_BRAND_CONFIG ||
    key === KEY_HR_DATA
  )
    return true;
  if (key === KEY_WASTE_LOG || key === KEY_AUDIT_LOG) return true;
  if (key === KEY_SMS_LOG) return isBranchManager(u);
  if (key === KEY_ORDERS)
    return (
      ["branch_manager", "staff", "accountant", "cashier"].includes(u.role) ||
      u.location === "central" ||
      u.location === "warehouse"
    );
  if (key.startsWith("boteh-inventory-items:"))
    return (
      isAccountant(u) ||
      getFinancePermissions(u.role, customFinanceAccess).canViewAllBranches ||
      key.split(":")[1] === u.location
    );
  if (key.startsWith("boteh-order-suggestions:")) return key.split(":")[1] === u.location;
  return false;
}
function storageAllowedWrite(
  key: string,
  u: TokenPayload,
  customFinanceAccess?: CustomFinanceAccess | null
) {
  if (isCEO(u)) return true;
  if (key === KEY_FINANCE_DATA)
    return getFinancePermissions(u.role, customFinanceAccess).canAccessFinance;
  if (key === KEY_CATALOG_META) return isBranchManager(u);
  if (key === KEY_WASTE_LOG || key === KEY_AUDIT_LOG || key === KEY_HR_DATA)
    return true;
  if (key === KEY_BRAND_CONFIG || key === KEY_SMS_SETTINGS || key === KEY_SMS_LOG) return false;
  if (key === KEY_ORDERS) return u.role === "branch_manager" || u.location === "central";
  if (key.startsWith("boteh-inventory-items:"))
    return (
      isAccountant(u) ||
      getFinancePermissions(u.role, customFinanceAccess).canViewAllBranches ||
      key.split(":")[1] === u.location
    );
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
  if (SMS_PROVIDER === "custom")
    return Boolean(SMS_CUSTOM_URL) || (!IS_PRODUCTION && SMS_DRY_RUN);
  if (SMS_PROVIDER === "melipayamak")
    return (
      Boolean(SMS_API_KEY && MELIPAYAMAK_USERNAME && SMS_SENDER) ||
      (!IS_PRODUCTION && SMS_DRY_RUN)
    );
  return Boolean(SMS_API_KEY) || (!IS_PRODUCTION && SMS_DRY_RUN);
}

const MELIPAYAMAK_ERRORS: Record<string, string> = {
  0: "نام کاربری یا کلید API اشتباه است.",
  2: "اعتبار پنل کافی نیست؛ پنل ملی‌پیامک را شارژ کنید.",
  3: "محدودیت ارسال روزانه.",
  4: "محدودیت حجم ارسال.",
  5: "شمارهٔ فرستنده (خط) معتبر نیست.",
  6: "سامانه در حال به‌روزرسانی است؛ بعداً تلاش کنید.",
  7: "متن پیامک حاوی کلمهٔ فیلترشده است.",
  9: "ارسال از خطوط عمومی از طریق وب‌سرویس ممکن نیست؛ باید خط خدماتی/اختصاصی داشته باشید.",
  10: "کاربر فعال نیست.",
  11: "ارسال نشد (کد ۱۱). معمولاً موقتی است؛ اگر تکرار شد متن را کمی تغییر دهید.",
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

async function providerSend(to: string[], message: string) {
  if (!smsConfigured()) {
    const err: any = new Error("sms_not_configured");
    err.httpStatus = 503;
    throw err;
  }
  if (SMS_DRY_RUN) return { dryRun: true, provider: SMS_PROVIDER, raw: null, sentTo: to, failed: [] as any[] };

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
    const j: any = await r.json().catch(() => null);
    if (!r.ok || j?.return?.status !== 200) {
      const err: any = new Error(`kavenegar_failed:${j?.return?.status || r.status}:${j?.return?.message || ""}`);
      err.httpStatus = 502;
      err.raw = j;
      throw err;
    }
    return { provider: "kavenegar", raw: j, sentTo: to, failed: [] as any[] };
  }

  if (SMS_PROVIDER === "smsir") {
    const body = { lineNumber: Number(SMS_SENDER) || 0, messageText: message, mobiles: to, sendDateTime: null };
    const r = await fetch("https://api.sms.ir/v1/send/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/plain", "x-api-key": SMS_API_KEY },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
    const j: any = await r.json().catch(() => null);
    const st = j?.status;
    const okStatus = st === undefined || st === null || st === 1 || st === 200 || j?.data !== undefined;
    if (!r.ok || !okStatus) {
      const err: any = new Error(`smsir_failed:${st ?? r.status}:${j?.message || ""}`);
      err.httpStatus = 502;
      err.raw = j;
      throw err;
    }
    return { provider: "smsir", raw: j, sentTo: to, failed: [] as any[] };
  }

  if (SMS_PROVIDER === "melipayamak") {
    const TRANSIENT = new Set([3, 4, 6, 11]);
    const sendOne = async (phone: string) => {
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
      let value: any = text;
      try {
        const j: any = JSON.parse(text);
        value = j?.Value ?? j?.value ?? j?.ReturnValue ?? j?.result ?? j;
      } catch {
        // XML or plain numeric response
      }
      const numText = String(value ?? "").replace(/[^\d-]/g, "");
      const num = numText === "" ? NaN : Number(numText);
      const hint = MELIPAYAMAK_ERRORS[String(num)] || "";
      const ok = r.ok && Number.isFinite(num) && num > 0 && !hint;
      return { ok, phone, code: Number.isFinite(num) ? num : null, hint, httpStatus: r.status, raw: text.slice(0, 200), network: false };
    };

    const sentTo: string[] = [];
    const failed: any[] = [];
    for (const phone of to) {
      let res: any = null;
      for (let attempt = 0; attempt <= SMS_RETRY; attempt++) {
        if (attempt > 0) await new Promise((r) => setTimeout(r, 1200 * attempt));
        try {
          res = await sendOne(phone);
        } catch (e: any) {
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
      const err: any = new Error(first.hint ? `melipayamak: ${first.hint}` : `melipayamak_failed:${first.code ?? "unknown"}`);
      err.httpStatus = 502;
      err.raw = first.raw;
      err.failed = failed;
      throw err;
    }
    return { provider: "melipayamak", raw: "", sentTo, failed };
  }

  if (SMS_PROVIDER === "custom") {
    let headers: Record<string, string> = { "Content-Type": "application/json" };
    if (SMS_CUSTOM_HEADERS.trim()) {
      try { headers = { ...headers, ...JSON.parse(SMS_CUSTOM_HEADERS) }; } catch { /* ignore */ }
    }
    const bodyTemplate = SMS_CUSTOM_BODY.trim() || '{"to":"{to}","message":"{message}","sender":"{sender}"}';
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
      const err: any = new Error(`custom_failed:${r.status}`);
      err.httpStatus = 502;
      err.raw = text;
      throw err;
    }
    return { provider: "custom", raw: text.slice(0, 500), sentTo: to, failed: [] as any[] };
  }

  const err: any = new Error(`unknown_provider:${SMS_PROVIDER}`);
  err.httpStatus = 500;
  throw err;
}

function xmlEsc(v: unknown) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function soapPatternXml(bodyId: number, to: string, values: string[]) {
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

async function soapPatternSendOne(to: string, bodyId: number, values: string[]) {
  const xml = soapPatternXml(bodyId, to, values);
  const call = (url: string) =>
    fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "text/xml; charset=utf-8",
        SOAPAction: '"http://tempuri.org/SendByBaseNumber"',
      },
      body: xml,
      signal: AbortSignal.timeout(20000),
    });
  let r: Response;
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
  return { ok, phone: to, code: Number.isFinite(num) ? num : null, hint, raw: raw.slice(0, 300), transport: "soap", network: false };
}

async function providerSendPattern(to: string[], bodyId: number, values: string[]) {
  if (!smsConfigured()) {
    const err: any = new Error("sms_not_configured");
    err.httpStatus = 503;
    throw err;
  }
  if (SMS_DRY_RUN) return { dryRun: true, provider: SMS_PROVIDER, raw: null, sentTo: to, failed: [] as any[] };
  const TRANSIENT = new Set([3, 4, 6, 11, 19]);
  const sendOne = async (phone: string) => {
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
    let value: any = raw;
    try {
      const j: any = JSON.parse(raw);
      value = j?.Value ?? j?.value ?? j?.ReturnValue ?? j?.result ?? j;
    } catch {
      // plain text / XML
    }
    const digits = String(value ?? "").replace(/[^\d-]/g, "");
    const num = digits === "" || digits === "-" ? NaN : Number(digits);
    const hint = MELIPAYAMAK_ERRORS[String(num)] || "";
    const ok = r.ok && Number.isFinite(num) && num > 0 && !hint;
    return { ok, phone, code: Number.isFinite(num) ? num : null, hint, raw, network: false };
  };
  const sentTo: string[] = [];
  const failed: any[] = [];
  for (const phone of to) {
    let res: any = null;
    for (let attempt = 0; attempt <= SMS_RETRY; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 1500 * attempt));
      try {
        res = await sendOne(phone);
      } catch {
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
    const err: any = new Error(msg);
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

  let result: any = null;
  let errorText = "";
  let failedList: any[] = [];
  const autoKind = String(kind || "").startsWith("auto:");
  const blockPlain =
    SMS_PROVIDER === "melipayamak" && !usePattern && autoKind && !SMS_ALLOW_PLAIN_AUTO;
  if (blockPlain) {
    errorText =
      "no_pattern_code: کد پترن برای این پیام خودکار تنظیم نشده است؛ ارسال با خط تبلیغاتی مسدود شد";
  } else {
    try {
      result = usePattern
        ? await providerSendPattern(
            filteredTargets,
            bodyId,
            Array.isArray(pattern?.values) ? pattern!.values : []
          )
        : await providerSend(filteredTargets, text);
    } catch (e: any) {
      errorText = e.message || "sms_send_failed";
      if (Array.isArray(e.failed)) failedList = e.failed;
    }
  }

  if (!errorText && Array.isArray(result?.failed) && result.failed.length) {
    failedList = result.failed;
    const sentCount = filteredTargets.length - failedList.length;
    const detail = failedList
      .map((f: any) => `${f.phone}${f.code ? ` (کد ${f.code})` : ""}: ${f.hint || "ارسال نشد"}`)
      .join(" | ");
    errorText = `${sentCount} از ${filteredTargets.length} شماره ارسال شد — ${detail}`;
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
    dryRun: Boolean(result?.dryRun ?? SMS_DRY_RUN),
    ok: !errorText,
    error: errorText,
    sentTo: Array.isArray(result?.sentTo)
      ? result.sentTo
      : errorText
      ? []
      : filteredTargets,
    failed: failedList,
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
app.get("/health", async (req, res) => {
  const strict = req.query.strict === "1" || req.query.strict === "true";
  const basePayload = {
    version: VERSION,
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
  };
  if (POSTGRES_URI) {
    try {
      const t0 = Date.now();
      const pool = await Promise.race([
        connectPostgres(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("db_ping_timeout_4000ms")), 4000)
        ),
      ]);
      const rowsRes = await pool.query<{ key: string; value: string; updated_at: string | number }>(
        "SELECT key, value, updated_at FROM boteh_data ORDER BY key ASC"
      );
      const dbPingMs = Date.now() - t0;
      const docs = rowsRes.rows.map((r) => ({
        key: String(r.key),
        value: String(r.value),
        updatedAt: Number(r.updated_at || 0),
      }));
      const keySet = new Set(docs.map((d) => d.key));
      const info = summarizeDocsArray(activeDbName, COLLECTION_NAME, docs);
      const inventoryLocationsCount = docs.filter((d) =>
        d.key.startsWith("boteh-inventory-items:")
      ).length;
      return res.json({
        ok: true,
        ...basePayload,
        db: "connected",
        storageMode: "postgresql",
        dbPingMs,
        dbName: activeDbName,
        uriDbName: DB_CFG.uriDbName || null,
        dbEnvVar: DB_CFG.envVar,
        collection: COLLECTION_NAME,
        table: COLLECTION_NAME,
        documentsCount: docs.length,
        hasUsers: keySet.has(KEY_USERS),
        hasOrders: keySet.has(KEY_ORDERS),
        hasHrData: keySet.has(KEY_HR_DATA),
        hasFinanceData: keySet.has(KEY_FINANCE_DATA),
        inventoryLocationsCount,
        ordersCount: info.ordersCount,
        inventorySummary: info.inventoryKeys,
      });
    } catch (e) {
      if (!IS_PRODUCTION) {
        useDevLocalFallback = true;
        const localKeys = Object.keys(memoryStore);
        return res.json({
          ok: true,
          ...basePayload,
          db: "local-fallback-dev",
          storageMode: "local-fallback-dev",
          dbConfigured: true,
          dbEnvVar: DB_CFG.envVar,
          dbName: activeDbName,
          documentsCount: localKeys.length,
          dbNote: sanitizeDbError(e),
        });
      }
      return res.status(strict ? 503 : 200).json({
        ok: false,
        ...basePayload,
        db: "error",
        storageMode: "postgresql",
        dbConfigured: true,
        dbEnvVar: DB_CFG.envVar,
        dbName: activeDbName,
        error: sanitizeDbError(e),
      });
    }
  }
  if (MONGODB_URI) {
    try {
      const t0 = Date.now();
      const col = await Promise.race([
        connectMongoDB(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("db_ping_timeout_4000ms")), 4000)
        ),
      ]);
      if (mongoDb) await mongoDb.command({ ping: 1 });
      const dbPingMs = Date.now() - t0;
      const keys = await col
        .find({}, { projection: { _id: 0, key: 1 } })
        .toArray();
      const keySet = new Set(keys.map((d) => d.key));
      const inventoryLocationsCount = keys.filter((d) =>
        String(d.key).startsWith("boteh-inventory-items:")
      ).length;
      let extraDiag: Record<string, any> = {};
      if (mongoClient) {
        const activeInfo = await inspectKvCollectionOnClient(
          mongoClient,
          activeDbName,
          COLLECTION_NAME
        );
        const scanned = await scanAllAccessibleDatabases(mongoClient);
        extraDiag = {
          ordersCount: activeInfo.ordersCount,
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
        };
      }
      return res.json({
        ok: true,
        ...basePayload,
        db: "connected",
        storageMode: "mongodb",
        dbPingMs,
        dbName: activeDbName,
        uriDbName: MONGO_CFG.uriDbName || null,
        dbEnvVar: MONGO_CFG.envVar,
        collection: COLLECTION_NAME,
        documentsCount: keys.length,
        hasUsers: keySet.has(KEY_USERS),
        hasOrders: keySet.has(KEY_ORDERS),
        hasHrData: keySet.has(KEY_HR_DATA),
        hasFinanceData: keySet.has(KEY_FINANCE_DATA),
        inventoryLocationsCount,
        ...extraDiag,
      });
    } catch (e) {
      if (!IS_PRODUCTION) {
        useDevLocalFallback = true;
        const localKeys = Object.keys(memoryStore);
        return res.json({
          ok: true,
          ...basePayload,
          db: "local-fallback-dev",
          storageMode: "local-fallback-dev",
          dbConfigured: true,
          dbEnvVar: MONGO_CFG.envVar,
          dbName: activeDbName,
          documentsCount: localKeys.length,
          mongoNote: sanitizeMongoError(e),
        });
      }
      return res.status(strict ? 503 : 200).json({
        ok: false,
        ...basePayload,
        db: "error",
        storageMode: "mongodb",
        dbConfigured: true,
        dbEnvVar: MONGO_CFG.envVar,
        dbName: activeDbName,
        error: sanitizeMongoError(e),
      });
    }
  }
  const localKeys = Object.keys(memoryStore);
  res.json({
    ok: true,
    ...basePayload,
    db: "local-fallback",
    storageMode: "local-fallback",
    dbConfigured: false,
    documentsCount: localKeys.length,
  });
});

/* -------- CEO-only DB Diagnostics & Inventory Recovery Endpoints -------- */
const SYSTEM_DBS = new Set(["admin", "local", "config"]);
const SAFE_IDENT_RE = /^[a-zA-Z0-9_.-]{1,64}$/;
const SAFE_INV_KEY_RE =
  /^(?:boteh-inventory-items(?::[a-zA-Z0-9_-]{1,32})?|boteh-backup-inventory:[a-zA-Z0-9_:-]{1,64})$/;
const SAFE_LOC_RE = /^[a-zA-Z0-9_-]{1,32}$/;

function parseInvKeyMeta(key: string) {
  return parseInventoryKeyForScan(key);
}

app.get("/api/admin/db-diagnostics", auth, async (req, res) => {
  if (!isCEO(req.user)) return res.status(403).json({ ok: false, error: "ceo_only" });
  try {
    if (POSTGRES_URI && !useDevLocalFallback) {
      const pool = await connectPostgres();
      const rowsRes = await pool.query<{ key: string; value: string; updated_at: string | number }>(
        "SELECT key, value, updated_at FROM boteh_data ORDER BY key ASC"
      );
      const docs = rowsRes.rows.map((r) => ({
        key: String(r.key),
        value: String(r.value),
        updatedAt: Number(r.updated_at || 0),
      }));
      const activeInfo = summarizeDocsArray(activeDbName, COLLECTION_NAME, docs);
      return res.json({
        ok: true,
        version: VERSION,
        dbName: activeDbName,
        uriDbName: DB_CFG.uriDbName || null,
        collection: COLLECTION_NAME,
        storageMode: "postgresql",
        documentsCount: activeInfo.docsCount,
        ordersCount: activeInfo.ordersCount,
        inventoryKeys: activeInfo.inventoryKeys,
        databases: [
          {
            dbName: activeDbName,
            collection: COLLECTION_NAME,
            docsCount: activeInfo.docsCount,
            inventoryKeys: activeInfo.inventoryKeys,
            nonZeroInventoryItems: activeInfo.nonZeroInventoryItems,
            hasUsers: activeInfo.hasUsers,
            hasOrders: activeInfo.hasOrders,
            isActive: true,
          },
        ],
      });
    }
    if (MONGODB_URI && !useDevLocalFallback) {
      await connectMongoDB();
      if (mongoClient) {
        const activeInfo = await inspectKvCollectionOnClient(
          mongoClient,
          activeDbName,
          COLLECTION_NAME
        );
        const scanned = await scanAllAccessibleDatabases(mongoClient);
        return res.json({
          ok: true,
          version: VERSION,
          dbName: activeDbName,
          uriDbName: MONGO_CFG.uriDbName || null,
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
      }
    }

    // Local fallback diagnostics (dev preview)
    const keys = Object.keys(memoryStore);
    const invKeys: any[] = [];
    let nonZeroTotal = 0;
    let ordersCount = 0;
    for (const k of keys) {
      const entry = memoryStore[k];
      if (k === KEY_ORDERS) {
        try {
          const p = JSON.parse(entry.value || "[]");
          if (Array.isArray(p)) ordersCount = p.length;
        } catch {
          // ignore
        }
      }
      const meta = parseInvKeyMeta(k);
      if (meta.isInventory) {
        const s = summarizeInventoryValue(entry.value);
        invKeys.push({
          key: k,
          location: meta.location,
          totalItems: s.totalItems,
          nonZeroItems: s.nonZeroItems,
          totalQuantity: s.totalQuantity,
          updatedAt: entry.updatedAt || 0,
          isLegacy: meta.isLegacy,
          isBackup: meta.isBackup,
        });
        if (!meta.isBackup) nonZeroTotal += s.nonZeroItems;
      }
    }
    res.json({
      ok: true,
      version: VERSION,
      dbName: "local-dev",
      uriDbName: MONGO_CFG.uriDbName || null,
      collection: COLLECTION_NAME,
      storageMode: "local-fallback",
      documentsCount: keys.length,
      ordersCount,
      inventoryKeys: invKeys,
      databases: [
        {
          dbName: "local-dev",
          collection: COLLECTION_NAME,
          docsCount: keys.length,
          inventoryKeys: invKeys,
          nonZeroInventoryItems: nonZeroTotal,
          hasUsers: Boolean(memoryStore[KEY_USERS]),
          hasOrders: Boolean(memoryStore[KEY_ORDERS]),
          isActive: true,
        },
      ],
    });
  } catch (e) {
    res.status(503).json({ ok: false, error: sanitizeMongoError(e) });
  }
});

app.post("/api/admin/db-recover", auth, async (req, res) => {
  if (!isCEO(req.user)) return res.status(403).json({ ok: false, error: "ceo_only" });
  try {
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

    let rawValue: string | null = null;
    if (MONGODB_URI && !useDevLocalFallback) {
      await connectMongoDB();
      if (mongoClient) {
        const srcDoc = await mongoClient
          .db(sourceDb)
          .collection<BotehKvDoc>(sourceCollection)
          .findOne({ key: sourceKey });
        rawValue = srcDoc?.value ?? null;
      }
    } else {
      rawValue = memoryStore[sourceKey]?.value ?? null;
    }

    if (!rawValue) return res.status(404).json({ ok: false, error: "source_not_found" });
    const summary = summarizeInventoryValue(rawValue);
    if (summary.totalItems === 0) {
      return res.status(400).json({ ok: false, error: "source_inventory_empty" });
    }

    const targetKey = `boteh-inventory-items:${targetLocation}`;
    await withKeyLock(targetKey, async () => {
      const existing = await readValue(targetKey, null);
      if (existing.exists && existing.value) {
        const prevSum = summarizeInventoryValue(existing.value);
        if (prevSum.nonZeroItems > 0) {
          await writeValue(`boteh-backup-inventory:${targetLocation}`, existing.value);
        }
      }
      await writeValue(targetKey, rawValue!);
    });

    res.json({
      ok: true,
      targetKey,
      restoredItems: summary.totalItems,
      nonZeroItems: summary.nonZeroItems,
      totalQuantity: summary.totalQuantity,
    });
  } catch (e) {
    console.error("db-recover error:", sanitizeMongoError(e));
    res.status(503).json({ ok: false, error: "db_recover_failed" });
  }
});

app.get("/api/admin/db-export", auth, async (req, res) => {
  if (!isCEO(req.user)) return res.status(403).json({ ok: false, error: "ceo_only" });
  try {
    let rawDocs: Array<{ key: string; value: string; updatedAt: number }> = [];
    let dbName = "local-dev";
    if (POSTGRES_URI && !useDevLocalFallback) {
      const pool = await connectPostgres();
      dbName = activeDbName;
      const rowsRes = await pool.query<{ key: string; value: string; updated_at: string | number }>(
        "SELECT key, value, updated_at FROM boteh_data ORDER BY key ASC"
      );
      rawDocs = rowsRes.rows.map((r) => ({
        key: String(r.key || ""),
        value: String(r.value || ""),
        updatedAt: Number(r.updated_at || 0),
      }));
    } else if (MONGODB_URI && !useDevLocalFallback) {
      const col = await connectMongoDB();
      dbName = activeDbName;
      const docs = await col
        .find({}, { projection: { _id: 0, key: 1, value: 1, updatedAt: 1 } })
        .toArray();
      rawDocs = docs.map((d) => ({
        key: String(d.key || ""),
        value: typeof d.value === "string" ? d.value : JSON.stringify(d.value ?? null),
        updatedAt: Number(d.updatedAt || 0),
      }));
    } else {
      rawDocs = Object.entries(memoryStore).map(([k, v]) => ({
        key: k,
        value: typeof v?.value === "string" ? v.value : JSON.stringify(v?.value ?? null),
        updatedAt: Number(v?.updatedAt || 0),
      }));
    }
    const payload = buildBackupPayload(rawDocs, {
      version: VERSION,
      dbName,
      collection: COLLECTION_NAME,
    });
    res.json({ ok: true, backup: payload });
  } catch (e) {
    console.error("db-export error:", sanitizeDbError(e));
    res.status(503).json({ ok: false, error: "db_export_failed" });
  }
});

async function writeDocumentsToActiveStore(
  docs: Array<{ key: string; value: string; updatedAt: number }>
): Promise<string> {
  if (POSTGRES_URI && !useDevLocalFallback) {
    const pool = await connectPostgres();
    for (const doc of docs) {
      await withKeyLock(doc.key, async () => {
        await pool.query(
          `INSERT INTO boteh_data (key, value, updated_at)
           VALUES ($1, $2, $3)
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
          [doc.key, doc.value, doc.updatedAt || Date.now()]
        );
      });
    }
    return activeDbName;
  }
  if (MONGODB_URI && !useDevLocalFallback) {
    const col = await connectMongoDB();
    for (const doc of docs) {
      await withKeyLock(doc.key, async () => {
        await col.updateOne(
          { key: doc.key },
          {
            $set: {
              key: doc.key,
              value: doc.value,
              updatedAt: doc.updatedAt || Date.now(),
            },
          },
          { upsert: true }
        );
      });
    }
    return activeDbName;
  }
  for (const doc of docs) {
    await withKeyLock(doc.key, async () => {
      memoryStore[doc.key] = {
        value: doc.value,
        updatedAt: doc.updatedAt || Date.now(),
      };
    });
  }
  saveLocalStore();
  return "local-dev";
}

app.post(
  "/api/admin/db-import",
  express.json({ limit: "25mb" }),
  auth,
  async (req, res) => {
    if (!isCEO(req.user)) return res.status(403).json({ ok: false, error: "ceo_only" });
    try {
      const candidate =
        req.body && typeof req.body === "object" && "backup" in req.body
          ? (req.body as any).backup
          : req.body;
      const validated = parseAndValidateBackupPayload(candidate);
      if (validated.ok === false) {
        return res.status(400).json({ ok: false, error: validated.error });
      }
      const targetDb = await writeDocumentsToActiveStore(validated.documents);
      res.json({
        ok: true,
        dbName: targetDb,
        importedCount: validated.documents.length,
        summary: validated.summary,
      });
    } catch (e) {
      console.error("db-import error:", sanitizeDbError(e));
      res.status(503).json({ ok: false, error: "db_import_failed" });
    }
  }
);

app.post("/api/admin/mongo-preview", auth, async (req, res) => {
  if (!isCEO(req.user)) return res.status(403).json({ ok: false, error: "ceo_only" });
  const check = validateExternalMongoMigrationUri(req.body?.mongoUri);
  if (check.ok === false) {
    return res.status(400).json({ ok: false, error: check.error });
  }
  const srcClient = new MongoClient(check.uri, {
    serverSelectionTimeoutMS: 6000,
    connectTimeoutMS: 6000,
    socketTimeoutMS: 15000,
    maxPoolSize: 2,
  });
  try {
    await srcClient.connect();
    const scanned = await scanAllAccessibleDatabases(srcClient);
    const nonEmpty = scanned.filter((s) => s.docsCount > 0);
    const recommendedDb = rankCandidateDatabases(
      nonEmpty.filter((s) => s.collection === COLLECTION_NAME),
      {
        explicitDbName: "",
        uriDbName: resolveMongoConfig({ MONGODB_URI: check.uri }, "boteh").uriDbName,
        defaultDbName: "boteh",
      }
    );
    res.json({
      ok: true,
      recommendedDb,
      databases: nonEmpty.map((s) => ({
        dbName: s.dbName,
        collection: s.collection,
        docsCount: s.docsCount,
        ordersCount: s.ordersCount,
        nonZeroInventoryItems: s.nonZeroInventoryItems,
        hasUsers: s.hasUsers,
        hasOrders: s.hasOrders,
        isRecommended: s.dbName === recommendedDb && s.collection === COLLECTION_NAME,
      })),
    });
  } catch (e) {
    res.status(502).json({ ok: false, error: sanitizeMongoError(e) });
  } finally {
    try {
      await srcClient.close();
    } catch {
      // ignore
    }
  }
});

app.post("/api/admin/mongo-import", auth, async (req, res) => {
  if (!isCEO(req.user)) return res.status(403).json({ ok: false, error: "ceo_only" });
  const check = validateExternalMongoMigrationUri(req.body?.mongoUri);
  if (check.ok === false) {
    return res.status(400).json({ ok: false, error: check.error });
  }
  const sourceDb = String(req.body?.sourceDb || "").trim();
  const sourceCollection = String(req.body?.sourceCollection || COLLECTION_NAME).trim();
  if (
    !SAFE_IDENT_RE.test(sourceDb) ||
    SYSTEM_DBS.has(sourceDb) ||
    !SAFE_IDENT_RE.test(sourceCollection)
  ) {
    return res.status(400).json({ ok: false, error: "invalid_source_db" });
  }
  const srcClient = new MongoClient(check.uri, {
    serverSelectionTimeoutMS: 6000,
    connectTimeoutMS: 6000,
    socketTimeoutMS: 20000,
    maxPoolSize: 2,
  });
  try {
    await srcClient.connect();
    const rawDocs = await srcClient
      .db(sourceDb)
      .collection<BotehKvDoc>(sourceCollection)
      .find({}, { projection: { _id: 0, key: 1, value: 1, updatedAt: 1 } })
      .toArray();
    const payload = buildBackupPayload(
      rawDocs.map((d) => ({
        key: String(d.key || ""),
        value: typeof d.value === "string" ? d.value : JSON.stringify(d.value ?? null),
        updatedAt: Number(d.updatedAt || 0),
      })),
      { version: VERSION, dbName: sourceDb, collection: sourceCollection }
    );
    const validated = parseAndValidateBackupPayload(payload);
    if (validated.ok === false) {
      return res.status(400).json({ ok: false, error: validated.error });
    }
    const targetDb = await writeDocumentsToActiveStore(validated.documents);
    res.json({
      ok: true,
      sourceDb,
      targetDb,
      importedCount: validated.documents.length,
      summary: validated.summary,
    });
  } catch (e) {
    console.error("mongo-import error:", sanitizeDbError(e));
    res.status(502).json({ ok: false, error: sanitizeDbError(e) });
  } finally {
    try {
      await srcClient.close();
    } catch {
      // ignore
    }
  }
});

/* ------------------------- Liara Export Endpoints ------------------------- */
app.get("/api/liara/zip/:target", (req, res) => {
  const target = req.params.target;
  const zips: Record<string, { path: string; filename: string }> = {
    backend: {
      path: path.resolve(RESOLVED_DIRNAME, "public/deploy-zips/boteh-backend.zip"),
      filename: "boteh-backend.zip",
    },
    frontend: {
      path: path.resolve(RESOLVED_DIRNAME, "public/deploy-zips/boteh-frontend.zip"),
      filename: "boteh-frontend.zip",
    },
    "boteh-backend.zip": {
      path: path.resolve(RESOLVED_DIRNAME, "public/deploy-zips/boteh-backend.zip"),
      filename: "boteh-backend.zip",
    },
    "boteh-frontend.zip": {
      path: path.resolve(RESOLVED_DIRNAME, "public/deploy-zips/boteh-frontend.zip"),
      filename: "boteh-frontend.zip",
    },
    "boteh-backend-v13.6.zip": {
      path: path.resolve(RESOLVED_DIRNAME, "public/deploy-zips/boteh-backend.zip"),
      filename: "boteh-backend.zip",
    },
    "boteh-backend-nolock.zip": {
      path: path.resolve(RESOLVED_DIRNAME, "public/deploy-zips/boteh-backend-nolock.zip"),
      filename: "boteh-backend-nolock.zip",
    },
    "boteh-frontend-v12.13.zip": {
      path: path.resolve(RESOLVED_DIRNAME, "public/deploy-zips/boteh-frontend.zip"),
      filename: "boteh-frontend.zip",
    },
  };
  const info = zips[target];
  if (!info || !fs.existsSync(info.path)) {
    return res.status(404).json({ ok: false, error: "zip_not_found" });
  }
  const buf = fs.readFileSync(info.path);
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", `attachment; filename="${info.filename}"`);
  res.setHeader("Content-Length", String(buf.length));
  res.send(buf);
});

app.get("/api/liara/export/:target", (_req, res) => {
  const target = _req.params.target;
  const files: Record<string, { path: string; filename: string }> = {
    "server.js": {
      path: path.resolve(RESOLVED_DIRNAME, "liara-export/backend/server.js"),
      filename: "server.js",
    },
    "package.json": {
      path: path.resolve(RESOLVED_DIRNAME, "liara-export/backend/package.json"),
      filename: "package.json",
    },
    "package-lock.json": {
      path: path.resolve(RESOLVED_DIRNAME, "liara-export/backend/package-lock.json"),
      filename: "package-lock.json",
    },
    ".env.example": {
      path: path.resolve(RESOLVED_DIRNAME, "liara-export/backend/.env.example"),
      filename: ".env.example",
    },
    "index.html": {
      path: path.resolve(RESOLVED_DIRNAME, "liara-export/frontend/dist/index.html"),
      filename: "index.html",
    },
    "sw.js": {
      path: path.resolve(RESOLVED_DIRNAME, "liara-export/frontend/dist/sw.js"),
      filename: "sw.js",
    },
    "index.source.html": {
      path: path.resolve(RESOLVED_DIRNAME, "liara-export/frontend/src/index.source.html"),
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
    if (
      user.role !== role ||
      (user.role !== "ceo" && user.location !== "all" && user.location !== location)
    )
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
    if (
      !code ||
      !name ||
      !ROLES[role] ||
      (!LOCATIONS[location] && !(role === "accountant" && location === "all")) ||
      tempPassword.length < 6
    )
      return res.status(400).json({ ok: false, error: "invalid_user_data" });
    if (role === "ceo")
      return res.status(403).json({ ok: false, error: "cannot_create_ceo" });
    if (
      isBranchManager(req.user) &&
      (location !== req.user!.location || !["staff", "cashier"].includes(role))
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
      if (req.body?.financeAccess !== undefined && u.role !== "ceo") {
        u.financeAccess = sanitizeCustomFinanceAccess(req.body.financeAccess);
      }
    } else if (isBranchManager(req.user)) {
      if (req.body?.financeAccess !== undefined) {
        return res.status(403).json({ ok: false, error: "ceo_only_finance_access" });
      }
      if (
        req.body?.role &&
        ["staff", "cashier"].includes(req.body.role) &&
        ["staff", "cashier"].includes(u.role)
      ) {
        u.role = req.body.role;
      }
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
      (target.location !== req.user!.location ||
        !["staff", "cashier"].includes(target.role))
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
    const liveFinanceAccess =
      key === KEY_FINANCE_DATA || key.startsWith("boteh-inventory-items:")
        ? await getLiveFinanceAccess(req.user!)
        : null;
    if (!storageAllowedRead(key, req.user!, liveFinanceAccess))
      return res.status(403).json({ ok: false, error: "forbidden" });
    let doc = await readValue(key, null);
    if (!doc.exists && key === "boteh-inventory-items:branch1") {
      const legacy = await readValue("boteh-inventory-items", null);
      if (legacy.exists && legacy.value) {
        await writeValue(key, legacy.value);
        doc = { value: legacy.value, updatedAt: legacy.updatedAt, exists: true };
      }
    }
    if (!doc.exists) return res.status(404).json({ ok: false, error: "not_found" });
    if (key === KEY_FINANCE_DATA) {
      try {
        const parsed = resolveFinanceState(JSON.parse(doc.value || "{}"));
        const scoped = filterFinanceForRole(
          parsed,
          req.user!.role,
          req.user!.location,
          liveFinanceAccess
        );
        return res.json({
          ok: true,
          key,
          value: JSON.stringify(scoped),
          updatedAt: doc.updatedAt,
        });
      } catch {
        return res.json({ ok: true, key, value: doc.value, updatedAt: doc.updatedAt });
      }
    }
    res.json({ ok: true, key, value: doc.value, updatedAt: doc.updatedAt });
  } catch (e) {
    console.error("storage GET error:", sanitizeMongoError(e));
    res.status(503).json({ ok: false, error: "db_unavailable" });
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
    const liveFinanceAccess =
      key === KEY_FINANCE_DATA || key.startsWith("boteh-inventory-items:")
        ? await getLiveFinanceAccess(req.user!)
        : null;
    if (!storageAllowedWrite(key, req.user!, liveFinanceAccess))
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
      if (key === KEY_FINANCE_DATA) {
        let incomingParsed: any;
        try {
          incomingParsed = resolveFinanceState(JSON.parse(value));
        } catch {
          return {
            forbidden: true,
            errorCode: "invalid_finance_payload",
            oldValue: "",
            responseValue: "",
            updatedAt: 0,
          };
        }
        const existing = await readValue(key, null);
        const prevParsed = existing.exists && existing.value
          ? resolveFinanceState(JSON.parse(existing.value))
          : resolveFinanceState(null);
        const mergeRes = mergeFinanceWriteForRole(
          prevParsed,
          incomingParsed,
          req.user!.role,
          req.user!.location,
          liveFinanceAccess
        );
        if (!mergeRes.allowed || !mergeRes.merged) {
          return {
            forbidden: true,
            errorCode: mergeRes.error || "finance_forbidden",
            oldValue: JSON.stringify(
              filterFinanceForRole(
                prevParsed,
                req.user!.role,
                req.user!.location,
                liveFinanceAccess
              )
            ),
            responseValue: "",
            updatedAt: 0,
          };
        }
        const serialized = JSON.stringify(mergeRes.merged);
        const updatedAt = await writeValue(key, serialized);
        return {
          forbidden: false,
          errorCode: "",
          oldValue: "",
          responseValue: JSON.stringify(
            filterFinanceForRole(
              mergeRes.merged,
              req.user!.role,
              req.user!.location,
              liveFinanceAccess
            )
          ),
          updatedAt,
        };
      }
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
            errorCode: "staff_can_only_edit_quantity",
            oldValue: existing.exists ? existing.value : "",
            responseValue: "",
            updatedAt: 0,
          };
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
          }
        }
      }
      const updatedAt = await writeValue(key, value);
      return {
        forbidden: false,
        errorCode: "",
        oldValue: "",
        responseValue: value,
        updatedAt,
      };
    });
    if (out.forbidden) {
      return res.status(403).json({
        ok: false,
        error: out.errorCode || "forbidden",
        value: out.oldValue,
        updatedAt: Date.now(),
      });
    }
    res.json({
      ok: true,
      key,
      value: out.responseValue || value,
      updatedAt: out.updatedAt,
    });
  } catch (e) {
    console.error("storage PUT error:", sanitizeMongoError(e));
    res.status(503).json({ ok: false, error: "db_unavailable" });
  }
});

app.delete("/api/storage/:key", auth, async (req, res) => {
  try {
    if (!isCEO(req.user)) return res.status(403).json({ ok: false, error: "ceo_only" });
    await deleteValue(req.params.key);
    res.json({ ok: true });
  } catch (e) {
    console.error("storage DELETE error:", sanitizeMongoError(e));
    res.status(503).json({ ok: false, error: "db_unavailable" });
  }
});

/* ------------------------- Vite / Static Middleware ------------------------- */
process.on("unhandledRejection", (reason) => {
  console.error("⚠️ Unhandled rejection:", sanitizeMongoError(reason));
});

async function initDbWithRetry(attempt = 1) {
  if (!HAS_REMOTE_DB) return;
  try {
    if (POSTGRES_URI) {
      await connectPostgres();
    } else if (MONGODB_URI) {
      await connectMongoDB();
    }
  } catch (e) {
    const safeMsg = sanitizeDbError(e);
    if (!IS_PRODUCTION) {
      useDevLocalFallback = true;
      console.warn(
        `⚠️  Database unreachable in dev preview (${safeMsg}) — using local JSON fallback (.boteh-local-db.json)`
      );
      return;
    }
    console.error(`❌ DB init failed (attempt ${attempt}):`, safeMsg);
    if (attempt < 5) {
      setTimeout(() => initDbWithRetry(attempt + 1), 4000 * attempt);
    }
  }
}

async function startServer() {
  if (!HAS_REMOTE_DB) {
    console.warn("⚠️  DATABASE_URL / MONGODB_URI not set — running with local JSON fallback (.boteh-local-db.json)");
  }

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: "spa",
    });
    app.use((req, res, next) => {
      if (req.path !== "/@vite/client") return next();
      delete req.headers["if-none-match"];
      const chunks: Buffer[] = [];
      const origWrite = res.write.bind(res);
      const origEnd = res.end.bind(res);
      res.write = ((chunk: any, ...args: any[]) => {
        if (chunk) {
          const enc = (typeof args[0] === "string" ? args[0] : "utf8") as BufferEncoding;
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), enc));
        }
        return true;
      }) as any;
      res.end = ((chunk?: any, ...args: any[]) => {
        if (chunk) {
          const enc = (typeof args[0] === "string" ? args[0] : "utf8") as BufferEncoding;
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), enc));
        }
        let body = Buffer.concat(chunks).toString("utf8");
        body = body.replace(
          /let wsTransport = createWebSocketModuleRunnerTransport\([\s\S]*?\}\);\s*return \{[\s\S]*?send\(data\) \{[\s\S]*?\}\s*\};/,
          "return { connect() {}, disconnect() {}, send() {} };"
        );
        res.removeHeader("Content-Length");
        res.removeHeader("ETag");
        res.write = origWrite;
        res.end = origEnd;
        return origEnd(body, "utf8");
      }) as any;
      next();
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    const indexHtmlPath = path.join(distPath, "index.html");
    if (fs.existsSync(indexHtmlPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req, res) => {
        res.sendFile(indexHtmlPath);
      });
    } else {
      app.get("/", (_req, res) => {
        res.json({ ok: true, service: "boteh-backend", version: VERSION });
      });
    }
  }

  const srv = app.listen(PORT, "0.0.0.0", () => {
    console.log(
      `🚀 boteh-backend ${VERSION} running on http://0.0.0.0:${PORT} (driver=${DB_KIND}, dbEnv=${DB_CFG.envVar || "MISSING"}, targetDb=${activeDbName})`
    );
    initDbWithRetry(1);
  });

  const shutdown = async () => {
    try {
      if (mongoClient) await mongoClient.close();
      if (pgPool) await pgPool.end();
    } catch {
      // ignore
    }
    srv.close(() => process.exit(0));
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

startServer();
