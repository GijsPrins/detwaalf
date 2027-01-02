# Twaalf Provincies — Database Schema
**twaalfprovincies.run**

```mermaid
erDiagram
  profiles {
    uuid id PK
    text display_name
    text avatar_url
    boolean is_public
    timestamptz created_at
    timestamptz updated_at
  }
  app_roles {
    text role PK
    text description
  }
  profile_roles {
    uuid profile_id PK_FK
    text role PK_FK
    timestamptz granted_at
  }
  provinces {
    smallint id PK
    text name
    text slug
  }
  medal_thresholds {
    text medal PK
    numeric min_distance_km
    smallint display_order
  }
  events {
    uuid id PK
    text name
    date event_date
    text location
    smallint province_id FK
    text event_url
    text registration_url
    date registration_opens
    date registration_deadline
    uuid created_by FK
    timestamptz created_at
    timestamptz updated_at
  }
  event_distances {
    uuid id PK
    uuid event_id FK
    text distance
    text distance_category
    integer distance_meters
    text medal_category
    smallint sort_order
    timestamptz created_at
  }
  event_participations {
    uuid id PK
    uuid event_id FK
    uuid event_distance_id FK
    uuid user_id FK
    text status
    integer finish_time_seconds
    text timing_url
    text notes
    timestamptz created_at
    timestamptz updated_at
  }
  contact_messages {
    uuid id PK
    uuid user_id FK
    text email
    text type
    text message
    timestamptz created_at
    timestamptz read_at
    timestamptz last_viewed_at
    timestamptz user_archived_at
    timestamptz admin_archived_at
  }
  contact_message_replies {
    uuid id PK
    uuid contact_message_id FK
    uuid author_id FK
    text body
    timestamptz created_at
  }

  profiles ||--o{ profile_roles : "has"
  app_roles ||--o{ profile_roles : "assigned via"
  profiles ||--o{ events : "creates"
  profiles ||--o{ event_participations : "tracks"
  provinces ||--o{ events : "hosts"
  events ||--o{ event_distances : "offers"
  events ||--o{ event_participations : "has"
  event_distances ||--o{ event_participations : "selected for"
  profiles ||--o{ contact_messages : "sends"
  contact_messages ||--o{ contact_message_replies : "has"
  profiles ||--o{ contact_message_replies : "authors"
```

---

## Notes

- `medal_thresholds` / `get_medal(distance_km)` is legacy schema and is not used by the current event-distance flow
- `profile_roles` is a join table with a composite primary key `(profile_id, role)`. Clients cannot select it; role checks go through `has_role(role_name)`
- `profiles` are readable when `is_public` or owned by the reader; `event_participations` only by their owner. Public profile results go through `get_public_profile_participations`
- `events.event_url`, `events.registration_url` and `event_participations.timing_url` must pass `is_safe_http_url()`: empty, or an http(s) link with a host and without credentials, whitespace or control characters. The frontend mirrors this in `app/utils/httpUrl.ts` and hides unsafe stored links
- Before a profile is deleted (including the cascade from deleting an Auth user), `private.transfer_events_before_profile_deletion()` transfers its events to the recipient in `private.event_ownership_settings`. Event distances and other users' participations remain intact; the deleted user's own participations still cascade away.
- The recipient is configured separately per environment by a database administrator. The private settings table has RLS enabled and no client access. Its single row contains `singleton = true` and `fallback_profile_id`, referencing an existing profile. Account identifiers belong in private ops documentation, not migrations. Configure a different recipient before deleting the fallback account. Deleting an event creator without a configured recipient fails atomically; deleting a user without events does not require configuration.
- Run `pnpm test:db` for the isolated PGlite database regression tests covering account deletion, ownership transfer, preservation of other users' data, and client access restrictions. These tests do not connect to Supabase.
- `event_participations` has a unique constraint on `(event_id, user_id)` — one record per user per event
- `event_participations.event_distance_id` stores the specific distance selected for an event participation
- `finish_time_seconds` is an integer (seconds) — format to `h:mm:ss` in the frontend
- `status` enum values: `interested`, `signed_up`, `completed`, `dns`, `dnf`, `cancelled`
- `distance_category` enum values: `10k`, `half`, `marathon`
- `event_distance` enum values: `10k`, `quarter_marathon`, `15k`, `10_miles`, `half_marathon`, `30k`, `marathon`
- `event_distances.distance_meters` stores the exact length in meters; the event-write RPCs and `enforce_event_distance_category` trigger derive it from `event_distance`
- `event_distances.distance_category` is retained for existing reads and constrained to match the generated `medal_category`
- `get_event_cancellation_signals()` returns cancellation counts only for events the authenticated user already has an `interested` or `signed_up` participation for; it does not expose other users' notes
- `contact_messages` stores authenticated user support/contact requests; admins can read and mark them as read, and users can read their own message threads. `last_viewed_at` tracks when the user last opened their message overview so new replies can be highlighted. `user_archived_at` and `admin_archived_at` hide threads from the regular user and admin lists without deleting the underlying record.
  Personal message queries and view updates explicitly filter by the authenticated user's `user_id`, including for admins who can read all threads through RLS. The user-menu notification follows its destination: admins see unread, non-archived admin messages; other users see unread replies in their own non-archived threads.
  `private.set_contact_message_email()` overwrites the sender email with the account's Auth email on every signed-in insert and rejects inserts for another user, so direct Data API writes cannot spoof the sender.
- `event_series_members` groups the yearly editions of one event: one row per event with a shared `series_id`. An event without a row stands on its own. There is no parent series table; a series is just the set of rows with the same `series_id`. Rows are publicly readable, like events, and clients have no write access. Membership is kept out of the `events` table on purpose: owners may update their own event rows and must not be able to attach an event to an arbitrary series
- Series are written only through security-definer functions: `create_event_edition(source_event_id, ...)` lets any signed-in user add a new event that joins the source event's series (the new event is theirs, as with `create_event_with_distances`); `link_events(event_ids)` and `unlink_event(event_id)` require the `admin` or `event_manager` role. Unlinking the second-to-last member dissolves the series
- `event_edition_dismissals` stores pairs of events an event manager rejected as editions of each other (`event_id < other_event_id`), so link suggestions do not return on another device. Only admins and event managers can read it; `dismiss_event_edition_suggestion(event_ids, other_event_ids)` writes it
- `contact_message_replies` stores in-app admin replies to contact messages. Admins can create replies; the original message owner can read replies to their own messages.
- Deleting an Auth user preserves their contact threads and replies. `private.detach_contact_messages_before_user_deletion()` clears `contact_messages.user_id` and replaces the stored email with `<verwijderde gebruiker>` before deletion. Both the sender foreign key and reply author foreign key use `ON DELETE SET NULL`; `author_id` is nullable for deleted administrators. A check constraint prevents detached messages from retaining an email address. Existing RLS keeps detached threads visible only to admins. Message/reply bodies and archive state remain unchanged; identifying information in free text and external email copies require separate review during an erasure request.
