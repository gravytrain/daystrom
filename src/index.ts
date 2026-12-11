import "dotenv/config";
import Fastify from "fastify";
import cors from "@fastify/cors";
import { authenticateRequest } from "./middleware/auth.js";
import { assetRoutes } from "./routes/assets.js";
import { logRoutes } from "./routes/logs.js";
import { areaRoutes } from "./routes/areas.js";
import { plantTypeRoutes } from "./routes/plantTypes.js";
import { plantRoutes } from "./routes/plants.js";

if (process.env.NODE_ENV === "production" && !process.env.API_KEY?.trim()) {
  throw new Error("API_KEY must be set when NODE_ENV=production");
}

const app = Fastify({
  logger: {
    level: process.env.LOG_LEVEL || "info",
    transport:
      process.env.NODE_ENV !== "production"
        ? { target: "pino-pretty", options: { colorize: true } }
        : undefined,
  },
});

// CORS for cross-origin access (HA cards, web dashboards)
await app.register(cors, {
  origin: true,
  credentials: true,
});

// Auth middleware
app.addHook("onRequest", authenticateRequest);

// Health check (no auth required — handled before hook via decorator)
app.get("/api/health", async () => ({
  status: "ok",
  version: "0.1.0",
  timestamp: new Date().toISOString(),
}));

// Register route modules
await app.register(assetRoutes);
await app.register(logRoutes);
await app.register(areaRoutes);
await app.register(plantTypeRoutes);
await app.register(plantRoutes);

// Error handler for Zod validation
app.setErrorHandler((error: Error, request, reply) => {
  if (error.name === "ZodError") {
    return reply.code(400).send({
      error: "Validation Error",
      details: JSON.parse(error.message),
    });
  }
  app.log.error(error);
  return reply.code(500).send({ error: "Internal Server Error" });
});

// Start
const host = process.env.HOST || "0.0.0.0";
const port = Number(process.env.PORT) || 3000;

try {
  await app.listen({ host, port });
  app.log.info(`Daystrom running at http://${host}:${port}`);
} catch (err) {
  app.log.fatal(err);
  process.exit(1);
}
