import { z } from "zod";

// ── Asset Types ─────────────────────────────────────────────────────────────

export const AssetType = z.enum([
  "plant",
  "equipment",
  "land",
  "structure",
  "animal",
  "water",
  "material",
  "sensor",
]);

export const AssetStatus = z.enum(["active", "inactive", "archived"]);

export const CreateAssetSchema = z.object({
  type: AssetType,
  name: z.string().min(1).max(255),
  status: AssetStatus.optional().default("active"),
  notes: z.string().optional(),
  areaId: z.string().max(21).optional(),
  attributes: z.record(z.string(), z.unknown()).optional(),
});

export const UpdateAssetSchema = CreateAssetSchema.partial().omit({ type: true });

// ── Area Types ──────────────────────────────────────────────────────────────

export const AreaType = z.enum([
  "bed",
  "field",
  "pasture",
  "greenhouse",
  "building",
  "paddock",
  "yard",
  "other",
]);

export const CreateAreaSchema = z.object({
  name: z.string().min(1).max(255),
  type: AreaType,
  description: z.string().optional(),
  parentId: z.string().max(21).optional(),
  geometry: z.record(z.string(), z.unknown()).optional(),
  attributes: z.record(z.string(), z.unknown()).optional(),
});

export const UpdateAreaSchema = CreateAreaSchema.partial();

// ── Log Types ───────────────────────────────────────────────────────────────

export const LogType = z.enum([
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
]);

export const LogStatus = z.enum(["pending", "done", "abandoned"]);

export const QuantitySchema = z.object({
  measure: z.string().min(1).max(100),
  value: z.number(),
  unit: z.string().min(1).max(50),
  label: z.string().max(255).optional(),
});

export const CreateLogSchema = z.object({
  type: LogType,
  name: z.string().min(1).max(255),
  status: LogStatus.optional().default("done"),
  notes: z.string().optional(),
  occurredAt: z.string().datetime(),
  areaId: z.string().max(21).optional(),
  assetIds: z.array(z.string().max(21)).optional(),
  quantities: z.array(QuantitySchema).optional(),
  attributes: z.record(z.string(), z.unknown()).optional(),
});

export const UpdateLogSchema = CreateLogSchema.partial().omit({ type: true });

// ── Plant Type (Reference) ──────────────────────────────────────────────────

export const CreatePlantTypeSchema = z.object({
  name: z.string().min(1).max(255),
  category: z.string().max(100).optional(),
  scientificName: z.string().max(255).optional(),
  description: z.string().optional(),
  daysToHarvestMin: z.number().int().optional(),
  daysToHarvestMax: z.number().int().optional(),
  daysToGerminationMin: z.number().int().optional(),
  daysToGerminationMax: z.number().int().optional(),
  sunRequirement: z.string().max(100).optional(),
  waterRequirement: z.string().max(100).optional(),
  soilType: z.string().max(255).optional(),
  soilPhMin: z.number().optional(),
  soilPhMax: z.number().optional(),
  plantSpacing: z.string().max(100).optional(),
  plantHeight: z.string().max(100).optional(),
  usdaZoneMin: z.number().int().optional(),
  usdaZoneMax: z.number().int().optional(),
  growingSeason: z.string().max(100).optional(),
  sowingMethod: z.string().max(100).optional(),
  source: z.string().max(100).optional(),
  confidence: z.number().min(0).max(1).optional(),
  referenceData: z.record(z.string(), z.unknown()).optional(),
});

export const UpdatePlantTypeSchema = CreatePlantTypeSchema.partial();

// ── Query Params ────────────────────────────────────────────────────────────

export const PaginationSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
  offset: z.coerce.number().int().min(0).optional().default(0),
});

export const AssetQuerySchema = PaginationSchema.extend({
  type: AssetType.optional(),
  status: AssetStatus.optional(),
  areaId: z.string().optional(),
  search: z.string().optional(),
});

export const LogQuerySchema = PaginationSchema.extend({
  type: LogType.optional(),
  status: LogStatus.optional(),
  assetId: z.string().optional(),
  areaId: z.string().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});
