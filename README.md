# RYVV Mobility Platform

**Safer Rides. Bigger Dreams. One App.**

Monorepo for the RYVV multi-service mobility platform (starting with **RYVV Ride** in Lagos & Abuja, architected to scale to **Delivery**, **Flights**, and **Logistics**).

## Workspace Structure

```text
ryvv/
├── apps/
│   ├── api/            # Fastify REST API + Socket.IO Realtime + BullMQ Workers
│   ├── admin/          # Next.js Ops & KYC Dashboard
│   ├── web/            # Next.js Public Marketing & Live Trip-Share Site
│   ├── mobile-rider/   # Expo (React Native) Rider App (iOS & Android)
│   └── mobile-driver/  # Expo (React Native) Driver App (iOS & Android, Background GPS)
└── packages/
    ├── shared/         # Trip Finite State Machine, Zod Schemas, Socket Contracts, Fare Math
    ├── db/             # Drizzle ORM + PostgreSQL/PostGIS Schema & Migrations
    ├── ui-tokens/      # Swappable RYVV Brand Design Tokens (Web + Native)
    └── mobile-core/    # Shared Mobile API/Socket Client, Offline Sync & Map Helpers
```

## Quick Start

```bash
# 1. Copy environment variables
cp .env.example .env

# 2. Install dependencies
pnpm install

# 3. Start local PostgreSQL (PostGIS) & Redis
pnpm infra:up

# 4. Run typecheck, unit tests & build
pnpm typecheck
pnpm test
pnpm build
```
