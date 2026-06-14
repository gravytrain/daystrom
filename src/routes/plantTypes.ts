import { FastifyInstance } from "fastify";
import { eq, like, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db, schema } from "../db/index.js";
import {
  CreatePlantTypeSchema,
  UpdatePlantTypeSchema,
  PaginationSchema,
} from "../types/index.js";

export async function plantTypeRoutes(app: FastifyInstance): Promise<void> {
  // Search/list plant types
  app.get("/api/plant-types", async (request, reply) => {
    const query = PaginationSchema.extend({
      search: (await import("zod")).z.string().optional(),
      category: (await import("zod")).z.string().optional(),
    }).parse(request.query);
    

    const conditions = [];
    if (query.search)
      conditions.push(like(schema.plantTypes.name, `%${query.search}%`));
    if (query.category)
      conditions.push(eq(schema.plantTypes.category, query.category));

    const where =
      conditions.length > 0
        ? conditions.length === 1
          ? conditions[0]
          : (await import("drizzle-orm")).and(...conditions)
        : undefined;

    const [results, countResult] = await Promise.all([
      db
        .select()
        .from(schema.plantTypes)
        .where(where)
        .limit(query.limit)
        .offset(query.offset)
        .orderBy(schema.plantTypes.name),
      db
        .select({ count: sql<number>`count(*)` })
        .from(schema.plantTypes)
        .where(where),
    ]);

    return {
      data: results,
      pagination: {
        total: countResult[0].count,
        limit: query.limit,
        offset: query.offset,
      },
    };
  });

  // Get single plant type
  app.get<{ Params: { id: string } }>(
    "/api/plant-types/:id",
    async (request, reply) => {
      
      const results = await db
        .select()
        .from(schema.plantTypes)
        .where(eq(schema.plantTypes.id, request.params.id))
        .limit(1);

      if (results.length === 0) {
        return reply.code(404).send({ error: "Not found" });
      }

      return { data: results[0] };
    }
  );

  // Create plant type
  app.post("/api/plant-types", async (request, reply) => {
    const body = CreatePlantTypeSchema.parse(request.body);
    
    const id = nanoid();

    await db.insert(schema.plantTypes).values({
      id,
      name: body.name,
      category: body.category || null,
      scientificName: body.scientificName || null,
      description: body.description || null,
      daysToHarvestMin: body.daysToHarvestMin || null,
      daysToHarvestMax: body.daysToHarvestMax || null,
      daysToGerminationMin: body.daysToGerminationMin || null,
      daysToGerminationMax: body.daysToGerminationMax || null,
      sunRequirement: body.sunRequirement || null,
      waterRequirement: body.waterRequirement || null,
      soilType: body.soilType || null,
      soilPhMin: body.soilPhMin || null,
      soilPhMax: body.soilPhMax || null,
      plantSpacing: body.plantSpacing || null,
      plantHeight: body.plantHeight || null,
      usdaZoneMin: body.usdaZoneMin || null,
      usdaZoneMax: body.usdaZoneMax || null,
      growingSeason: body.growingSeason || null,
      sowingMethod: body.sowingMethod || null,
      source: body.source || null,
      confidence: body.confidence ?? 1.0,
      referenceData: body.referenceData || null,
    });

    const [created] = await db
      .select()
      .from(schema.plantTypes)
      .where(eq(schema.plantTypes.id, id));

    return reply.code(201).send({ data: created });
  });

  // Update plant type
  app.patch<{ Params: { id: string } }>(
    "/api/plant-types/:id",
    async (request, reply) => {
      const body = UpdatePlantTypeSchema.parse(request.body);
      

      const existing = await db
        .select()
        .from(schema.plantTypes)
        .where(eq(schema.plantTypes.id, request.params.id))
        .limit(1);

      if (existing.length === 0) {
        return reply.code(404).send({ error: "Not found" });
      }

      const updateData: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(body)) {
        if (value !== undefined) {
          updateData[key] = value;
        }
      }

      if (Object.keys(updateData).length > 0) {
        await db
          .update(schema.plantTypes)
          .set(updateData)
          .where(eq(schema.plantTypes.id, request.params.id));
      }

      const [updated] = await db
        .select()
        .from(schema.plantTypes)
        .where(eq(schema.plantTypes.id, request.params.id));

      return { data: updated };
    }
  );

  // Delete plant type
  app.delete<{ Params: { id: string } }>(
    "/api/plant-types/:id",
    async (request, reply) => {
      

      const existing = await db
        .select()
        .from(schema.plantTypes)
        .where(eq(schema.plantTypes.id, request.params.id))
        .limit(1);

      if (existing.length === 0) {
        return reply.code(404).send({ error: "Not found" });
      }

      await db
        .delete(schema.plantTypes)
        .where(eq(schema.plantTypes.id, request.params.id));

      return reply.code(204).send();
    }
  );
}
