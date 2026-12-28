import { describe, expect, it } from "vitest";
import {
  createRateLimiter,
  getClientAddress,
  isMcpPath,
} from "../../../server/utils/mcpRateLimit";

describe("MCP rate limit", () => {
  it("blocks per client and resets after the window", () => {
    const check = createRateLimiter(2, 60_000);
    expect(check("a", 100_000)).toBe(0);
    expect(check("a", 100_000)).toBe(0);
    expect(check("a", 130_000)).toBe(30);
    expect(check("b", 130_000)).toBe(0);
    expect(check("a", 160_000)).toBe(0);
  });

  it("uses the address added by the proxy, not one made up by the caller", () => {
    expect(getClientAddress("1.1.1.1, 2.2.2.2", "10.0.0.1")).toBe("2.2.2.2");
    expect(getClientAddress(undefined, "10.0.0.1")).toBe("10.0.0.1");
  });

  it("matches every spelling of the endpoint and nothing else", () => {
    for (const path of ["/mcp", "/mcp/", "/mcp?x=1", "//mcp", "/mcp/x", "/%6dcp", "/%6Dcp%2F", "/mcp?q=%E0%A4"]) {
      expect(isMcpPath(path)).toBe(true);
    }
    for (const path of ["/", "/mcpx", "/events/mcp"]) {
      expect(isMcpPath(path)).toBe(false);
    }
  });
});
