import test from "node:test";
import assert from "node:assert/strict";
import {
  buildBackupPayload,
  parseAndValidateBackupPayload,
} from "./dbBackup";

test("buildBackupPayload sorts keys, normalizes values, and filters invalid keys", () => {
  const payload = buildBackupPayload(
    [
      { key: "boteh-central-orders", value: '[{"id":"o1"}]', updatedAt: 200 },
      { key: "boteh-users", value: '[{"id":"u1","passwordHash":"abc"}]', updatedAt: 100 },
      { key: "bad key with spaces!", value: "x", updatedAt: 1 },
    ],
    { version: "v13.12", dbName: "boteh", collection: "boteh_data", exportedAt: 5000 }
  );

  assert.equal(payload.format, "boteh-full-backup-v1");
  assert.equal(payload.docsCount, 2);
  assert.equal(payload.exportedAt, 5000);
  assert.deepEqual(
    payload.documents.map((d) => d.key),
    ["boteh-central-orders", "boteh-users"]
  );
});

test("parseAndValidateBackupPayload validates and summarizes backup contents", () => {
  const payload = buildBackupPayload(
    [
      {
        key: "boteh-users",
        value: JSON.stringify([{ id: "1", code: "100", passwordHash: "h", passwordSalt: "s" }]),
        updatedAt: 10,
      },
      {
        key: "boteh-central-orders",
        value: JSON.stringify([{ id: "ord1" }, { id: "ord2" }]),
        updatedAt: 20,
      },
      {
        key: "boteh-inventory-items:branch1",
        value: JSON.stringify([
          { id: "i1", quantity: 5 },
          { id: "i2", quantity: 0 },
        ]),
        updatedAt: 30,
      },
      { key: "boteh-finance-data", value: "{}", updatedAt: 40 },
      { key: "boteh-hr-data", value: "{}", updatedAt: 50 },
    ],
    { version: "v13.12", dbName: "boteh", collection: "boteh_data" }
  );

  const parsed = parseAndValidateBackupPayload(payload);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.summary.docsCount, 5);
    assert.equal(parsed.summary.usersCount, 1);
    assert.equal(parsed.summary.ordersCount, 2);
    assert.equal(parsed.summary.inventoryKeysCount, 1);
    assert.equal(parsed.summary.nonZeroInventoryItems, 1);
    assert.equal(parsed.summary.hasFinance, true);
    assert.equal(parsed.summary.hasHr, true);
  }
});

test("parseAndValidateBackupPayload rejects unsafe keys, empty payloads, and bad formats", () => {
  assert.equal(parseAndValidateBackupPayload(null).ok, false);
  assert.equal(parseAndValidateBackupPayload({ documents: [] }).ok, false);
  assert.equal(
    parseAndValidateBackupPayload({
      format: "unknown-format",
      documents: [{ key: "boteh-users", value: "[]" }],
    }).ok,
    false
  );
  assert.equal(
    parseAndValidateBackupPayload({
      format: "boteh-full-backup-v1",
      documents: [{ key: "../etc/passwd", value: "[]" }],
    }).ok,
    false
  );
});
