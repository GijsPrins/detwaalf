import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(), select: vi.fn(), range: vi.fn(),
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));
vi.mock("@nuxtjs/mcp-toolkit/server", () => ({
  defineMcpTool: (tool: unknown) => tool,
}));
vi.stubGlobal("defineCachedFunction", (fn: unknown) => fn);
vi.stubGlobal("useEvent", () => ({}));
vi.stubGlobal("useRuntimeConfig", () => ({
  public: {
    siteUrl: "https://app.example/",
    supabase: { url: "https://database.example", key: "anon-key" },
  },
}));

const {
  cleanText, fetchMcpEvents, getDutchToday, searchMcpEvents, toMcpEvent,
} = await import("../../../server/utils/mcpEvents");
const { default: searchTool } = await import("../../../server/mcp/tools/zoek-evenementen");
const { default: getTool } = await import("../../../server/mcp/tools/haal-evenement-op");

type Row = Parameters<typeof toMcpEvent>[0];
type Result = { isError?: boolean; content: { text: string }[]; structuredContent?: any };
const search = (args: object) => (searchTool as any).handler(args) as Promise<Result>;
const get = (id: string) => (getTool as any).handler({ id }) as Promise<Result>;

const id = "00000000-0000-4000-8000-00000000000a";
const row = (overrides: Partial<Row> = {}): Row => ({
  id, name: "Marathon Assen", event_date: "2027-04-10", location: "Assen",
  province_id: 3, event_url: "https://assen.example", registration_url: null,
  registration_opens: null, registration_deadline: "2027-04-01",
  event_distances: [
    { distance: "marathon", sort_order: 1 },
    { distance: "half_marathon", sort_order: 0 },
  ],
  ...overrides,
});

describe("searchMcpEvents", () => {
  const rows = [
    row({ id: "past", event_date: "2026-01-01" }),
    row({ id: "today", event_date: "2027-01-01", province_id: 2, location: "Súdwest", name: "Loop" }),
    row({ id: "later", event_distances: [{ distance: "10k", sort_order: 0 }] }),
  ];
  const ids = (filters: object) =>
    searchMcpEvents(rows, filters, "2027-01-01").rows.map((r) => r.id);

  it("defaults to events from today", () => expect(ids({})).toEqual(["today", "later"]));
  it("includes past events when asked", () =>
    expect(ids({ van: "2026-01-01", tot: "2026-01-01" })).toEqual(["past"]));
  it("treats tot as inclusive", () => expect(ids({ tot: "2027-01-01" })).toEqual(["today"]));
  it("filters by province", () => expect(ids({ provincie: "Friesland" })).toEqual(["today"]));
  it("filters by distance", () => expect(ids({ afstand: "10k" })).toEqual(["later"]));
  it("ignores accents in the search term", () => expect(ids({ zoekterm: "sudwest" })).toEqual(["today"]));
  it("reports the full total when results are limited", () => {
    const result = searchMcpEvents(rows, { maximum: 1 }, "2027-01-01");
    expect(result.totaal).toBe(2);
    expect(result.rows).toHaveLength(1);
  });
});

describe("toMcpEvent", () => {
  it("returns only the public fields", () => {
    const dirty = { ...row(), created_by: "user-1" } as Row;
    expect(toMcpEvent(dirty, "https://app.example/")).toEqual({
      id, naam: "Marathon Assen", datum: "2027-04-10", plaats: "Assen",
      provincie: "Drenthe", afstanden: ["half_marathon", "marathon"],
      website: "https://assen.example", inschrijflink: null,
      inschrijving_opent: null, inschrijving_sluit: "2027-04-01",
      pagina: `https://app.example/events/${id}`,
    });
  });
  it("drops unsafe links", () =>
    expect(toMcpEvent(row({ event_url: "javascript:alert(1)" }), "").website).toBeNull());
  it("removes hidden characters and caps the length", () => {
    expect(cleanText("Run\u200B\u202E\n\nnu")).toBe("Run nu");
    expect(cleanText("a".repeat(500))).toHaveLength(200);
  });
});

it("uses the Dutch date around midnight", () =>
  expect(getDutchToday(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01"));

describe("tools", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const query: any = { select: mocks.select, order: () => query, range: mocks.range };
    mocks.select.mockReturnValue(query);
    mocks.createClient.mockReturnValue({ from: () => query });
    mocks.range.mockResolvedValue({ data: [row()], error: null });
  });

  it("never requests the creator and uses the anon key", async () => {
    await search({ van: "2027-01-01" });
    expect(mocks.select.mock.calls[0]![0]).not.toMatch(/created_by|\*/);
    expect(mocks.createClient.mock.calls[0]!.slice(0, 2)).toEqual(["https://database.example", "anon-key"]);
  });
  it("reads past the page limit of the database", async () => {
    mocks.range.mockResolvedValueOnce({ data: Array(1000).fill(row()), error: null });
    expect(await fetchMcpEvents("u", "k")).toHaveLength(1001);
    expect(mocks.range).toHaveBeenLastCalledWith(1000, 1999);
  });
  it("returns search results", async () => {
    const result = await search({ van: "2027-01-01" });
    expect(result.structuredContent).toMatchObject({ totaal: 1, getoond: 1 });
    expect(JSON.parse(result.content[0]!.text)).toEqual(result.structuredContent);
  });
  it("rejects a reversed period", async () => {
    expect((await search({ van: "2027-02-01", tot: "2027-01-01" })).isError).toBe(true);
    expect((await search({ tot: "2020-01-01" })).isError).toBe(true);
  });
  it("finds one event, also with an upper-case id", async () => {
    expect((await get(id.toUpperCase())).structuredContent.evenement.id).toBe(id);
    expect((await get("00000000-0000-4000-8000-000000000000")).isError).toBe(true);
  });
  it("hides database errors from the caller", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.range.mockResolvedValue({ data: null, error: new Error("secret detail") });
    for (const result of [await search({}), await get(id)]) {
      expect(result.isError).toBe(true);
      expect(result.content[0]!.text).not.toContain("secret");
    }
    log.mockRestore();
  });
});
