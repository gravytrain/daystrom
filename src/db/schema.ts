import {
  mysqlTable,
  varchar,
  text,
  int,
  float,
  boolean,
  datetime,
  json,
  mysqlEnum,
  index,
  timestamp,
} from "drizzle-orm/mysql-core";

// ── Assets ──────────────────────────────────────────────────────────────────
// An asset is any distinct thing being managed: a planting, a tractor,
// a field, a building, a herd, etc.

export const assets = mysqlTable(
  "assets",
  {
    id: varchar("id", { length: 21 }).primaryKey(),
    type: mysqlEnum("type", [
      "plant",
      "equipment",
      "land",
      "structure",
      "animal",
      "water",
      "material",
      "sensor",
    ]).notNull(),
    name: varchar("name", { length: 255 }).notNull(),
    status: mysqlEnum("status", ["active", "inactive", "archived"])
      .notNull()
      .default("active"),
    notes: text("notes"),

    // Location relationship (which area this asset is in)
    areaId: varchar("area_id", { length: 21 }),

    // Type-specific data stored as JSON (plant variety info, equipment specs, etc.)
    attributes: json("attributes").$type<Record<string, unknown>>(),

    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index("idx_assets_type").on(table.type),
    index("idx_assets_status").on(table.status),
    index("idx_assets_area").on(table.areaId),
  ]
);

// ── Areas ───────────────────────────────────────────────────────────────────
// A named location: garden bed, pasture, barn, greenhouse, etc.

export const areas = mysqlTable(
  "areas",
  {
    id: varchar("id", { length: 21 }).primaryKey(),
    name: varchar("name", { length: 255 }).notNull(),
    type: mysqlEnum("type", [
      "bed",
      "field",
      "pasture",
      "greenhouse",
      "building",
      "paddock",
      "yard",
      "other",
    ]).notNull(),
    description: text("description"),
    parentId: varchar("parent_id", { length: 21 }),

    // Optional GeoJSON geometry for mapping
    geometry: json("geometry").$type<Record<string, unknown>>(),

    // Area-specific metadata
    attributes: json("attributes").$type<Record<string, unknown>>(),

    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index("idx_areas_type").on(table.type),
    index("idx_areas_parent").on(table.parentId),
  ]
);

// ── Logs ────────────────────────────────────────────────────────────────────
// A log records something that happened: watering, harvesting, oil change,
// pest observation, etc. Logs reference one or more assets.

export const logs = mysqlTable(
  "logs",
  {
    id: varchar("id", { length: 21 }).primaryKey(),
    type: mysqlEnum("type", [
      "activity",
      "observation",
      "harvest",
      "input",
      "maintenance",
      "seeding",
      "transplanting",
      "movement",
      "medical",
      "purchase",
    ]).notNull(),
    name: varchar("name", { length: 255 }).notNull(),
    status: mysqlEnum("status", ["pending", "done", "abandoned"])
      .notNull()
      .default("done"),
    notes: text("notes"),
    occurredAt: datetime("occurred_at").notNull(),

    // Optional location context
    areaId: varchar("area_id", { length: 21 }),

    // Type-specific data
    attributes: json("attributes").$type<Record<string, unknown>>(),

    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index("idx_logs_type").on(table.type),
    index("idx_logs_status").on(table.status),
    index("idx_logs_occurred").on(table.occurredAt),
    index("idx_logs_area").on(table.areaId),
  ]
);

// ── Log-Asset Junction ──────────────────────────────────────────────────────
// A log can reference multiple assets (e.g., "watered all tomatoes")

export const logAssets = mysqlTable(
  "log_assets",
  {
    logId: varchar("log_id", { length: 21 }).notNull(),
    assetId: varchar("asset_id", { length: 21 }).notNull(),
  },
  (table) => [
    index("idx_log_assets_log").on(table.logId),
    index("idx_log_assets_asset").on(table.assetId),
  ]
);

// ── Quantities ──────────────────────────────────────────────────────────────
// Measurements attached to logs: yield weight, fuel used, hours worked, etc.

export const quantities = mysqlTable(
  "quantities",
  {
    id: varchar("id", { length: 21 }).primaryKey(),
    logId: varchar("log_id", { length: 21 }).notNull(),
    measure: varchar("measure", { length: 100 }).notNull(), // e.g., "weight", "volume", "count", "length", "time"
    value: float("value").notNull(),
    unit: varchar("unit", { length: 50 }).notNull(), // e.g., "lbs", "gallons", "hours", "each"
    label: varchar("label", { length: 255 }), // optional description: "Tomato yield", "Engine oil"
  },
  (table) => [index("idx_quantities_log").on(table.logId)]
);

// ── Plant Types (Reference Data) ────────────────────────────────────────────
// Catalog of known plant varieties with growing requirements.
// Sourced from CSV database, AI, or user-entered.

export const plantTypes = mysqlTable(
  "plant_types",
  {
    id: varchar("id", { length: 21 }).primaryKey(),
    name: varchar("name", { length: 255 }).notNull(),
    category: varchar("category", { length: 100 }),
    scientificName: varchar("scientific_name", { length: 255 }),
    description: text("description"),

    // Growing requirements
    daysToHarvestMin: int("days_to_harvest_min"),
    daysToHarvestMax: int("days_to_harvest_max"),
    daysToGerminationMin: int("days_to_germination_min"),
    daysToGerminationMax: int("days_to_germination_max"),
    sunRequirement: varchar("sun_requirement", { length: 100 }),
    waterRequirement: varchar("water_requirement", { length: 100 }),
    soilType: varchar("soil_type", { length: 255 }),
    soilPhMin: float("soil_ph_min"),
    soilPhMax: float("soil_ph_max"),
    plantSpacing: varchar("plant_spacing", { length: 100 }),
    plantHeight: varchar("plant_height", { length: 100 }),
    usdaZoneMin: int("usda_zone_min"),
    usdaZoneMax: int("usda_zone_max"),
    growingSeason: varchar("growing_season", { length: 100 }),
    sowingMethod: varchar("sowing_method", { length: 100 }),

    // Metadata
    source: varchar("source", { length: 100 }),
    confidence: float("confidence").default(1.0),

    // Full reference data blob for extended attributes
    referenceData: json("reference_data").$type<Record<string, unknown>>(),

    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    index("idx_plant_types_name").on(table.name),
    index("idx_plant_types_category").on(table.category),
  ]
);

// ── Equipment Types (Reference Data) ────────────────────────────────────────
// Catalog of equipment with service schedules and specs.

export const equipmentTypes = mysqlTable("equipment_types", {
  id: varchar("id", { length: 21 }).primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  make: varchar("make", { length: 100 }),
  model: varchar("model", { length: 100 }),
  year: int("year"),
  category: varchar("category", { length: 100 }), // tractor, mower, irrigation, etc.

  // Service schedule as JSON array of {name, intervalHours, intervalDays}
  serviceSchedule: json("service_schedule").$type<
    Array<{ name: string; intervalHours?: number; intervalDays?: number }>
  >(),

  // Specs and manuals
  specifications: json("specifications").$type<Record<string, unknown>>(),
  manualUrl: varchar("manual_url", { length: 500 }),
  bookstackPageId: int("bookstack_page_id"),

  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
});
