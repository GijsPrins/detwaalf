import { nameSimilarity } from "~/utils/eventDuplicates";

// Yearly editions of one event share a series. An event without a membership
// row stands on its own.
export interface EventSeriesMember {
  event_id: string;
  series_id: string;
}

export interface EditionDismissal {
  event_id: string;
  other_event_id: string;
}

interface EditionEvent {
  id: string;
  name: string;
  event_date: string;
  province_id: number;
  event_url?: string | null;
}

export interface EditionSuggestion<T extends EditionEvent> {
  key: string;
  // Two sides that look like the same event: each is a single event or an
  // existing series, oldest edition first.
  groups: [T[], T[]];
}

// Sites that host pages for many unrelated events say nothing about a match.
const SHARED_HOSTS = new Set([
  "facebook.com",
  "instagram.com",
  "inschrijven.nl",
  "uitslagen.nl",
  "atletiekunie.nl",
  "hardlopen.nl",
]);

const NAME_MATCH_WITH_SAME_SITE = 0.5;
const NAME_MATCH_WITHOUT_SITE = 0.8;
// Older events without a successor have most likely stopped.
const AWAITING_EDITION_YEARS_BACK = 2;

function getYear(isoDate: string): string {
  return isoDate.slice(0, 4);
}

function getEventHostname(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const hostname = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    return SHARED_HOSTS.has(hostname) ? null : hostname;
  } catch {
    return null;
  }
}

// "45e Voorbeeldloop 2026" and "Voorbeeldloop 2027" are the same event.
export function stripEditionMarkers(name: string): string {
  return name
    .replace(/\b(?:19|20)\d{2}\b/g, " ")
    .replace(/\b\d+\s?(?:e|de|ste)\b/gi, " ")
    .replace(/\beditie\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isLikelyEditionPair(a: EditionEvent, b: EditionEvent): boolean {
  if (a.id === b.id) return false;
  if (a.province_id !== b.province_id) return false;
  if (getYear(a.event_date) === getYear(b.event_date)) return false;

  const similarity = nameSimilarity(
    stripEditionMarkers(a.name),
    stripEditionMarkers(b.name),
  );
  const hostname = getEventHostname(a.event_url);
  const sameSite = hostname !== null && hostname === getEventHostname(b.event_url);
  return similarity >= (sameSite ? NAME_MATCH_WITH_SAME_SITE : NAME_MATCH_WITHOUT_SITE);
}

function byDate(a: EditionEvent, b: EditionEvent): number {
  return a.event_date.localeCompare(b.event_date);
}

function toSeriesByEventId(members: EventSeriesMember[]): Map<string, string> {
  return new Map(members.map((member) => [member.event_id, member.series_id]));
}

// The other editions of an event, newest first.
export function getOtherEditions<T extends EditionEvent>(
  eventId: string,
  events: T[],
  members: EventSeriesMember[],
): T[] {
  const seriesByEventId = toSeriesByEventId(members);
  const seriesId = seriesByEventId.get(eventId);
  if (!seriesId) return [];

  return events
    .filter((event) => event.id !== eventId && seriesByEventId.get(event.id) === seriesId)
    .sort((a, b) => byDate(b, a));
}

export function isLatestEdition<T extends EditionEvent>(
  event: T,
  events: T[],
  members: EventSeriesMember[],
): boolean {
  return getOtherEditions(event.id, events, members).every(
    (other) => other.event_date <= event.event_date,
  );
}

// Every event belongs to exactly one group: its series, or itself.
function groupBySeries<T extends EditionEvent>(
  events: T[],
  members: EventSeriesMember[],
): Map<string, T[]> {
  const seriesByEventId = toSeriesByEventId(members);
  const groups = new Map<string, T[]>();
  for (const event of events) {
    const key = seriesByEventId.get(event.id) ?? `event:${event.id}`;
    groups.set(key, [...(groups.get(key) ?? []), event]);
  }
  for (const group of groups.values()) group.sort(byDate);
  return groups;
}

function toPairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function shareYear(a: EditionEvent[], b: EditionEvent[]): boolean {
  const years = new Set(a.map((event) => getYear(event.event_date)));
  return b.some((event) => years.has(getYear(event.event_date)));
}

// Events (or whole series) that look like editions of each other but are not
// linked yet, minus the pairs an event manager already rejected.
export function findEditionSuggestions<T extends EditionEvent>(
  events: T[],
  members: EventSeriesMember[],
  dismissals: EditionDismissal[],
): EditionSuggestion<T>[] {
  const dismissed = new Set(
    dismissals.map((pair) => toPairKey(pair.event_id, pair.other_event_id)),
  );
  const groups = [...groupBySeries(events, members).entries()];
  const suggestions: EditionSuggestion<T>[] = [];

  for (const [index, [keyA, groupA]] of groups.entries()) {
    for (const [keyB, groupB] of groups.slice(index + 1)) {
      // Two editions in the same year cannot be the same event.
      if (shareYear(groupA, groupB)) continue;

      const hasOpenMatch = groupA.some((a) =>
        groupB.some(
          (b) => !dismissed.has(toPairKey(a.id, b.id)) && isLikelyEditionPair(a, b),
        ),
      );
      if (!hasOpenMatch) continue;

      const ordered: [T[], T[]] =
        byDate(groupA[0]!, groupB[0]!) <= 0 ? [groupA, groupB] : [groupB, groupA];
      suggestions.push({ key: toPairKey(keyA, keyB), groups: ordered });
    }
  }

  return suggestions.sort((a, b) =>
    a.groups[0][0]!.name.localeCompare(b.groups[0][0]!.name, "nl"),
  );
}

// Recent past events that have no later edition yet, oldest first: those are
// the ones whose next edition is due soonest.
export function listEventsAwaitingNextEdition<T extends EditionEvent>(
  events: T[],
  members: EventSeriesMember[],
  today: string,
): T[] {
  const earliest = `${Number(getYear(today)) - AWAITING_EDITION_YEARS_BACK}${today.slice(4)}`;

  return [...groupBySeries(events, members).values()]
    .map((group) => group[group.length - 1]!)
    .filter((latest) => latest.event_date < today && latest.event_date >= earliest)
    .sort(byDate);
}

// The first date on the organiser's site that lies after the previous edition.
export function pickNextEditionDate(
  dateOptions: string[],
  previousEventDate: string,
): string | null {
  return dateOptions.find((date) => date > previousEventDate) ?? null;
}
