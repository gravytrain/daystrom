import { FastifyInstance } from "fastify";
import { eq, and, sql, desc } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import { db, schema } from "../db/index.js";

const CreatePlantSchema = z.object({
  name: z.string().min(1).max(255),
  speciesId: z.string().optional(),
  startType: z.enum(["seed", "transplant"]).default("seed"),
  startDate: z.string(), // ISO date
  location: z.string().optional().default(""),
  plotId: z.string().optional(),
  speciesData: z.record(z.string(), z.unknown()).optional(),
});

const UpdatePlantSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  startType: z.enum(["seed", "transplant"]).optional(),
  startDate: z.string().optional(),
  location: z.string().optional(),
  plotId: z.string().optional(),
  status: z.enum(["active", "inactive", "archived"]).optional(),
  speciesData: z.record(z.string(), z.unknown()).optional(),
  overrides: z.record(z.string(), z.unknown()).optional(),
});

const CreateEventSchema = z.object({
  type: z.string().min(1).max(100),
  note: z.string().optional().default(""),
  date: z.string().optional(), // ISO date, defaults to now
  auto: z.boolean().optional().default(false),
});

function parseAttrs(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === "string") {
    try { return JSON.parse(raw); } catch { return {}; }
  }
  return raw as Record<string, unknown>;
}

export async function plantRoutes(app: FastifyInstance): Promise<void> {
  // ── List all plants (with their events embedded) ──────────────────────
  app.get("/api/plants", async (request, reply) => {
    const query = z
      .object({
        status: z.enum(["active", "inactive", "archived"]).optional(),
        plotId: z.string().optional(),
      })
      .parse(request.query);

    const conditions = [eq(schema.assets.type, "plant")];
    if (query.status) conditions.push(eq(schema.assets.status, query.status));
    if (query.plotId) conditions.push(eq(schema.assets.areaId, query.plotId));

    const plants = await db
      .select()
      .from(schema.assets)
      .where(and(...conditions))
      .orderBy(desc(schema.assets.createdAt));

    // Fetch events for all plants in one query
    const plantIds = plants.map((p) => p.id);
    let allLogs: Array<{
      logId: string;
      assetId: string;
      log: typeof schema.logs.$inferSelect;
    }> = [];

    if (plantIds.length > 0) {
      const logResults = await db
        .select({
          logId: schema.logAssets.logId,
          assetId: schema.logAssets.assetId,
          log: schema.logs,
        })
        .from(schema.logAssets)
        .innerJoin(schema.logs, eq(schema.logAssets.logId, schema.logs.id))
        .where(
          sql`${schema.logAssets.assetId} IN (${sql.join(
            plantIds.map((id) => sql`${id}`),
            sql`, `
          )})`
        )
        .orderBy(desc(schema.logs.occurredAt));

      allLogs = logResults;
    }

    // Group events by plant
    const eventsByPlant = new Map<string, Array<Record<string, unknown>>>();
    for (const row of allLogs) {
      const events = eventsByPlant.get(row.assetId) || [];
      events.push({
        id: row.log.id,
        type: row.log.type,
        name: row.log.name,
        note: row.log.notes || "",
        date: row.log.occurredAt?.toISOString().split("T")[0],
        auto: row.log.attributes
          ? (row.log.attributes as Record<string, unknown>).auto === true
          : false,
        created_at: row.log.createdAt.toISOString(),
      });
      eventsByPlant.set(row.assetId, events);
    }

    // Build response in the shape Agribuddy expects
    const data = plants.map((p) => {
      const attrs = parseAttrs(p.attributes);
      return {
        id: p.id,
        name: p.name,
        species_id: attrs.speciesId || "",
        start_type: attrs.startType || "seed",
        start_date: attrs.startDate || "",
        location: attrs.location || "",
        plot_id: p.areaId || null,
        species_data: attrs.speciesData || {},
        overrides: attrs.overrides || {},
        events: eventsByPlant.get(p.id) || [],
        created_at: p.createdAt.toISOString(),
        status: p.status,
      };
    });

    return { data };
  });

  // ── Get single plant with events ──────────────────────────────────────
  app.get<{ Params: { id: string } }>(
    "/api/plants/:id",
    async (request, reply) => {
      const [plant] = await db
        .select()
        .from(schema.assets)
        .where(
          and(
            eq(schema.assets.id, request.params.id),
            eq(schema.assets.type, "plant")
          )
        )
        .limit(1);

      if (!plant) {
        return reply.code(404).send({ error: "Plant not found" });
      }

      const logResults = await db
        .select({ log: schema.logs })
        .from(schema.logAssets)
        .innerJoin(schema.logs, eq(schema.logAssets.logId, schema.logs.id))
        .where(eq(schema.logAssets.assetId, plant.id))
        .orderBy(desc(schema.logs.occurredAt));

      const attrs = parseAttrs(plant.attributes);
      const events = logResults.map((r) => ({
        id: r.log.id,
        type: r.log.type,
        name: r.log.name,
        note: r.log.notes || "",
        date: r.log.occurredAt?.toISOString().split("T")[0],
        auto: r.log.attributes
          ? (r.log.attributes as Record<string, unknown>).auto === true
          : false,
        created_at: r.log.createdAt.toISOString(),
      }));

      return {
        data: {
          id: plant.id,
          name: plant.name,
          species_id: attrs.speciesId || "",
          start_type: attrs.startType || "seed",
          start_date: attrs.startDate || "",
          location: attrs.location || "",
          plot_id: plant.areaId || null,
          species_data: attrs.speciesData || {},
          overrides: attrs.overrides || {},
          events,
          created_at: plant.createdAt.toISOString(),
          status: plant.status,
        },
      };
    }
  );

  // ── Create plant ──────────────────────────────────────────────────────
  app.post("/api/plants", async (request, reply) => {
    const body = CreatePlantSchema.parse(request.body);
    const id = nanoid();

    await db.insert(schema.assets).values({
      id,
      type: "plant",
      name: body.name,
      status: "active",
      areaId: body.plotId || null,
      attributes: {
        speciesId: body.speciesId || "",
        startType: body.startType,
        startDate: body.startDate,
        location: body.location || "",
        speciesData: body.speciesData || {},
        overrides: {},
      },
    });

    // Auto-create a "planted" event
    const eventId = nanoid();
    await db.insert(schema.logs).values({
      id: eventId,
      type: "seeding",
      name: `Planted from ${body.startType}`,
      status: "done",
      occurredAt: new Date(body.startDate),
      attributes: { auto: true },
    });
    await db
      .insert(schema.logAssets)
      .values({ logId: eventId, assetId: id });

    const [created] = await db
      .select()
      .from(schema.assets)
      .where(eq(schema.assets.id, id));

    const attrs = parseAttrs(created.attributes);
    return reply.code(201).send({
      data: {
        id: created.id,
        name: created.name,
        species_id: attrs.speciesId || "",
        start_type: attrs.startType || "seed",
        start_date: attrs.startDate || "",
        location: attrs.location || "",
        plot_id: created.areaId || null,
        species_data: attrs.speciesData || {},
        overrides: {},
        events: [
          {
            id: eventId,
            type: "seeding",
            name: `Planted from ${body.startType}`,
            note: "",
            date: body.startDate,
            auto: true,
            created_at: new Date().toISOString(),
          },
        ],
        created_at: created.createdAt.toISOString(),
        status: created.status,
      },
    });
  });

  // ── Update plant ──────────────────────────────────────────────────────
  app.patch<{ Params: { id: string } }>(
    "/api/plants/:id",
    async (request, reply) => {
      const body = UpdatePlantSchema.parse(request.body);

      const [existing] = await db
        .select()
        .from(schema.assets)
        .where(
          and(
            eq(schema.assets.id, request.params.id),
            eq(schema.assets.type, "plant")
          )
        )
        .limit(1);

      if (!existing) {
        return reply.code(404).send({ error: "Plant not found" });
      }

      const currentAttrs = parseAttrs(existing.attributes);
      const newAttrs = { ...currentAttrs };

      if (body.startType !== undefined) newAttrs.startType = body.startType;
      if (body.startDate !== undefined) newAttrs.startDate = body.startDate;
      if (body.location !== undefined) newAttrs.location = body.location;
      if (body.speciesData !== undefined) newAttrs.speciesData = body.speciesData;
      if (body.overrides !== undefined) newAttrs.overrides = body.overrides;

      const updateData: Record<string, unknown> = { attributes: newAttrs };
      if (body.name !== undefined) updateData.name = body.name;
      if (body.plotId !== undefined) updateData.areaId = body.plotId || null;
      if (body.status !== undefined) updateData.status = body.status;

      await db
        .update(schema.assets)
        .set(updateData)
        .where(eq(schema.assets.id, request.params.id));

      return { data: { id: request.params.id, ...updateData, attributes: newAttrs } };
    }
  );

  // ── Delete plant ──────────────────────────────────────────────────────
  app.delete<{ Params: { id: string } }>(
    "/api/plants/:id",
    async (request, reply) => {
      const [existing] = await db
        .select()
        .from(schema.assets)
        .where(
          and(
            eq(schema.assets.id, request.params.id),
            eq(schema.assets.type, "plant")
          )
        )
        .limit(1);

      if (!existing) {
        return reply.code(404).send({ error: "Plant not found" });
      }

      // Delete associated log links and logs
      const logLinks = await db
        .select()
        .from(schema.logAssets)
        .where(eq(schema.logAssets.assetId, request.params.id));

      if (logLinks.length > 0) {
        const logIds = logLinks.map((l) => l.logId);
        await db
          .delete(schema.logAssets)
          .where(eq(schema.logAssets.assetId, request.params.id));
        for (const logId of logIds) {
          await db.delete(schema.logs).where(eq(schema.logs.id, logId));
        }
      }

      await db
        .delete(schema.assets)
        .where(eq(schema.assets.id, request.params.id));

      return reply.code(204).send();
    }
  );

  // ── Log event on a plant ──────────────────────────────────────────────
  app.post<{ Params: { id: string } }>(
    "/api/plants/:id/events",
    async (request, reply) => {
      const body = CreateEventSchema.parse(request.body);

      const [plant] = await db
        .select()
        .from(schema.assets)
        .where(
          and(
            eq(schema.assets.id, request.params.id),
            eq(schema.assets.type, "plant")
          )
        )
        .limit(1);

      if (!plant) {
        return reply.code(404).send({ error: "Plant not found" });
      }

      const eventId = nanoid();
      const occurredAt = body.date ? new Date(body.date) : new Date();

      // Map event types to log types
      const eventToLogType: Record<string, string> = {
        watered: "activity",
        fertilized: "input",
        harvested: "harvest",
        planted: "seeding",
        transplanted: "activity",
        pest_spotted: "observation",
        blight: "observation",
        sprouted: "observation",
        dead: "observation",
        snow: "observation",
        other: "observation",
      };

      const logType = eventToLogType[body.type] || "observation";

      await db.insert(schema.logs).values({
        id: eventId,
        type: logType as any,
        name: body.type,
        status: "done",
        notes: body.note || null,
        occurredAt,
        attributes: { auto: body.auto, eventType: body.type },
      });

      await db
        .insert(schema.logAssets)
        .values({ logId: eventId, assetId: request.params.id });

      return reply.code(201).send({
        data: {
          id: eventId,
          type: body.type,
          note: body.note || "",
          date: occurredAt.toISOString().split("T")[0],
          auto: body.auto,
          created_at: new Date().toISOString(),
        },
      });
    }
  );

  // ── Remove event from a plant ─────────────────────────────────────────
  app.delete<{ Params: { id: string; eventId: string } }>(
    "/api/plants/:id/events/:eventId",
    async (request, reply) => {
      await db
        .delete(schema.logAssets)
        .where(
          and(
            eq(schema.logAssets.logId, request.params.eventId),
            eq(schema.logAssets.assetId, request.params.id)
          )
        );
      await db
        .delete(schema.logs)
        .where(eq(schema.logs.id, request.params.eventId));

      return reply.code(204).send();
    }
  );

  // ── Plots (areas of type "bed") ───────────────────────────────────────
  app.get("/api/plots", async (request, reply) => {
    const plots = await db
      .select()
      .from(schema.areas)
      .orderBy(schema.areas.name);

    return {
      data: plots.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description || "",
        type: p.type,
        created_at: p.createdAt.toISOString(),
      })),
    };
  });

  app.post("/api/plots", async (request, reply) => {
    const body = z
      .object({
        name: z.string().min(1).max(255),
        description: z.string().optional().default(""),
        type: z.string().optional().default("bed"),
      })
      .parse(request.body);

    const id = nanoid();
    await db.insert(schema.areas).values({
      id,
      name: body.name,
      type: body.type as any,
      description: body.description || null,
    });

    const [created] = await db
      .select()
      .from(schema.areas)
      .where(eq(schema.areas.id, id));

    return reply.code(201).send({
      data: {
        id: created.id,
        name: created.name,
        description: created.description || "",
        type: created.type,
        created_at: created.createdAt.toISOString(),
      },
    });
  });

  app.get<{ Params: { id: string } }>(
    "/api/plots/:id",
    async (request, reply) => {
      const [plot] = await db
        .select()
        .from(schema.areas)
        .where(eq(schema.areas.id, request.params.id))
        .limit(1);

      if (!plot) {
        return reply.code(404).send({ error: "Plot not found" });
      }

      return {
        data: {
          id: plot.id,
          name: plot.name,
          description: plot.description || "",
          type: plot.type,
          created_at: plot.createdAt.toISOString(),
        },
      };
    }
  );

  app.patch<{ Params: { id: string } }>(
    "/api/plots/:id",
    async (request, reply) => {
      const body = z
        .object({
          name: z.string().min(1).max(255).optional(),
          description: z.string().optional(),
        })
        .parse(request.body);

      const [existing] = await db
        .select()
        .from(schema.areas)
        .where(eq(schema.areas.id, request.params.id))
        .limit(1);

      if (!existing) {
        return reply.code(404).send({ error: "Plot not found" });
      }

      const updateData: Record<string, unknown> = {};
      if (body.name !== undefined) updateData.name = body.name;
      if (body.description !== undefined) updateData.description = body.description;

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

      return {
        data: {
          id: updated.id,
          name: updated.name,
          description: updated.description || "",
          type: updated.type,
          created_at: updated.createdAt.toISOString(),
        },
      };
    }
  );

  app.delete<{ Params: { id: string } }>(
    "/api/plots/:id",
    async (request, reply) => {
      const [existing] = await db
        .select()
        .from(schema.areas)
        .where(eq(schema.areas.id, request.params.id))
        .limit(1);

      if (!existing) {
        return reply.code(404).send({ error: "Plot not found" });
      }

      // Unlink plants from this plot
      await db
        .update(schema.assets)
        .set({ areaId: null })
        .where(eq(schema.assets.areaId, request.params.id));

      await db
        .delete(schema.areas)
        .where(eq(schema.areas.id, request.params.id));

      return reply.code(204).send();
    }
  );
}
