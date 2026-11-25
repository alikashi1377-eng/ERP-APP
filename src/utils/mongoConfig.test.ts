import test from "node:test";
import assert from "node:assert/strict";
import {
  extractDbNameFromUri,
  resolveMongoConfig,
  chooseDatabaseName,
  rankCandidateDatabases,
  summarizeInventoryValue,
  sanitizeMongoError,
} from "./mongoConfig.ts";

test("extractDbNameFromUri parses Liara internal replicaSet URI", () => {
  const uri =
    "mongodb://root:secretpass@boteh-db:27017/my-app?authSource=admin&replicaSet=rs0&directConnection=true";
  assert.equal(extractDbNameFromUri(uri), "my-app");
});

test("extractDbNameFromUri handles URI without database path", () => {
  assert.equal(extractDbNameFromUri("mongodb://root:pass@boteh-db:27017/?authSource=admin"), "");
  assert.equal(extractDbNameFromUri("mongodb://root:pass@boteh-db:27017"), "");
  assert.equal(extractDbNameFromUri(""), "");
});

test("resolveMongoConfig strips accidental quotes and supports fallback env var names", () => {
  const cfg = resolveMongoConfig({
    DATABASE_URL: '  "mongodb://user:pw@boteh-db:27017/my-app?authSource=admin"  ',
  });
  assert.equal(cfg.envVar, "DATABASE_URL");
  assert.equal(cfg.uri, "mongodb://user:pw@boteh-db:27017/my-app?authSource=admin");
  assert.equal(cfg.uriDbName, "my-app");
  assert.equal(cfg.explicitDbName, "");
});

test("resolveMongoConfig prefers MONGODB_URI over other env vars", () => {
  const cfg = resolveMongoConfig({
    MONGODB_URI: "mongodb://user:pw@host:27017/boteh",
    DATABASE_URL: "mongodb://user:pw@host:27017/other",
    DB_NAME: "custom_db",
  });
  assert.equal(cfg.envVar, "MONGODB_URI");
  assert.equal(cfg.uriDbName, "boteh");
  assert.equal(cfg.explicitDbName, "custom_db");
});

test("chooseDatabaseName respects explicit DB_NAME above everything", () => {
  assert.equal(
    chooseDatabaseName({
      explicitDbName: "boteh",
      uriDbName: "my-app",
      defaultDbHasDocs: false,
      uriDbHasDocs: true,
    }),
    "boteh"
  );
});

test("chooseDatabaseName preserves existing boteh data when DB_NAME is omitted", () => {
  assert.equal(
    chooseDatabaseName({
      explicitDbName: "",
      uriDbName: "my-app",
      defaultDbHasDocs: true,
      uriDbHasDocs: false,
    }),
    "boteh"
  );
});

test("chooseDatabaseName uses URI database name when boteh has no docs", () => {
  assert.equal(
    chooseDatabaseName({
      explicitDbName: "",
      uriDbName: "my-app",
      defaultDbHasDocs: false,
      uriDbHasDocs: true,
    }),
    "my-app"
  );
  assert.equal(
    chooseDatabaseName({
      explicitDbName: "",
      uriDbName: "my-app",
      defaultDbHasDocs: false,
      uriDbHasDocs: false,
    }),
    "my-app"
  );
});

test("summarizeInventoryValue parses JSON, counts non-zero items and Persian digits safely", () => {
  const summary = summarizeInventoryValue(
    JSON.stringify([
      { id: "a", name: "پسته", quantity: 0 },
      { id: "b", name: "وانیل", quantity: 5 },
      { id: "c", name: "موز", quantity: "۱۲" },
      { id: "d", name: "سیب", quantity: -3 },
    ])
  );
  assert.equal(summary.totalItems, 4);
  assert.equal(summary.nonZeroItems, 2);
  assert.equal(summary.totalQuantity, 17);
  assert.deepEqual(summarizeInventoryValue("invalid-json"), {
    totalItems: 0,
    nonZeroItems: 0,
    totalQuantity: 0,
  });
});

test("rankCandidateDatabases prefers database with real non-zero inventory over zeroed default db", () => {
  const chosen = rankCandidateDatabases(
    [
      {
        dbName: "boteh",
        docsCount: 11,
        nonZeroInventoryItems: 0,
        totalInventoryItems: 120,
        hasUsers: true,
        hasOrders: true,
      },
      {
        dbName: "my-app",
        docsCount: 7,
        nonZeroInventoryItems: 48,
        totalInventoryItems: 120,
        hasUsers: true,
        hasOrders: true,
      },
    ],
    { explicitDbName: "", uriDbName: "my-app", defaultDbName: "boteh" }
  );
  assert.equal(chosen, "my-app");
});

test("rankCandidateDatabases keeps boteh when boteh has the real non-zero inventory", () => {
  const chosen = rankCandidateDatabases(
    [
      {
        dbName: "boteh",
        docsCount: 11,
        nonZeroInventoryItems: 35,
        totalInventoryItems: 120,
        hasUsers: true,
        hasOrders: true,
      },
      {
        dbName: "my-app",
        docsCount: 11,
        nonZeroInventoryItems: 0,
        totalInventoryItems: 120,
        hasUsers: true,
        hasOrders: false,
      },
    ],
    { explicitDbName: "", uriDbName: "my-app", defaultDbName: "boteh" }
  );
  assert.equal(chosen, "boteh");
});

test("rankCandidateDatabases respects explicit DB_NAME override", () => {
  const chosen = rankCandidateDatabases(
    [
      {
        dbName: "my-app",
        docsCount: 10,
        nonZeroInventoryItems: 50,
        totalInventoryItems: 100,
        hasUsers: true,
        hasOrders: true,
      },
    ],
    { explicitDbName: "boteh", uriDbName: "my-app", defaultDbName: "boteh" }
  );
  assert.equal(chosen, "boteh");
});

test("sanitizeMongoError redacts credentials from error messages", () => {
  const msg = sanitizeMongoError(
    new Error(
      "connect failed for mongodb://root:SuperSecret123@boteh-db:27017/my-app?authSource=admin"
    )
  );
  assert.ok(!msg.includes("SuperSecret123"));
  assert.ok(msg.includes("mongodb://***:***@boteh-db:27017/my-app"));
});
