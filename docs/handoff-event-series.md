# Handoff: event series migration and generated types

The event series feature (yearly editions) was built in a cloud session that
has no access to the Supabase projects. Two steps are left for an agent that
runs locally with the Supabase CLI linked to staging. Delete this file in the
last step.

## What is already done

- Migration `supabase/migrations/20270102120000_event_series.sql`, not applied anywhere yet.
- App code, unit tests (`pnpm test`) and isolated database tests (`pnpm test:db`); both pass without a Supabase connection.
- `test/e2e/event-edition.spec.ts`, which was not run: it needs the migration on the database the E2E run points at, and fails until then.

## Steps

1. Start staging (`detwaalf-ops/scripts/start-staging.ps1`) and check out this branch.
2. Confirm the CLI targets staging, as described in `docs/environments.md`:

   ```bash
   cat supabase/.temp/project-ref
   supabase db push --dry-run
   ```

   The dry run must list only `20270102120000_event_series.sql`. Stop if it lists anything else or if the project ref is not staging.
3. Apply the migration to staging:

   ```bash
   supabase db push
   ```

4. Regenerate the types:

   ```bash
   npx supabase gen types typescript --linked > app/types/database.types.ts
   ```

   The diff should only add the tables `event_series_members` and `event_edition_dismissals` and the functions `create_event_edition`, `link_events`, `unlink_event` and `dismiss_event_edition_suggestion`. If it shows other changes, staging has drifted from the committed types; report that instead of committing it.
5. Optional cleanup now that the types exist: in `app/queries/eventSeries.ts`, drop the `UntypedTable` / `UntypedFunction` casts. The older RPC calls in `app/queries/events.ts` use the same kind of cast, so leaving them is consistent too.
6. Verify:

   ```bash
   pnpm test
   pnpm test:db
   pnpm build
   pnpm test:e2e
   ```

7. Check by hand on staging, signed in as an admin:
   - `/admin/series` loads and shows link suggestions for events that exist in more than one year. "Koppelen" links them; "Geen editie" makes the suggestion disappear and stay away after a reload in another browser.
   - A linked event shows the "Edities" block with the other years; "Ontkoppelen" removes it from the series.
   - On a past event without a later edition, "Nieuwe editie toevoegen" opens the pre-filled form; for an event with a working website the date is filled from the site. After saving, the new event lists the previous edition.
   - Signed in as a regular user: the "Edities" block and "Nieuwe editie toevoegen" work, there is no "Ontkoppelen", and `/admin/series` is not accessible.
8. Delete this file, commit the regenerated types (and the optional cleanup) on this branch and push.

## Production

The migration must be applied to production before this branch is deployed
there. Without it the app keeps working, but the "Edities" block stays hidden,
`/admin/series` shows a load error and saving a new edition fails. The user
applies production migrations and merges the pull request themselves.
