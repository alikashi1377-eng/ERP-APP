import { cleanEnvValue, extractDbNameFromUri, sanitizeMongoError } from "./mongoConfig";

export type DbBackendKind = "postgres" | "mongodb" | "none";

export interface ResolvedDbConfig {
  kind: DbBackendKind;
  uri: string;
  envVar: string | null;
  explicitDbName: string;
  uriDbName: string;
  defaultDbName: string;
  sslMode: "disable" | "require" | "auto";
}

const PG_URI_CANDIDATES = [
  "POSTGRES_URI",
  "POSTGRES_URL",
  "POSTGRESQL_URL",
  "PG_URL",
  "PG_URI",
  "DATABASE_URL",
] as const;

const ALL_URI_CANDIDATES = [
  "POSTGRES_URI",
  "POSTGRES_URL",
  "POSTGRESQL_URL",
  "PG_URL",
  "PG_URI",
  "DATABASE_URL",
  "MONGODB_URI",
  "MONGO_URI",
  "MONGO_URL",
] as const;

export function isPostgresUri(uri: string): boolean {
  return /^postgres(?:ql)?:\/\//i.test(cleanEnvValue(uri));
}

export function isMongoUri(uri: string): boolean {
  return /^mongodb(?:\+srv)?:\/\//i.test(cleanEnvValue(uri));
}

export function extractPostgresDbName(uri: string): string {
  const cleaned = cleanEnvValue(uri);
  if (!isPostgresUri(cleaned)) return "";
  try {
    const parsed = new URL(cleaned);
    const db = decodeURIComponent(parsed.pathname.replace(/^\/+/, "")).trim();
    return db;
  } catch {
    return "";
  }
}

export function detectPgSslMode(
  uri: string,
  env: Record<string, string | undefined>
): "disable" | "require" | "auto" {
  const dbSsl = cleanEnvValue(env.DB_SSL || env.PGSSLMODE).toLowerCase();
  if (dbSsl === "false" || dbSsl === "disable" || dbSsl === "0") return "disable";
  if (dbSsl === "true" || dbSsl === "require" || dbSsl === "1" || dbSsl === "no-verify") {
    return "require";
  }
  try {
    const u = new URL(uri);
    const mode = (u.searchParams.get("sslmode") || "").toLowerCase();
    if (mode === "disable") return "disable";
    if (mode === "require" || mode === "verify-ca" || mode === "verify-full" || mode === "no-verify") {
      return "require";
    }
  } catch {
    // ignore
  }
  return "auto";
}

function buildPgUriFromDiscreteEnv(env: Record<string, string | undefined>): string {
  const host = cleanEnvValue(env.PGHOST || env.POSTGRES_HOST);
  const db = cleanEnvValue(env.PGDATABASE || env.POSTGRES_DB);
  const user = cleanEnvValue(env.PGUSER || env.POSTGRES_USER);
  const pass = cleanEnvValue(env.PGPASSWORD || env.POSTGRES_PASSWORD);
  const port = cleanEnvValue(env.PGPORT || env.POSTGRES_PORT) || "5432";
  if (!host || !db || !user) return "";
  const auth = pass
    ? `${encodeURIComponent(user)}:${encodeURIComponent(pass)}`
    : encodeURIComponent(user);
  return `postgresql://${auth}@${host}:${port}/${encodeURIComponent(db)}`;
}

export function resolveDatabaseBackend(
  env: Record<string, string | undefined>,
  defaultDbName = "boteh"
): ResolvedDbConfig {
  const explicitKindRaw = cleanEnvValue(env.DB_TYPE || env.DB_CLIENT).toLowerCase();
  const explicitKind: DbBackendKind | "" =
    explicitKindRaw === "postgres" ||
    explicitKindRaw === "postgresql" ||
    explicitKindRaw === "pg"
      ? "postgres"
      : explicitKindRaw === "mongo" || explicitKindRaw === "mongodb"
        ? "mongodb"
        : "";

  const explicitDbName = cleanEnvValue(env.DB_NAME);

  // 1. Respect explicit postgres env var or postgres URI anywhere
  if (explicitKind === "postgres") {
    for (const key of ALL_URI_CANDIDATES) {
      const cand = cleanEnvValue(env[key]);
      if (cand && isPostgresUri(cand)) {
        return {
          kind: "postgres",
          uri: cand,
          envVar: key,
          explicitDbName,
          uriDbName: extractPostgresDbName(cand),
          defaultDbName,
          sslMode: detectPgSslMode(cand, env),
        };
      }
    }
    const discrete = buildPgUriFromDiscreteEnv(env);
    if (discrete) {
      return {
        kind: "postgres",
        uri: discrete,
        envVar: "PGHOST",
        explicitDbName,
        uriDbName: extractPostgresDbName(discrete),
        defaultDbName,
        sslMode: detectPgSslMode(discrete, env),
      };
    }
  }

  // 2. Scan priority URI candidates
  for (const key of PG_URI_CANDIDATES) {
    const cand = cleanEnvValue(env[key]);
    if (!cand) continue;
    if (isPostgresUri(cand)) {
      return {
        kind: "postgres",
        uri: cand,
        envVar: key,
        explicitDbName,
        uriDbName: extractPostgresDbName(cand),
        defaultDbName,
        sslMode: detectPgSslMode(cand, env),
      };
    }
    if (isMongoUri(cand) && explicitKind !== "postgres") {
      return {
        kind: "mongodb",
        uri: cand,
        envVar: key,
        explicitDbName,
        uriDbName: extractDbNameFromUri(cand),
        defaultDbName,
        sslMode: "auto",
      };
    }
  }

  // 3. Discrete PG env vars if no MongoDB URI is preferred
  const discretePg = buildPgUriFromDiscreteEnv(env);
  if (discretePg && explicitKind !== "mongodb") {
    return {
      kind: "postgres",
      uri: discretePg,
      envVar: "PGHOST",
      explicitDbName,
      uriDbName: extractPostgresDbName(discretePg),
      defaultDbName,
      sslMode: detectPgSslMode(discretePg, env),
    };
  }

  // 4. Fallback to MONGODB_URI / MONGO_URI / MONGO_URL (and support postgres URI accidentally pasted there)
  for (const key of ["MONGODB_URI", "MONGO_URI", "MONGO_URL"] as const) {
    const cand = cleanEnvValue(env[key]);
    if (!cand) continue;
    if (isPostgresUri(cand)) {
      return {
        kind: "postgres",
        uri: cand,
        envVar: key,
        explicitDbName,
        uriDbName: extractPostgresDbName(cand),
        defaultDbName,
        sslMode: detectPgSslMode(cand, env),
      };
    }
    if (isMongoUri(cand)) {
      return {
        kind: "mongodb",
        uri: cand,
        envVar: key,
        explicitDbName,
        uriDbName: extractDbNameFromUri(cand),
        defaultDbName,
        sslMode: "auto",
      };
    }
  }

  return {
    kind: "none",
    uri: "",
    envVar: null,
    explicitDbName,
    uriDbName: "",
    defaultDbName,
    sslMode: "auto",
  };
}

export function sanitizeDbError(err: unknown): string {
  const msg = sanitizeMongoError(err);
  return msg.replace(/(postgres(?:ql)?:\/\/)([^@\s/]+)@/gi, "$1***:***@");
}

function isPrivateOrLocalHost(host: string): boolean {
  const h = host.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!h) return true;
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local")) return true;
  if (h === "::1" || h === "::" || h.startsWith("fe80:") || h.startsWith("fc") || h.startsWith("fd")) {
    return true;
  }
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

export function validateExternalMongoMigrationUri(
  rawUri: unknown
): { ok: true; uri: string } | { ok: false; error: string } {
  const uri = cleanEnvValue(rawUri);
  if (!uri) return { ok: false, error: "empty_mongo_uri" };
  if (!isMongoUri(uri)) {
    return { ok: false, error: "invalid_mongo_uri_scheme" };
  }
  const withoutScheme = uri.replace(/^mongodb(?:\+srv)?:\/\//i, "");
  const authorityPart = (withoutScheme.split("/")[0] || "").split("?")[0] || "";
  const hostSection = authorityPart.includes("@")
    ? authorityPart.slice(authorityPart.lastIndexOf("@") + 1)
    : authorityPart;
  if (!hostSection) {
    return { ok: false, error: "missing_mongo_host" };
  }
  const hosts = hostSection.split(",").map((entry) => {
    const trimmed = entry.trim();
    if (trimmed.startsWith("[")) {
      const endBracket = trimmed.indexOf("]");
      return endBracket > 0 ? trimmed.slice(1, endBracket) : trimmed;
    }
    return trimmed.split(":")[0] || "";
  });
  if (!hosts.length || hosts.some(isPrivateOrLocalHost)) {
    return { ok: false, error: "blocked_private_or_local_host" };
  }
  return { ok: true, uri };
}
