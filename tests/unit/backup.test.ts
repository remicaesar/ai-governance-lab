import { getTableName, is } from "drizzle-orm";
import { SQLiteTable } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema";
import { BACKUP_TABLES, fullBackup } from "@/lib/services/backup";
import { memoryDb } from "./helpers";

/**
 * N19: fullBackup lists its tables by hand, so a table added to the schema
 * could silently be left out of backups and matter exports. This test reads
 * the tables from the schema module and from a freshly migrated database and
 * fails for any table the backup does not carry.
 */
describe("fullBackup table coverage", () => {
  const backedUp = new Set<string>(Object.values(BACKUP_TABLES).map((t) => getTableName(t)));

  it("covers every table defined in lib/db/schema.ts", () => {
    const schemaTables = (Object.values(schema) as unknown[]).filter((v): v is SQLiteTable => is(v, SQLiteTable)).map((t) => getTableName(t));
    // The detection itself works: it finds the tables, including the newest one.
    expect(schemaTables.length).toBeGreaterThan(25);
    expect(schemaTables).toContain("audit_log");
    expect(schemaTables.filter((t) => !backedUp.has(t))).toEqual([]);
  });

  it("covers every table the migrations create", () => {
    const db = memoryDb();
    const rows = db.$client.prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name <> '__drizzle_migrations'").all() as { name: string }[];
    const dbTables = rows.map((r) => r.name);
    expect(dbTables).toContain("audit_log");
    expect(dbTables.filter((t) => !backedUp.has(t))).toEqual([]);
  });

  it("returns every table's rows under its key", () => {
    const data = fullBackup(memoryDb()).data;
    expect(Object.keys(data).sort()).toEqual(Object.keys(BACKUP_TABLES).sort());
    expect(data.organizations.length).toBeGreaterThan(0);
    expect(data.auditLog).toEqual([]);
  });
});
