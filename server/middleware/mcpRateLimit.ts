import {
  MCP_MAX_BODY_BYTES,
  MCP_REQUESTS_PER_MINUTE,
  createRateLimiter,
  getClientAddress,
  isMcpPath,
} from "../utils/mcpRateLimit";

// Counts live in memory, so the limit applies per running instance.
const checkRateLimit = createRateLimiter(MCP_REQUESTS_PER_MINUTE);

export default defineEventHandler(async (event) => {
  if (!isMcpPath(event.path)) return;

  const retryAfter = checkRateLimit(
    getClientAddress(
      getHeader(event, "x-forwarded-for"),
      event.node.req.socket.remoteAddress,
    ),
  );
  if (retryAfter > 0) {
    setResponseHeader(event, "Retry-After", retryAfter);
    throw createError({ statusCode: 429, statusMessage: "Too many requests" });
  }

  if (Number(getHeader(event, "content-length") ?? 0) > MCP_MAX_BODY_BYTES) {
    throw createError({ statusCode: 413, statusMessage: "Request too large" });
  }

  // One batch could hold hundreds of calls and so bypass the rate limit.
  // Batching is no longer part of the MCP specification.
  if (event.method === "POST") {
    const body = await readRawBody(event);
    if (body && Buffer.byteLength(body) > MCP_MAX_BODY_BYTES) {
      throw createError({ statusCode: 413, statusMessage: "Request too large" });
    }
    if (body?.trimStart().startsWith("[")) {
      throw createError({
        statusCode: 400,
        statusMessage: "Batch requests are not supported",
      });
    }
  }
});
