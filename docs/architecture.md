# Architecture

This document describes the project structure and major technical decisions.

## Stack
- Nuxt 4
- Vue 3
- Supabase
- pnpm

## Structure
- Shared UI components live in /components
- Reusable Vue logic lives in /composables
- Supabase-related files live in /supabase
- Tests live in /test

## Principles
- Keep user-facing flows fast and mobile-first
- Prefer small focused components
- Prefer composables for shared state and behavior
- Avoid large dependencies unless they clearly reduce complexity

## MCP server
`/mcp` lets AI assistants search the event calendar. It runs inside the Nuxt server via `@nuxtjs/mcp-toolkit`.

- Tools live in `server/mcp/tools/`; shared query, filter and output code lives in `server/utils/mcpEvents.ts`
- Public and read-only: it uses the anon key, and may only return data that anonymous visitors can already see
- Columns are selected by name; never use `*`, because `created_by` must not be exposed
- Event text is user input: it is stripped of hidden characters and shortened before it is returned
- All calls share one event list that is cached for 5 minutes, so a new event can take that long to appear
- Rate limit: 300 requests per minute per client address, counted in memory per running instance. The address is the last `X-Forwarded-For` entry, so the hosting proxy must append it

To try it in Claude, add `https://twaalfprovincies.run/mcp` as a custom connector without authentication.
