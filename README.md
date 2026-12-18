# Draft by Daylight

Draft by Daylight is a web tool for the Dead by Daylight pick and ban draft. Two teams draft killers, maps and starting sides for a whole series in a live room, with or without staff. No registration is needed. See `docs/requirements.md` for the specification.

## Layout

| Path | Contents |
| --- | --- |
| `packages/core` | Rules engine, schemas, per-viewer projection, protocol types, `roster.json` |
| `apps/worker` | Hono API, `DraftRoom` Durable Object, D1; the admin console Worker (`src/admin`, `wrangler.admin.jsonc`) |
| `apps/web` | React SPA (home, editor, live room, result page) and static roster images |
| `e2e` | Playwright browser tests |
| `scripts` | `sync-roster.mjs` and the load test |

## Develop

```sh
npm install
cp apps/worker/.dev.vars.example apps/worker/.dev.vars
npm run dev
```

The service administrator console runs at http://localhost:5173/api/dev-admin during development (localhost only, with `ADMIN_DEV_NO_ACCESS=1` from `.dev.vars.example`). In production it is a separate Worker behind Cloudflare Access.

npm 12 requires approving install scripts. `package.json` lists `esbuild` and `workerd` under `allowScripts`. Update those versions if the lockfile changes them.

## Test

```sh
npm test            # Vitest: core and worker
npm run typecheck
npm run test:e2e    # Playwright
```

## Roster

Killer and map names, aliases and images come from [shenapse/dbd-assets](https://github.com/shenapse/dbd-assets).

```sh
npm run sync:roster                      # latest main
npm run sync:roster -- <ref>             # a branch, tag or commit
npm run sync:roster -- --local <path>    # a local dbd-assets checkout
```

The script writes `packages/core/src/roster.json` and resized WebP files to `apps/web/public/roster/`. File names carry a content hash. Never delete old files: rooms and results keep referencing them. Commit both.

## Deploy

To be filled in at the first deploy:

1. Create the D1 database and put its ID in the Wrangler config.
2. Set the worker secrets `TURNSTILE_SECRET` and `IP_HASH_SALT`.
3. Set the Turnstile site key for the web build.
4. Apply the D1 migrations: `npx wrangler d1 migrations apply pick-ban-dbd --remote` (from `apps/worker`).
5. Deploy the admin console after the main Worker: `npx wrangler deploy -c wrangler.admin.jsonc` (from `apps/worker`). Enable Cloudflare Access on its `workers.dev` address, then set `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` in `wrangler.admin.jsonc` and deploy it again. Until both are set, the console refuses every request.
6. Add the Cloudflare token and account ID to the repository, then add a deploy job to `.github/workflows/ci.yml`.
