export interface ResolvedMongoConfig {
  uri: string;
  envVar: string | null;
  explicitDbName: string;
  uriDbName: string;
  defaultDbName: string;
}

export interface InventorySummary {
  totalItems: number;
  nonZeroItems: number;
  totalQuantity: number;
}

export interface CandidateDbStats {
  dbName: string;
  collection?: string;
  docsCount: number;
  nonZeroInventoryItems: number;
  totalInventoryItems: number;
  hasUsers: boolean;
  hasOrders: boolean;
  latestUpdatedAt?: number;
}

const URI_ENV_CANDIDATES = [
  "MONGODB_URI",
  "MONGO_URI",
  "DATABASE_URL",
  "MONGO_URL",
] as const;

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

export function toAsciiNumber(val: unknown): number {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  const s = String(val ?? "")
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))
    .trim();
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

export function cleanEnvValue(val: unknown): string {
  return String(val ?? "")
    .trim()
    .replace(/^["']|["']$/g, "")
    .trim();
}

export function extractDbNameFromUri(uri: string): string {
  const cleaned = cleanEnvValue(uri);
  if (!cleaned) return "";
  try {
    const match = cleaned.match(/^mongodb(?:\+srv)?:\/\/[^/]*\/([^?]*)/i);
    if (!match || !match[1]) return "";
    return decodeURIComponent(match[1]).trim();
  } catch {
    return "";
  }
}

export function resolveMongoConfig(
  env: Record<string, string | undefined>,
  defaultDbName = "boteh"
): ResolvedMongoConfig {
  let uri = "";
  let envVar: string | null = null;
  for (const key of URI_ENV_CANDIDATES) {
    const candidate = cleanEnvValue(env[key]);
    if (candidate) {
      uri = candidate;
      envVar = key;
      break;
    }
  }
  const explicitDbName = cleanEnvValue(env.DB_NAME);
  const uriDbName = extractDbNameFromUri(uri);
  return {
    uri,
    envVar,
    explicitDbName,
    uriDbName,
    defaultDbName,
  };
}

export function summarizeInventoryValue(
  rawValue: string | unknown[] | null | undefined
): InventorySummary {
  if (!rawValue) return { totalItems: 0, nonZeroItems: 0, totalQuantity: 0 };
  let arr: unknown = rawValue;
  if (typeof rawValue === "string") {
    try {
      arr = JSON.parse(rawValue);
    } catch {
      return { totalItems: 0, nonZeroItems: 0, totalQuantity: 0 };
    }
  }
  if (!Array.isArray(arr)) {
    return { totalItems: 0, nonZeroItems: 0, totalQuantity: 0 };
  }
  let nonZeroItems = 0;
  let totalQuantity = 0;
  for (const item of arr) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const rawQty =
      rec.quantity !== undefined
        ? rec.quantity
        : rec.qty !== undefined
          ? rec.qty
          : rec.count;
    const qty = Math.max(0, toAsciiNumber(rawQty));
    if (qty > 0) {
      nonZeroItems += 1;
      totalQuantity += qty;
    }
  }
  return {
    totalItems: arr.length,
    nonZeroItems,
    totalQuantity,
  };
}

export function chooseDatabaseName(params: {
  explicitDbName: string;
  uriDbName: string;
  defaultDbName?: string;
  defaultDbHasDocs: boolean;
  uriDbHasDocs: boolean;
}): string {
  const defaultDb = params.defaultDbName || "boteh";
  if (params.explicitDbName) {
    return params.explicitDbName;
  }
  if (params.defaultDbHasDocs) {
    return defaultDb;
  }
  if (params.uriDbHasDocs && params.uriDbName) {
    return params.uriDbName;
  }
  if (params.uriDbName) {
    return params.uriDbName;
  }
  return defaultDb;
}

export function rankCandidateDatabases(
  candidates: CandidateDbStats[],
  params: {
    explicitDbName: string;
    uriDbName: string;
    defaultDbName?: string;
  }
): string {
  const defaultDb = params.defaultDbName || "boteh";
  if (params.explicitDbName) {
    return params.explicitDbName;
  }
  const nonEmpty = candidates.filter((c) => c.dbName && c.docsCount > 0);
  if (!nonEmpty.length) {
    return params.uriDbName || defaultDb;
  }

  const sorted = [...nonEmpty].sort((a, b) => {
    // 1. Strongly prefer databases that actually have non-zero inventory stock!
    if (a.nonZeroInventoryItems !== b.nonZeroInventoryItems) {
      return b.nonZeroInventoryItems - a.nonZeroInventoryItems;
    }
    // 2. Prefer databases with both users & orders
    const aRich = (a.hasUsers ? 1 : 0) + (a.hasOrders ? 1 : 0);
    const bRich = (b.hasUsers ? 1 : 0) + (b.hasOrders ? 1 : 0);
    if (aRich !== bRich) return bRich - aRich;
    // 3. Prefer more documents
    if (a.docsCount !== b.docsCount) return b.docsCount - a.docsCount;
    // 4. Tie-break: defaultDb ("boteh") > uriDbName > latestUpdatedAt
    if (a.dbName === defaultDb && b.dbName !== defaultDb) return -1;
    if (b.dbName === defaultDb && a.dbName !== defaultDb) return 1;
    if (a.dbName === params.uriDbName && b.dbName !== params.uriDbName) return -1;
    if (b.dbName === params.uriDbName && a.dbName !== params.uriDbName) return 1;
    return (b.latestUpdatedAt || 0) - (a.latestUpdatedAt || 0);
  });

  return sorted[0].dbName;
}

export function sanitizeMongoError(err: unknown): string {
  const raw =
    err && typeof err === "object" && "message" in err
      ? String((err as { message?: unknown }).message ?? "")
      : String(err ?? "unknown_db_error");
  return raw.replace(/(mongodb(?:\+srv)?:\/\/)([^@\s/]+)@/gi, "$1***:***@");
}
