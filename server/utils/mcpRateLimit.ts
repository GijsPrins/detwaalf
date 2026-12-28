const WINDOW_MS = 60_000;
const MAX_TRACKED_CLIENTS = 10_000;

// AI services send many users' calls from a few shared addresses, so this
// stops floods and is not meant as a per-person quota.
export const MCP_REQUESTS_PER_MINUTE = 300;
export const MCP_MAX_BODY_BYTES = 64 * 1024;

export function createRateLimiter(limit: number, windowMs = WINDOW_MS) {
  let windowStart = 0;
  let counts = new Map<string, number>();

  // Returns the seconds to wait, or 0 when the request is allowed.
  return (client: string, now = Date.now()): number => {
    if (now - windowStart >= windowMs) {
      windowStart = now;
      counts = new Map();
    }
    // When the map is full, new clients share one counter to bound memory.
    const key =
      counts.has(client) || counts.size < MAX_TRACKED_CLIENTS ? client : "other";
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    return count > limit
      ? Math.max(1, Math.ceil((windowStart + windowMs - now) / 1000))
      : 0;
  };
}

// Only the last entry is added by our own proxy; a caller can make up the rest.
export function getClientAddress(
  forwardedFor: string | undefined,
  socketAddress: string | undefined,
): string {
  return forwardedFor?.split(",").at(-1)?.trim() || socketAddress || "unknown";
}

// The router also accepts encoded spellings such as "/%6dcp".
export function isMcpPath(path: string): boolean {
  const decoded = path.replace(/%([0-7][0-9a-f])/gi, (_, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  );
  return /^\/+mcp(?:[/?#]|$)/i.test(decoded);
}
