# McLoud Jobs

Job management for McLoud Construction: leads, estimates, projects, billing, and the customer and subcontractor portals. Next.js 14, Supabase, Vercel, Stripe.

| Folder | What is in it |
|---|---|
| `app/` | Pages and API routes |
| `components/` | Interface pieces |
| `lib/` | Logic shared by pages and routes |
| `public/` | Static files and the floor plan tool |
| `database/` | Migrations, rollbacks and checks. See `database/README.md` |
| `docs/` | Setup and integration notes |
| `scripts/` | Link checks that run before every build |
| `tests/` | `npm test` |

## Run it

```
cp env.local.example .env.local   # fill in the values
npm install
npm run dev
```

Before pushing: `npm test` and `npm run build`.
