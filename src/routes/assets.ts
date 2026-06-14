import { FastifyInstance } from "fastify";
import { eq, like, and, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db, schema } from "../db/index.js";
import {
  CreateAssetSchema,
  UpdateAssetSchema,
  AssetQuerySchema,
} from "../types/index.js";

export async function assetRoutes(app: FastifyInstance): Promise<void> {
  // List assets with filtering
  app.get("/api/assets", async (request, reply) => {
    const query = AssetQuerySchema.parse(request.query);
    

    const conditions = [];
    if (query.type) conditions.push(eq(schema.assets.type, query.type));
    if (query.status) conditions.push(eq(schema.assets.status, query.status));
    if (query.areaId) conditions.push(eq(schema.assets.areaId, query.areaId));
    if (query.search)
      conditions.push(like(schema.assets.name, `%${query.search}%`));

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [results, countResult] = await Promise.all([
      db
        .select()
        .from(schema.assets)
        .where(where)
        .limit(query.limit)
        .offset(query.offset)
        .orderBy(schema.assets.updatedAt),
      db
        .select({ count: sql<number>`count(*)` })
        .from(schema.assets)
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

  // Get single asset
  app.get<{ Params: { id: string } }>("/api/assets/:id", async (request, reply) => {
    
    const results = await db
      .select()
      .from(schema.assets)
      .where(eq(schema.assets.id, request.params.id))
      .limit(1);

    if (results.length === 0) {
      return reply.code(404).send({ error: "Not found" });
    }

    // Include related logs
    const logs = await db
      .select({ log: schema.logs })
      .from(schema.logAssets)
      .innerJoin(schema.logs, eq(schema.logAssets.logId, schema.logs.id))
      .where(eq(schema.logAssets.assetId, request.params.id))
      .orderBy(schema.logs.occurredAt)
      .limit(50);

    return { data: results[0], logs: logs.map((l) => l.log) };
  });

  // Create asset
  app.post("/api/assets", async (request, reply) => {
    const body = CreateAssetSchema.parse(request.body);
    
    const id = nanoid();

    await db.insert(schema.assets).values({
      id,
      type: body.type,
      name: body.name,
      status: body.status,
      notes: body.notes || null,
      areaId: body.areaId || null,
      attributes: body.attributes || null,
    });

    const [created] = await db
      .select()
      .from(schema.assets)
      .where(eq(schema.assets.id, id));

    return reply.code(201).send({ data: created });
  });

  // Update asset
  app.patch<{ Params: { id: string } }>(
    "/api/assets/:id",
    async (request, reply) => {
      const body = UpdateAssetSchema.parse(request.body);
      

      const existing = await db
        .select()
        .from(schema.assets)
        .where(eq(schema.assets.id, request.params.id))
        .limit(1);

      if (existing.length === 0) {
        return reply.code(404).send({ error: "Not found" });
      }

      const updateData: Record<string, unknown> = {};
      if (body.name !== undefined) updateData.name = body.name;
      if (body.status !== undefined) updateData.status = body.status;
      if (body.notes !== undefined) updateData.notes = body.notes;
      if (body.areaId !== undefined) updateData.areaId = body.areaId;
      if (body.attributes !== undefined) updateData.attributes = body.attributes;

      if (Object.keys(updateData).length > 0) {
        await db
          .update(schema.assets)
          .set(updateData)
          .where(eq(schema.assets.id, request.params.id));
      }

      const [updated] = await db
        .select()
        .from(schema.assets)
        .where(eq(schema.assets.id, request.params.id));

      return { data: updated };
    }
  );

  // Delete asset
  app.delete<{ Params: { id: string } }>(
    "/api/assets/:id",
    async (request, reply) => {
      

      const existing = await db
        .select()
        .from(schema.assets)
        .where(eq(schema.assets.id, request.params.id))
        .limit(1);

      if (existing.length === 0) {
        return reply.code(404).send({ error: "Not found" });
      }

      // Remove log associations
      await db
        .delete(schema.logAssets)
        .where(eq(schema.logAssets.assetId, request.params.id));

      await db
        .delete(schema.assets)
        .where(eq(schema.assets.id, request.params.id));

      return reply.code(204).send();
    }
  );
}
