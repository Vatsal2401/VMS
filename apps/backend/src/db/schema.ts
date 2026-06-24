import { sql } from "drizzle-orm";
import { boolean, doublePrecision, index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const cameras = pgTable(
  "cameras",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    rtspUrl: text("rtsp_url").notNull(),
    location: text("location"),
    enabled: boolean("enabled").notNull().default(true),
    // connecting | live | stopped | error — mirrors CameraState in @vms/shared
    state: text("state").notNull().default("stopped"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ byUser: index("cameras_user_idx").on(t.userId) }),
);

export const alerts = pgTable(
  "alerts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    cameraId: uuid("camera_id")
      .notNull()
      .references(() => cameras.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    confidence: doublePrecision("confidence").notNull(),
    // Full DetectionEvent payload (the single event format) stored verbatim.
    payload: jsonb("payload").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    // Supports filter-by-camera + time-range + pagination ordered by recency.
    byCameraTime: index("alerts_camera_time_idx").on(t.cameraId, sql`${t.createdAt} DESC`),
  }),
);

export type UserRow = typeof users.$inferSelect;
export type CameraRow = typeof cameras.$inferSelect;
export type AlertRow = typeof alerts.$inferSelect;
