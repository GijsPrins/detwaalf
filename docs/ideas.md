# Twaalf Provincies — Ideas & Backlog
**twaalfprovincies.run**

Priority labels: **Must** = required before public release, **Should** = high value, **Could** = nice to have.

---

## Pre-release requirements

These must be completed before the app is opened to the public.

| Feature | Description | Priority |
|---|---|---|
| Security review | Audit RLS policies, auth flows, exposed secrets, input validation, XSS/injection risks | **Must** |
| GDPR compliance | Privacy policy, right to erasure (account + all data), cookie notice if needed | **Must** |
| ~~Email verification~~ | ~~Require email verification before a user can log any data~~ | Done — Supabase Auth enforces verification; global middleware handles the UX redirect |
| ~~Onboarding page~~ | ~~Explain the challenge rules, distances, medal tiers, how the app works~~ | Done |
| ~~Error monitoring~~ | ~~Set up Sentry or similar for frontend errors; review Supabase rate limits~~ | ~~Should~~ — skipped; small invite-only audience, prefer not to add a paid service |
| Unit + E2E tests | Vitest for logic/composables, Playwright for critical flows (login, add event, map view) | **Should** |

---

## User features

| Feature | Description | Priority |
|---|---|---|
| Public registration | Open sign-up flow once product is mature enough for public users | **Should** |
| Event moderation | Optionally add a review state and admin approval queue for user-submitted events | **Could** |
| Profile page | Display name, optional avatar, short bio; user can edit own profile | **Should** |
| Progress sharing | Share progress to social media, e.g. "Ik sta op 7/12 voor zilver!" | **Could** |
| OG / social meta tags | Add per-page Open Graph title, description and image so shared links look good. Default static `og-image.png` is already in place. Next step: per-URL images — e.g. province outline on the event detail page. Simple approach: 12 pre-generated province PNGs as static assets. More powerful: `@nuxtjs/og-image` module for fully dynamic images including event name/date. Candidate pages: event detail, province detail. | **Could** |
| Milestone notifications | Notify on milestones: first province, halfway, track completed. Channel TBD (in-app / email) | **Could** |
| Extra completion info | Log extra context when completing, e.g. running with someone else's bib. Text field + optional proof image | **Could** |

---

## Community features

All require multi-user to be stable and tested first.

| Feature | Description | Priority |
|---|---|---|
| Community map | Per province show % of public profiles with bronze/silver/gold. No names, counts only — privacy-friendly | **Should** |
| Private profiles + share link | Users can set profile to private. Private profiles get a secret UUID share link for sharing manually | **Should** |
| Leaderboard | Overview of who is furthest per track (bronze/silver/gold). Format TBD | **Could** |
| Admin user management | Admin can view, manage and block users | **Should** |

---

## Event discovery

| Feature | Description | Priority |
|---|---|---|
| ~~Upcoming events view~~ | ~~Calendar or list view of upcoming events the user has not yet participated in~~ | Done |
| Per-province suggestions | Show upcoming events per province as suggestions (external links) | **Could** |
| Link editions during bulk intake | When a pasted row looks like a new edition of an existing event, link it on save instead of through the suggestions on `/admin/series` | **Could** |
| Batch date lookup for next editions | On `/admin/series`, read the new date from the organiser's site for every past event without a next edition and queue the results as bulk intake rows | **Could** |
| GPX route display | Add `gpx_path` field (Supabase Storage) to `events` table. On the event detail page, parse the GPX file and render the route on a Leaflet + OSM-tiles map. Province auto-fill via Nominatim already planned. | **Could** |

---

## Integrations

| Feature | Description | Priority |
|---|---|---|
| Strava integration | OAuth token exchange via Supabase Edge Functions + webhook to receive activities as participation suggestions. User confirms match in app. | **Could** |

---

## Future / big bets

These require significant architectural decisions and are not planned for the near term.

| Feature | Description | Priority |
|---|---|---|
| Multi-country support | Add countries beyond the Netherlands. Requires flexible data model: countries table, regions instead of hardcoded provinces. Note: current SVG map library has limited country support — map infrastructure change likely needed (GeoJSON + D3 or Leaflet) | **Could** |
| New medal tiers | Add platinum (50 km+) or other tiers. Already supported: add a row to `medal_thresholds`, no code change needed | **Could** |

---

## Completed

| Feature | Notes |
|---|---|
| i18n (NL) | Implemented via `@nuxtjs/i18n`. Dutch only for now; English will be added in one pass once the app is feature-complete |
| Onboarding page | Step-by-step explanation of the challenge rules, distances, and medal tiers |
| Profile page | Display name and public/private toggle. Further improvements planned (see User features) |
| Public registration | `/register` page is live and functional |
| Upcoming events view | Events list groups upcoming events by date, separated from past events |
| Event list modes | Events page has top-level `Aankomend`, `Afgelopen`, and `Mijn deelnames` views. Past events are directly reachable from onboarding/dashboard flows, and event detail links preserve the originating list view. |
| Yearly editions | Editions of the same event are linked in a series; event pages list them, a new edition is pre-filled from the previous one, and `/admin/series` suggests links |
| GDPR compliance — right to erasure | Handled via the contact form; users can request deletion manually |
