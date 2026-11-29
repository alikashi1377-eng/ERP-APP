import { summarizeInventoryValue } from "./mongoConfig";

export interface BackupDocEntry {
  key: string;
  value: string;
  updatedAt: number;
}

export interface BotehBackupPayload {
  format: "boteh-full-backup-v1";
  version: string;
  exportedAt: number;
  dbName: string;
  collection: string;
  docsCount: number;
  documents: BackupDocEntry[];
}

export interface BackupSummary {
  docsCount: number;
  hasUsers: boolean;
  usersCount: number;
  hasOrders: boolean;
  ordersCount: number;
  inventoryKeysCount: number;
  nonZeroInventoryItems: number;
  hasFinance: boolean;
  hasHr: boolean;
}

const SAFE_BACKUP_KEY_RE = /^[a-zA-Z0-9:_-]{1,128}$/;
const MAX_BACKUP_DOCS = 500;

export function buildBackupPayload(
  rawDocs: Array<{ key?: unknown; value?: unknown; updatedAt?: unknown }>,
  meta: {
    version: string;
    dbName: string;
    collection: string;
    exportedAt?: number;
  }
): BotehBackupPayload {
  const byKey = new Map<string, BackupDocEntry>();
  for (const d of Array.isArray(rawDocs) ? rawDocs : []) {
    if (!d || typeof d.key !== "string") continue;
    const key = d.key.trim();
    if (!SAFE_BACKUP_KEY_RE.test(key)) continue;
    const value =
      typeof d.value === "string" ? d.value : JSON.stringify(d.value ?? null);
    const updatedAt =
      typeof d.updatedAt === "number" && Number.isFinite(d.updatedAt) && d.updatedAt >= 0
        ? d.updatedAt
        : 0;
    byKey.set(key, { key, value, updatedAt });
  }

  const documents = Array.from(byKey.values()).sort((a, b) =>
    a.key.localeCompare(b.key)
  );

  return {
    format: "boteh-full-backup-v1",
    version: String(meta.version || ""),
    exportedAt:
      typeof meta.exportedAt === "number" && Number.isFinite(meta.exportedAt)
        ? meta.exportedAt
        : Date.now(),
    dbName: String(meta.dbName || "boteh"),
    collection: String(meta.collection || "boteh_data"),
    docsCount: documents.length,
    documents,
  };
}

export function summarizeBackupDocuments(documents: BackupDocEntry[]): BackupSummary {
  let hasUsers = false;
  let usersCount = 0;
  let hasOrders = false;
  let ordersCount = 0;
  let inventoryKeysCount = 0;
  let nonZeroInventoryItems = 0;
  let hasFinance = false;
  let hasHr = false;

  for (const doc of documents) {
    if (doc.key === "boteh-users") {
      hasUsers = true;
      try {
        const parsed = JSON.parse(doc.value || "[]");
        if (Array.isArray(parsed)) usersCount = parsed.length;
      } catch {
        // ignore
      }
    } else if (doc.key === "boteh-central-orders") {
      hasOrders = true;
      try {
        const parsed = JSON.parse(doc.value || "[]");
        if (Array.isArray(parsed)) ordersCount = parsed.length;
      } catch {
        // ignore
      }
    } else if (doc.key === "boteh-finance-data") {
      hasFinance = true;
    } else if (doc.key === "boteh-hr-data") {
      hasHr = true;
    } else if (
      doc.key === "boteh-inventory-items" ||
      doc.key.startsWith("boteh-inventory-items:")
    ) {
      inventoryKeysCount += 1;
      nonZeroInventoryItems += summarizeInventoryValue(doc.value).nonZeroItems;
    }
  }

  return {
    docsCount: documents.length,
    hasUsers,
    usersCount,
    hasOrders,
    ordersCount,
    inventoryKeysCount,
    nonZeroInventoryItems,
    hasFinance,
    hasHr,
  };
}

export function parseAndValidateBackupPayload(
  raw: unknown
):
  | { ok: true; documents: BackupDocEntry[]; summary: BackupSummary }
  | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "invalid_backup_object" };
  }
  const rec = raw as Record<string, unknown>;
  if (
    rec.format !== undefined &&
    rec.format !== "boteh-full-backup-v1"
  ) {
    return { ok: false, error: "unsupported_backup_format" };
  }
  if (!Array.isArray(rec.documents)) {
    return { ok: false, error: "missing_documents_array" };
  }
  if (rec.documents.length === 0) {
    return { ok: false, error: "empty_backup_documents" };
  }
  if (rec.documents.length > MAX_BACKUP_DOCS) {
    return { ok: false, error: "too_many_backup_documents" };
  }

  const byKey = new Map<string, BackupDocEntry>();
  for (const item of rec.documents) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { ok: false, error: "invalid_backup_document_entry" };
    }
    const entry = item as Record<string, unknown>;
    if (typeof entry.key !== "string") {
      return { ok: false, error: "invalid_backup_key" };
    }
    const key = entry.key.trim();
    if (!SAFE_BACKUP_KEY_RE.test(key)) {
      return { ok: false, error: "unsafe_backup_key" };
    }
    if (entry.value === undefined) {
      return { ok: false, error: "missing_backup_value" };
    }
    const value =
      typeof entry.value === "string"
        ? entry.value
        : JSON.stringify(entry.value);
    const updatedAt =
      typeof entry.updatedAt === "number" &&
      Number.isFinite(entry.updatedAt) &&
      entry.updatedAt >= 0
        ? entry.updatedAt
        : Date.now();
    byKey.set(key, { key, value, updatedAt });
  }

  const documents = Array.from(byKey.values()).sort((a, b) =>
    a.key.localeCompare(b.key)
  );
  if (!documents.length) {
    return { ok: false, error: "empty_backup_documents" };
  }

  return {
    ok: true,
    documents,
    summary: summarizeBackupDocuments(documents),
  };
}
