import test from "node:test";
import assert from "node:assert/strict";
import {
  resolveDatabaseBackend,
  sanitizeDbError,
  validateExternalMongoMigrationUri,
} from "./dbDriver";

test("resolveDatabaseBackend detects PostgreSQL from DATABASE_URL or POSTGRES_URI", () => {
  const cfg = resolveDatabaseBackend({
    DATABASE_URL: "postgresql://boteh_user:secret@pg.chabokan.net:5432/boteh?sslmode=require",
  });
  assert.equal(cfg.kind, "postgres");
  assert.equal(cfg.envVar, "DATABASE_URL");
  assert.equal(cfg.uriDbName, "boteh");
  assert.equal(cfg.sslMode, "require");
});

test("resolveDatabaseBackend constructs PostgreSQL URI from discrete PGHOST env vars", () => {
  const cfg = resolveDatabaseBackend({
    PGHOST: "db.internal",
    PGPORT: "5432",
    PGUSER: "postgres",
    PGPASSWORD: "p@ss",
    PGDATABASE: "boteh_pg",
  });
  assert.equal(cfg.kind, "postgres");
  assert.equal(cfg.uriDbName, "boteh_pg");
  assert.ok(cfg.uri.startsWith("postgresql://postgres:p%40ss@db.internal:5432/boteh_pg"));
});

test("resolveDatabaseBackend preserves MongoDB compatibility when MONGODB_URI is set", () => {
  const cfg = resolveDatabaseBackend({
    MONGODB_URI: "mongodb://root:pass@elbrus.liara.cloud:31963/my-app?authSource=admin",
  });
  assert.equal(cfg.kind, "mongodb");
  assert.equal(cfg.envVar, "MONGODB_URI");
  assert.equal(cfg.uriDbName, "my-app");
});

test("resolveDatabaseBackend detects postgres URI even if pasted into MONGODB_URI", () => {
  const cfg = resolveDatabaseBackend({
    MONGODB_URI: "postgres://user:pass@host:5432/mydb",
  });
  assert.equal(cfg.kind, "postgres");
  assert.equal(cfg.uriDbName, "mydb");
});

test("validateExternalMongoMigrationUri accepts public Liara host and rejects private/local hosts", () => {
  const okRes = validateExternalMongoMigrationUri(
    "mongodb://root:secret@elbrus.liara.cloud:31963/my-app?authSource=admin"
  );
  assert.equal(okRes.ok, true);

  assert.equal(
    validateExternalMongoMigrationUri("mongodb://127.0.0.1:27017/boteh").ok,
    false
  );
  assert.equal(
    validateExternalMongoMigrationUri("mongodb://root:pass@localhost:27017/boteh").ok,
    false
  );
  assert.equal(
    validateExternalMongoMigrationUri("mongodb://192.168.1.5:27017/boteh").ok,
    false
  );
  assert.equal(
    validateExternalMongoMigrationUri("postgresql://user:pass@host:5432/db").ok,
    false
  );
});

test("sanitizeDbError redacts both MongoDB and PostgreSQL credentials", () => {
  const cleaned = sanitizeDbError(
    new Error("connect failed postgres://admin:topsecret@pg.host:5432/boteh")
  );
  assert.ok(!cleaned.includes("topsecret"));
  assert.ok(cleaned.includes("postgres://***:***@pg.host"));
});
