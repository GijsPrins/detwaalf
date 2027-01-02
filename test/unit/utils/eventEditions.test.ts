import { describe, expect, it } from "vitest";
import {
  findEditionSuggestions,
  getOtherEditions,
  isLatestEdition,
  isLikelyEditionPair,
  listEventsAwaitingNextEdition,
  pickNextEditionDate,
  stripEditionMarkers,
} from "~/utils/eventEditions";

function event(
  id: string,
  name: string,
  eventDate: string,
  overrides: { province_id?: number; event_url?: string | null } = {},
) {
  return {
    id,
    name,
    event_date: eventDate,
    province_id: 1,
    event_url: null,
    ...overrides,
  };
}

const loop2025 = event("a", "44e Voorbeeldloop 2025", "2025-04-06", {
  event_url: "https://www.voorbeeldloop.nl/",
});
const loop2026 = event("b", "Voorbeeldloop 2026", "2026-04-05", {
  event_url: "https://voorbeeldloop.nl/inschrijven",
});
const loop2027 = event("c", "Voorbeeldloop", "2027-04-04");
const otherRun = event("d", "Dijkenloop", "2026-06-01");

describe("stripEditionMarkers", () => {
  it("removes years, ordinals and the word editie", () => {
    expect(stripEditionMarkers("44e Voorbeeldloop 2025")).toBe("Voorbeeldloop");
    expect(stripEditionMarkers("Voorbeeldloop 12de editie")).toBe("Voorbeeldloop");
  });

  it("keeps distances in the name", () => {
    expect(stripEditionMarkers("10 van Voorbeeld")).toBe("10 van Voorbeeld");
  });
});

describe("isLikelyEditionPair", () => {
  it("matches the same event in different years", () => {
    expect(isLikelyEditionPair(loop2025, loop2026)).toBe(true);
    expect(isLikelyEditionPair(loop2026, loop2027)).toBe(true);
  });

  it("never matches events in the same year or another province", () => {
    const sameYear = event("e", "Voorbeeldloop najaar", "2026-10-01");
    const elsewhere = event("f", "Voorbeeldloop", "2027-04-04", { province_id: 2 });
    expect(isLikelyEditionPair(loop2026, sameYear)).toBe(false);
    expect(isLikelyEditionPair(loop2026, elsewhere)).toBe(false);
  });

  it("needs a closer name match without a shared website", () => {
    const halfA = event("g", "Halve Marathon Voorbeeld", "2025-03-01");
    const halfB = event("h", "Halve Marathon Elders", "2026-03-01");
    expect(isLikelyEditionPair(halfA, halfB)).toBe(false);

    const site = { event_url: "https://organisator.nl" };
    expect(
      isLikelyEditionPair({ ...halfA, ...site }, { ...halfB, ...site }),
    ).toBe(true);
  });

  it("ignores sites that host many unrelated events", () => {
    const shared = { event_url: "https://www.facebook.com/events/1" };
    const halfA = event("g", "Halve Marathon Voorbeeld", "2025-03-01", shared);
    const halfB = event("h", "Halve Marathon Elders", "2026-03-01", shared);
    expect(isLikelyEditionPair(halfA, halfB)).toBe(false);
  });
});

describe("getOtherEditions and isLatestEdition", () => {
  const events = [loop2025, loop2026, loop2027, otherRun];
  const members = [
    { event_id: "a", series_id: "s1" },
    { event_id: "b", series_id: "s1" },
    { event_id: "c", series_id: "s1" },
  ];

  it("lists the other editions newest first", () => {
    expect(getOtherEditions("b", events, members).map((item) => item.id)).toEqual(["c", "a"]);
  });

  it("returns nothing for an event without a series", () => {
    expect(getOtherEditions("d", events, members)).toEqual([]);
    expect(isLatestEdition(otherRun, events, members)).toBe(true);
  });

  it("knows which edition is the latest", () => {
    expect(isLatestEdition(loop2027, events, members)).toBe(true);
    expect(isLatestEdition(loop2026, events, members)).toBe(false);
  });
});

describe("findEditionSuggestions", () => {
  it("suggests unlinked editions, oldest side first", () => {
    const suggestions = findEditionSuggestions([loop2026, otherRun, loop2025], [], []);
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]!.groups.map((group) => group.map((item) => item.id))).toEqual([
      ["a"],
      ["b"],
    ]);
  });

  it("suggests adding a loose event to an existing series as one proposal", () => {
    const members = [
      { event_id: "a", series_id: "s1" },
      { event_id: "b", series_id: "s1" },
    ];
    const suggestions = findEditionSuggestions([loop2025, loop2026, loop2027], members, []);
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]!.groups.map((group) => group.map((item) => item.id))).toEqual([
      ["a", "b"],
      ["c"],
    ]);
  });

  it("suggests nothing for editions that are already linked", () => {
    const members = [
      { event_id: "a", series_id: "s1" },
      { event_id: "b", series_id: "s1" },
    ];
    expect(findEditionSuggestions([loop2025, loop2026], members, [])).toEqual([]);
  });

  it("leaves out dismissed pairs, whichever way round they were stored", () => {
    const dismissals = [{ event_id: "b", other_event_id: "a" }];
    expect(findEditionSuggestions([loop2025, loop2026], [], dismissals)).toEqual([]);
  });

  it("does not merge two series that both have an edition in the same year", () => {
    const rival2026 = event("r", "Voorbeeldloop", "2026-09-01");
    const members = [
      { event_id: "a", series_id: "s1" },
      { event_id: "b", series_id: "s1" },
      { event_id: "r", series_id: "s2" },
      { event_id: "c", series_id: "s2" },
    ];
    expect(
      findEditionSuggestions([loop2025, loop2026, rival2026, loop2027], members, []),
    ).toEqual([]);
  });
});

describe("listEventsAwaitingNextEdition", () => {
  const members = [
    { event_id: "a", series_id: "s1" },
    { event_id: "b", series_id: "s1" },
  ];

  it("lists recent past events without a later edition, oldest first", () => {
    const awaiting = listEventsAwaitingNextEdition(
      [otherRun, loop2025, loop2026],
      members,
      "2026-12-01",
    );
    expect(awaiting.map((item) => item.id)).toEqual(["b", "d"]);
  });

  it("skips upcoming events and events from more than two years ago", () => {
    const old = event("o", "Gestopte Loop", "2024-01-01");
    const awaiting = listEventsAwaitingNextEdition([old, loop2027], [], "2026-12-01");
    expect(awaiting).toEqual([]);
  });

  it("drops an event once its next edition exists", () => {
    const withNext = [...members, { event_id: "c", series_id: "s1" }];
    const awaiting = listEventsAwaitingNextEdition(
      [loop2025, loop2026, loop2027],
      withNext,
      "2026-12-01",
    );
    expect(awaiting).toEqual([]);
  });
});

describe("pickNextEditionDate", () => {
  it("takes the first date after the previous edition", () => {
    expect(pickNextEditionDate(["2027-04-04", "2027-03-01"], "2026-04-05")).toBe("2027-04-04");
  });

  it("ignores dates of the previous edition itself", () => {
    expect(pickNextEditionDate(["2026-04-05"], "2026-04-05")).toBeNull();
    expect(pickNextEditionDate([], "2026-04-05")).toBeNull();
  });
});
