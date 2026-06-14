import { FastifyInstance } from "fastify";
import { eq, like, and, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db, schema } from "../db/index.js";
import { CreateAreaSchema, UpdateAreaSchema, PaginationSchema } from "../types/index.js";

export async function areaRoutes(app: FastifyInstance): Promise<void> {
  // List areas
  app.get("/api/areas", async (request, reply) => {
    const query = PaginationSchema.parse(request.query);
    

    const [results, countResult] = await Promise.all([
      db
        .select()
        .from(schema.areas)
        .limit(query.limit)
        .offset(query.offset)
        .orderBy(schema.areas.name),
      db.select({ count: sql<number>`count(*)` }).from(schema.areas),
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

  // Get single area with its assets
  app.get<{ Params: { id: string } }>("/api/areas/:id", async (request, reply) => {
    

    const [areaResults, assetResults] = await Promise.all([
      db
        .select()
        .from(schema.areas)
        .where(eq(schema.areas.id, request.params.id))
        .limit(1),
      db
        .select()
        .from(schema.assets)
        .where(eq(schema.assets.areaId, request.params.id)),
    ]);

    if (areaResults.length === 0) {
      return reply.code(404).send({ error: "Not found" });
    }

    // Get child areas
    const children = await db
      .select()
      .from(schema.areas)
      .where(eq(schema.areas.parentId, request.params.id));

    return { data: areaResults[0], assets: assetResults, children };
  });

  // Create area
  app.post("/api/areas", async (request, reply) => {
    const body = CreateAreaSchema.parse(request.body);
    
    const id = nanoid();

    await db.insert(schema.areas).values({
      id,
      name: body.name,
      type: body.type,
      description: body.description || null,
      parentId: body.parentId || null,
      geometry: body.geometry || null,
      attributes: body.attributes || null,
    });

    const [created] = await db
      .select()
      .from(schema.areas)
      .where(eq(schema.areas.id, id));

    return reply.code(201).send({ data: created });
  });

  // Update area
  app.patch<{ Params: { id: string } }>(
    "/api/areas/:id",
    async (request, reply) => {
      const body = UpdateAreaSchema.parse(request.body);
      

      const existing = await db
        .select()
        .from(schema.areas)
        .where(eq(schema.areas.id, request.params.id))
        .limit(1);

      if (existing.length === 0) {
        return reply.code(404).send({ error: "Not found" });
      }

      const updateData: Record<string, unknown> = {};
      if (body.name !== undefined) updateData.name = body.name;
      if (body.type !== undefined) updateData.type = body.type;
      if (body.description !== undefined) updateData.description = body.description;
      if (body.parentId !== undefined) updateData.parentId = body.parentId;
      if (body.geometry !== undefined) updateData.geometry = body.geometry;
      if (body.attributes !== undefined) updateData.attributes = body.attributes;

      if (Object.keys(updateData).length > 0) {
        await db
          .update(schema.areas)
          .set(updateData)
          .where(eq(schema.areas.id, request.params.id));
      }

      const [updated] = await db
        .select()
        .from(schema.areas)
        .where(eq(schema.areas.id, request.params.id));

      return { data: updated };
    }
  );

  // Delete area
  app.delete<{ Params: { id: string } }>(
    "/api/areas/:id",
    async (request, reply) => {
      

      const existing = await db
        .select()
        .from(schema.areas)
        .where(eq(schema.areas.id, request.params.id))
        .limit(1);

      if (existing.length === 0) {
        return reply.code(404).send({ error: "Not found" });
      }

      // Unlink assets in this area (don't delete them)
      await db
        .update(schema.assets)
        .set({ areaId: null })
        .where(eq(schema.assets.areaId, request.params.id));

      // Unlink child areas
      await db
        .update(schema.areas)
        .set({ parentId: null })
        .where(eq(schema.areas.parentId, request.params.id));

      await db
        .delete(schema.areas)
        .where(eq(schema.areas.id, request.params.id));

      return reply.code(204).send();
    }
  );
}
