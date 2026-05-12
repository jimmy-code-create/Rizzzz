# Rizz — Your Vibe, Amplified

A full-featured social media app with posts, stories, reels, DMs, group chats, Discord-style servers, badges, leaderboards, and more.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080)
- `pnpm --filter @workspace/nexus run dev` — run the frontend (port 18245)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string, `SESSION_SECRET` — session secret

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Frontend: React + Vite (artifact: `nexus`, preview path `/`)
- API: Express 5 (artifact: `api-server`, paths `/api`)
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec at `lib/api-spec/openapi.yaml`)
- Build: esbuild (CJS bundle)

## Where things live

- `lib/api-spec/openapi.yaml` — single source of truth for all API contracts
- `lib/api-client-react/src/generated/` — generated React Query hooks (do not edit)
- `lib/api-zod/src/generated/` — generated Zod schemas (do not edit)
- `lib/db/src/schema/index.ts` — Drizzle ORM DB schema
- `artifacts/nexus/src/` — React frontend
  - `pages/` — all app pages (feed, profile, dms, servers, reels, stories, etc.)
  - `components/` — shared UI components
  - `hooks/` — custom hooks (use-auth, use-realtime, use-presence, etc.)
- `artifacts/api-server/src/routes/` — Express route handlers

## Architecture decisions

- Contract-first API: OpenAPI spec → codegen → typed hooks. Never write API hooks by hand.
- Session-based auth via `express-session` with PostgreSQL backing
- Real-time via Server-Sent Events (SSE) in `/api/events` endpoint
- File uploads (images, videos, audio) stored locally under `uploads/`, served at `/api/uploads/`
- 25MB upload limit enforced on both client and server

## Product

- **Feed**: Home feed of posts from followed users + discover
- **Stories**: 24-hour ephemeral content with music support and reel remix-to-story
- **Reels**: Short video feed with likes, comments, remix
- **DMs**: 1:1 and group messaging with typing indicators, reactions, file sharing, voice/video calls
- **Servers**: Discord-style community servers with text/voice channels
- **Badges**: Collectible badges with custom images, rarity, and leaderboard
- **Notifications**: Real-time push notifications for likes, follows, comments
- **Admin**: User management, ban, badge assignment, custom badge image upload

## User preferences

- Upload limit: 25MB (not 500MB)
- All API hooks generated via Orval from `lib/api-spec/openapi.yaml` — always run codegen after spec changes
- Always run `pnpm run typecheck:libs` before `pnpm --filter @workspace/api-server run typecheck` to ensure DB types are fresh

## Gotchas

- After editing `lib/db/src/schema/index.ts`: run `pnpm --filter @workspace/db run push` then `pnpm run typecheck:libs`
- After editing `lib/api-spec/openapi.yaml`: run `pnpm --filter @workspace/api-spec run codegen`
- The `callSignalingTable` and `iceCandidatesTable` are in the schema for WebRTC call signaling
- `Notification.isRead` (not `read`), `Notification.actor` (full object, not just `actorId`)
- DM/group send mutations: use `{ id: conversationId, data: ... }` not `{ conversationId, data: ... }`

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
