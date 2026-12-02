import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const pupils = sqliteTable("pupils", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  yearGroup: integer("year_group"),
});

export const featureFlags = sqliteTable("feature_flags", {
  key: text("key").primaryKey(),
  killSwitch: integer("kill_switch").default(0),
});
