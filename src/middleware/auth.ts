import { FastifyRequest, FastifyReply } from "fastify";

export async function authenticateRequest(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const apiKey = process.env.API_KEY;

  // Auth is disabled when no API key is configured (development only).
  if (!apiKey) return;

  const provided =
    request.headers["x-api-key"] ||
    request.headers.authorization?.replace("Bearer ", "");

  if (!provided || provided !== apiKey) {
    reply.code(401).send({ error: "Unauthorized", message: "Invalid or missing API key" });
  }
}
