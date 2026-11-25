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

    const isAscii = /^[\x00-\x7F]*$/.test(entry.name);
    const gpFlag = isAscii ? 0x0000 : 0x0800;

    // Local file header (30 bytes + name)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(gpFlag, 6); // flag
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
    centralHeader.writeUInt16LE(gpFlag, 8); // flag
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
 * 1) Patch backend/server.js -> v13.10 (Smart Non-Zero DB Picker + DB Diagnostics & Recovery)
 * ========================================================================= */
if (fs.existsSync(backendSrc)) {
  let serverCode = fs.readFileSync(backendSrc, "utf8");

  serverCode = serverCode.replace('const VERSION = "v13.4";', 'const VERSION = "v13.10";');

  // Support MONGODB_URI / MONGO_URI / DATABASE_URL / MONGO_URL + smart DB_NAME detection
  serverCode = serverCode.replace(
    `const MONGODB_URI = process.env.MONGODB_URI;
const DB_NAME = process.env.DB_NAME || "boteh";`,
    `function cleanEnvVal(v) {
  return String(v ?? "").trim().replace(/^["']|["']$/g, "").trim();
}
function extractDbNameFromUri(uri) {
  const s = cleanEnvVal(uri);
  if (!s) return "";
  try {
    const m = s.match(/^mongodb(?:\\+srv)?:\\/\\/[^/]*\\/([^?]*)/i);
    return m && m[1] ? decodeURIComponent(m[1]).trim() : "";
  } catch {
    return "";
  }
}
function sanitizeDbError(err) {
  const raw = err && err.message ? String(err.message) : String(err || "unknown_db_error");
  return raw.replace(/(mongodb(?:\\+srv)?:\\/\\/)([^@\\s/]+)@/gi, "$1***:***@");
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
let activeDbName = EXPLICIT_DB_NAME || URI_DB_NAME || DEFAULT_DB_NAME;`
  );

  // Replace connectDB with race-free singleton, smart non-zero inventory DB detection, ping & auto-reconnect
  serverCode = serverCode.replace(
    `let client, collection;
async function connectDB() {
  if (collection) return collection;
  client = new MongoClient(MONGODB_URI);
  await client.connect();
  const db = client.db(DB_NAME);
  collection = db.collection(COLLECTION_NAME);
  await collection.createIndex({ key: 1 }, { unique: true });
  return collection;
}`,
    `let client = null;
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
      console.log(\`✅ MongoDB connected (env: \${MONGO_ENV_VAR}, db: \${activeDbName}, collection: \${COLLECTION_NAME}, docs: \${docsCount})\`);
      return col;
    } catch (e) {
      resetDbState();
      try { await cli.close(); } catch {}
      throw e;
    }
  })();

  return connectPromise;
}`
  );

  serverCode = serverCode.replace(
    'const KEY_SMS_LOG = "boteh-sms-log";',
    `const KEY_SMS_LOG = "boteh-sms-log";
const KEY_CATALOG_META = "boteh-catalog-meta";
const KEY_WASTE_LOG = "boteh-waste-log";
const KEY_AUDIT_LOG = "boteh-audit-log";
const KEY_BRAND_CONFIG = "boteh-brand-config";
const KEY_HR_DATA = "boteh-hr-data";
const KEY_FINANCE_DATA = "boteh-finance-data";`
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

  // Add accountant & cashier roles to ROLES
  serverCode = serverCode.replace(
    'const ROLES = { ceo: "مدیرعامل", branch_manager: "سرپرست شعبه", staff: "کارمند" };',
    'const ROLES = { ceo: "مدیرعامل", accountant: "مسئول مالی / حسابدار", branch_manager: "سرپرست شعبه", cashier: "صندوقدار", staff: "کارمند" };'
  );

  // Add KEY_CATALOG_META, KEY_WASTE_LOG, KEY_AUDIT_LOG, KEY_BRAND_CONFIG, KEY_HR_DATA, KEY_FINANCE_DATA read/write permissions (blocking staff from finance)
  serverCode = serverCode.replace(
    `  if (key === KEY_SMS_SETTINGS) return true;              // فقط خواندن تنظیمات پیامک`,
    `  if (key === KEY_FINANCE_DATA) return ["ceo", "accountant", "branch_manager", "cashier"].includes(u.role);
  if (key === KEY_SMS_SETTINGS || key === KEY_CATALOG_META || key === KEY_BRAND_CONFIG || key === KEY_HR_DATA) return true; // خواندن تنظیمات پیامک، دسته‌ها، برند و منابع انسانی
  if (key === KEY_WASTE_LOG || key === KEY_AUDIT_LOG) return true; // مشاهده گزارش ضایعات و حسابرسی`
  );
  serverCode = serverCode.replace(
    `  if (key === KEY_SMS_SETTINGS || key === KEY_SMS_LOG) return false;   // فقط مدیرعامل`,
    `  if (key === KEY_FINANCE_DATA) return ["ceo", "accountant", "branch_manager", "cashier"].includes(u.role);
  if (key === KEY_CATALOG_META) return isBranchManager(u);
  if (key === KEY_WASTE_LOG || key === KEY_AUDIT_LOG || key === KEY_HR_DATA) return true; // ثبت ضایعات، لاگ انبارگردانی و داده‌های منابع انسانی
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
    `    const loc = String(req.params.loc || "");
    if (!LOCATIONS[loc]) return res.status(400).json({ ok: false, error: "invalid_location" });`,
    `    const loc = String(req.params.loc || "");
    let allowedLocs = { ...LOCATIONS };
    try {
      const bc = await readJSON(KEY_BRAND_CONFIG, null);
      if (bc && bc.locations && typeof bc.locations === "object") {
        allowedLocs = { ...allowedLocs, ...bc.locations };
      }
    } catch {}
    if (!allowedLocs[loc]) return res.status(400).json({ ok: false, error: "invalid_location" });`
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

  // Upgrade /health to run real MongoDB ping + aggregate non-PII inventory & multi-DB diagnostics
  serverCode = serverCode.replace(
    `app.get("/health", async (req, res) => {
  try {
    await connectDB();
    res.json({
      ok: true,
      version: VERSION,
      db: "connected",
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
    res.status(500).json({ ok: false, error: e.message });
  }
});`,
    `app.get("/health", async (req, res) => {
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

    const targetKey = \`boteh-inventory-items:\${targetLocation}\`;
    await withKeyLock(targetKey, async () => {
      const existing = await readValue(targetKey, null);
      if (existing.exists && existing.value) {
        const prevSummary = summarizeInventoryValue(existing.value);
        if (prevSummary.nonZeroItems > 0) {
          await writeValue(\`boteh-backup-inventory:\${targetLocation}\`, existing.value);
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
});`
  );

  // Auto-backup non-zero inventory before overwriting with an all-zero list in PUT /api/storage/:key
  serverCode = serverCode.replace(
    `      const updatedAt = await writeValue(key, value);
      return { updatedAt };`,
    `      if (key.startsWith("boteh-inventory-items:")) {
        const prevDoc = await readValue(key, null);
        if (prevDoc.exists && prevDoc.value) {
          const prevSum = summarizeInventoryValue(prevDoc.value);
          const nextSum = summarizeInventoryValue(value);
          if (prevSum.nonZeroItems > 0 && nextSum.nonZeroItems === 0) {
            const locPart = key.slice("boteh-inventory-items:".length);
            await writeValue(\`boteh-backup-inventory:\${locPart}\`, prevDoc.value);
            console.warn(\`⚠️ Saved backup boteh-backup-inventory:\${locPart} (\${prevSum.nonZeroItems} non-zero items) before zero overwrite.\`);
          }
        }
      }
      const updatedAt = await writeValue(key, value);
      return { updatedAt };`
  );

  // Return 503 db_unavailable on storage DB failures so frontend never mistakes DB errors for empty data
  serverCode = serverCode.replace(
    `    if (!doc.exists) return res.status(404).json({ ok: false, error: "not_found" });
    res.json({ ok: true, key, value: doc.value, updatedAt: doc.updatedAt });
  } catch {
    res.status(500).json({ ok: false, error: "server_error" });
  }`,
    `    if (!doc.exists) return res.status(404).json({ ok: false, error: "not_found" });
    res.json({ ok: true, key, value: doc.value, updatedAt: doc.updatedAt });
  } catch (e) {
    console.error("storage GET error:", sanitizeDbError(e));
    res.status(503).json({ ok: false, error: "db_unavailable" });
  }`
  );
  serverCode = serverCode.replace(
    `    res.json({ ok: true, key, value, updatedAt: out.updatedAt });
  } catch {
    res.status(500).json({ ok: false, error: "server_error" });
  }`,
    `    res.json({ ok: true, key, value, updatedAt: out.updatedAt });
  } catch (e) {
    console.error("storage PUT error:", sanitizeDbError(e));
    res.status(503).json({ ok: false, error: "db_unavailable" });
  }`
  );

  // Add startup auto-retry, 0.0.0.0 binding & graceful shutdown for Liara container restarts
  serverCode = serverCode.replace(
    `connectDB()
  .catch((e) => console.error("DB init failed:", e.message))
  .finally(() => app.listen(PORT, () => console.log(\`🚀 boteh-backend \${VERSION} on \${PORT}\`)));`,
    `process.on("unhandledRejection", (reason) => {
  console.error("⚠️ Unhandled rejection:", sanitizeDbError(reason));
});
async function initDbWithRetry(attempt = 1) {
  try {
    await connectDB();
  } catch (e) {
    console.error(\`❌ DB init failed (attempt \${attempt}):\`, sanitizeDbError(e));
    if (MONGODB_URI && attempt < 5) {
      setTimeout(() => initDbWithRetry(attempt + 1), 4000 * attempt);
    }
  }
}
const srv = app.listen(PORT, "0.0.0.0", () => {
  console.log(\`🚀 boteh-backend \${VERSION} on 0.0.0.0:\${PORT} (dbEnv=\${MONGO_ENV_VAR || "MISSING"}, targetDb=\${activeDbName})\`);
  initDbWithRetry(1);
});
const shutdown = async () => {
  try {
    if (client) await client.close();
  } catch {}
  srv.close(() => process.exit(0));
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);`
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

// Generate Offline-First PWA sw.js (boteh-shell-v12.20)
const swCode = `const CACHE_NAME = "boteh-shell-v12.20";
const API_CACHE_NAME = "boteh-api-v12.20";
const FONT_CACHE_NAME = "boteh-fonts-v1";
const ASSETS = ["/", "/index.html", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS).catch(() => {}))
  );
});

self.addEventListener("activate", (event) => {
  const keep = new Set([CACHE_NAME, API_CACHE_NAME, FONT_CACHE_NAME]);
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => !keep.has(k)).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // CacheFirst for Google Fonts so Persian typography works seamlessly offline
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    event.respondWith(
      caches.open(FONT_CACHE_NAME).then((cache) =>
        cache.match(req).then((hit) => {
          if (hit) return hit;
          return fetch(req).then((res) => {
            if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
            return res;
          }).catch(() => hit);
        })
      )
    );
    return;
  }

  // NetworkFirst with offline cache fallback for read-only API calls (cold-storage / weak Wi-Fi)
  if (url.pathname.startsWith("/api/storage/") || url.pathname === "/api/orders") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(API_CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.open(API_CACHE_NAME).then((c) => c.match(req)))
    );
    return;
  }

  if (url.pathname.startsWith("/api/")) return;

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
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(() => hit))
  );
});
`;
fs.writeFileSync(path.join(outFrontendDistDir, "sw.js"), swCode, "utf8");

// Generate manifest.webmanifest
const manifestJson = JSON.stringify(
  {
    name: "بوته | مدیریت یکپارچه شعب",
    short_name: "بوته",
    description: "سامانه مدیریت انبار و سفارش مرکزی، منابع انسانی و حقوق، مالی و بستن صندوق شعب بوته",
    lang: "fa",
    dir: "rtl",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#EAF6F3",
    theme_color: "#002D1E",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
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
 * 3) Build Ready-to-Deploy Liara .zip Archives (Root-level entry files, ZERO dotfiles!)
 * ========================================================================= */
const backendCoreEntries = [
  { name: "package.json", data: fs.readFileSync(path.join(outBackendDir, "package.json")) },
  { name: "server.js", data: fs.readFileSync(path.join(outBackendDir, "server.js")) },
];
const backendZipEntries = [...backendCoreEntries];
const pkgLockPath = path.join(outBackendDir, "package-lock.json");
if (fs.existsSync(pkgLockPath)) {
  backendZipEntries.push({ name: "package-lock.json", data: fs.readFileSync(pkgLockPath) });
}

const backendZipBuf = buildZipBuffer(backendZipEntries);
fs.writeFileSync(path.join(outZipDir, "boteh-backend.zip"), backendZipBuf);
fs.writeFileSync(path.join(outZipDir, "boteh-backend-v13.6.zip"), backendZipBuf);

const backendNoLockBuf = buildZipBuffer(backendCoreEntries);
fs.writeFileSync(path.join(outZipDir, "boteh-backend-nolock.zip"), backendNoLockBuf);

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
    `   - public/deploy-zips/boteh-backend-nolock.zip (${(backendNoLockBuf.length / 1024).toFixed(1)} KB, entries: ${backendCoreEntries.map((e) => e.name).join(", ")})\n` +
    `   - public/deploy-zips/boteh-frontend.zip (${(frontendZipBuf.length / 1024).toFixed(1)} KB)`
);
