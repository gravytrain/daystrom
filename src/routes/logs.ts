import { FastifyInstance } from "fastify";
import { eq, and, gte, lte, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db, schema } from "../db/index.js";
import { CreateLogSchema, UpdateLogSchema, LogQuerySchema } from "../types/index.js";

export async function logRoutes(app: FastifyInstance): Promise<void> {
  // List logs with filtering
  app.get("/api/logs", async (request, reply) => {
    const query = LogQuerySchema.parse(request.query);
    

    const conditions = [];
    if (query.type) conditions.push(eq(schema.logs.type, query.type));
    if (query.status) conditions.push(eq(schema.logs.status, query.status));
    if (query.areaId) conditions.push(eq(schema.logs.areaId, query.areaId));
    if (query.from)
      conditions.push(gte(schema.logs.occurredAt, new Date(query.from)));
    if (query.to)
      conditions.push(lte(schema.logs.occurredAt, new Date(query.to)));

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    // If filtering by asset, join through log_assets
    if (query.assetId) {
      const [results, countResult] = await Promise.all([
        db
          .select({ log: schema.logs })
          .from(schema.logAssets)
          .innerJoin(schema.logs, eq(schema.logAssets.logId, schema.logs.id))
          .where(
            and(eq(schema.logAssets.assetId, query.assetId), ...(conditions || []))
          )
          .limit(query.limit)
          .offset(query.offset)
          .orderBy(schema.logs.occurredAt),
        db
          .select({ count: sql<number>`count(*)` })
          .from(schema.logAssets)
          .innerJoin(schema.logs, eq(schema.logAssets.logId, schema.logs.id))
          .where(
            and(eq(schema.logAssets.assetId, query.assetId), ...(conditions || []))
          ),
      ]);

      return {
        data: results.map((r) => r.log),
        pagination: {
          total: countResult[0].count,
          limit: query.limit,
          offset: query.offset,
        },
      };
    }

    const [results, countResult] = await Promise.all([
      db
        .select()
        .from(schema.logs)
        .where(where)
        .limit(query.limit)
        .offset(query.offset)
        .orderBy(schema.logs.occurredAt),
      db
        .select({ count: sql<number>`count(*)` })
        .from(schema.logs)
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

  // Get single log with quantities and associated assets
  app.get<{ Params: { id: string } }>("/api/logs/:id", async (request, reply) => {
    

    const [logResults, quantityResults, assetResults] = await Promise.all([
      db
        .select()
        .from(schema.logs)
        .where(eq(schema.logs.id, request.params.id))
        .limit(1),
      db
        .select()
        .from(schema.quantities)
        .where(eq(schema.quantities.logId, request.params.id)),
      db
        .select({ asset: schema.assets })
        .from(schema.logAssets)
        .innerJoin(schema.assets, eq(schema.logAssets.assetId, schema.assets.id))
        .where(eq(schema.logAssets.logId, request.params.id)),
    ]);

    if (logResults.length === 0) {
      return reply.code(404).send({ error: "Not found" });
    }

    return {
      data: logResults[0],
      quantities: quantityResults,
      assets: assetResults.map((a) => a.asset),
    };
  });

  // Create log
  app.post("/api/logs", async (request, reply) => {
    const body = CreateLogSchema.parse(request.body);
    
    const id = nanoid();

    await db.insert(schema.logs).values({
      id,
      type: body.type,
      name: body.name,
      status: body.status,
      notes: body.notes || null,
      occurredAt: new Date(body.occurredAt),
      areaId: body.areaId || null,
      attributes: body.attributes || null,
    });

    // Link assets
    if (body.assetIds && body.assetIds.length > 0) {
      await db.insert(schema.logAssets).values(
        body.assetIds.map((assetId) => ({ logId: id, assetId }))
      );
    }

    // Add quantities
    if (body.quantities && body.quantities.length > 0) {
      await db.insert(schema.quantities).values(
        body.quantities.map((q) => ({
          id: nanoid(),
          logId: id,
          measure: q.measure,
          value: q.value,
          unit: q.unit,
          label: q.label || null,
        }))
      );
    }

    const [created] = await db
      .select()
      .from(schema.logs)
      .where(eq(schema.logs.id, id));

    return reply.code(201).send({ data: created });
  });

  // Update log
  app.patch<{ Params: { id: string } }>(
    "/api/logs/:id",
    async (request, reply) => {
      const body = UpdateLogSchema.parse(request.body);
      

      const existing = await db
        .select()
        .from(schema.logs)
        .where(eq(schema.logs.id, request.params.id))
        .limit(1);

      if (existing.length === 0) {
        return reply.code(404).send({ error: "Not found" });
      }

      const updateData: Record<string, unknown> = {};
      if (body.name !== undefined) updateData.name = body.name;
      if (body.status !== undefined) updateData.status = body.status;
      if (body.notes !== undefined) updateData.notes = body.notes;
      if (body.occurredAt !== undefined)
        updateData.occurredAt = new Date(body.occurredAt);
      if (body.areaId !== undefined) updateData.areaId = body.areaId;
      if (body.attributes !== undefined) updateData.attributes = body.attributes;

      if (Object.keys(updateData).length > 0) {
        await db
          .update(schema.logs)
          .set(updateData)
          .where(eq(schema.logs.id, request.params.id));
      }

      // Update asset links if provided
      if (body.assetIds !== undefined) {
        await db
          .delete(schema.logAssets)
          .where(eq(schema.logAssets.logId, request.params.id));
        if (body.assetIds.length > 0) {
          await db.insert(schema.logAssets).values(
            body.assetIds.map((assetId) => ({
              logId: request.params.id,
              assetId,
            }))
          );
        }
      }

      // Update quantities if provided
      if (body.quantities !== undefined) {
        await db
          .delete(schema.quantities)
          .where(eq(schema.quantities.logId, request.params.id));
        if (body.quantities.length > 0) {
          await db.insert(schema.quantities).values(
            body.quantities.map((q) => ({
              id: nanoid(),
              logId: request.params.id,
              measure: q.measure,
              value: q.value,
              unit: q.unit,
              label: q.label || null,
            }))
          );
        }
      }

      const [updated] = await db
        .select()
        .from(schema.logs)
        .where(eq(schema.logs.id, request.params.id));

      return { data: updated };
    }
  );

  // Delete log
  app.delete<{ Params: { id: string } }>(
    "/api/logs/:id",
    async (request, reply) => {
      

      const existing = await db
        .select()
        .from(schema.logs)
        .where(eq(schema.logs.id, request.params.id))
        .limit(1);

      if (existing.length === 0) {
        return reply.code(404).send({ error: "Not found" });
      }

      await db
        .delete(schema.quantities)
        .where(eq(schema.quantities.logId, request.params.id));
      await db
        .delete(schema.logAssets)
        .where(eq(schema.logAssets.logId, request.params.id));
      await db
        .delete(schema.logs)
        .where(eq(schema.logs.id, request.params.id));

      return reply.code(204).send();
    }
  );
}
