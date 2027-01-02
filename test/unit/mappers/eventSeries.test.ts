import { describe, expect, it } from "vitest";
import { mapEventEditions } from "~/mappers/eventSeries";

const editions = [
  { id: "b", name: "Voorbeeldloop 2026", event_date: "2026-04-05" },
  { id: "a", name: "Voorbeeldloop 2025", event_date: "2025-04-06" },
];

describe("mapEventEditions", () => {
  it("adds the runner's own result per edition", () => {
    const mapped = mapEventEditions(editions, [
      { event_id: "a", status: "completed", finish_time_seconds: 3125 },
    ]);

    expect(mapped).toEqual([
      {
        id: "b",
        name: "Voorbeeldloop 2026",
        eventDate: "2026-04-05",
        participationStatus: null,
        finishTimeSeconds: null,
      },
      {
        id: "a",
        name: "Voorbeeldloop 2025",
        eventDate: "2025-04-06",
        participationStatus: "completed",
        finishTimeSeconds: 3125,
      },
    ]);
  });

  it("shows a finish time only for a completed edition", () => {
    const [mapped] = mapEventEditions(editions, [
      { event_id: "b", status: "dnf", finish_time_seconds: 3125 },
    ]);
    expect(mapped!.participationStatus).toBe("dnf");
    expect(mapped!.finishTimeSeconds).toBeNull();
  });
});
