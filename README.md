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
npm test            # Vitest: core, worker and web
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

Deployed instance: `https://draft-by-daylight.shena47.workers.dev` (D1 `pick-ban-dbd`). Admin console: `https://draft-by-daylight-admin.shena47.workers.dev` (Cloudflare Access).

```sh
npx wrangler login                                                     # once
(cd apps/worker && npx wrangler d1 migrations apply pick-ban-dbd --remote)
npm run deploy                                                         # build, strip local .dev.vars, deploy the main Worker + assets
(cd apps/worker && npx wrangler deploy -c wrangler.admin.jsonc)        # admin console, after the main Worker
```

- **Deploy config:** `npm run deploy` deploys `apps/web/dist/draft_by_daylight/wrangler.json`, the Worker config the Vite plugin generates from `apps/worker/wrangler.jsonc`. Don't run a bare `wrangler deploy` in `apps/web`.
- **Turnstile:** the production widget "Draft by Daylight" allows `draft-by-daylight.shena47.workers.dev` only. Its site key is `TURNSTILE_SITE_KEY` in `wrangler.jsonc`. Local dev, e2e and Vitest override it with Cloudflare's always-pass test key (`.dev.vars.example`, `vitest.config.ts`). Add any new hostname, such as a custom domain, to the widget.
- **Secrets:** `TURNSTILE_SECRET` (the widget's secret key) and `IP_HASH_SALT` are set on the `draft-by-daylight` Worker and kept across deploys. To change one: `npx wrangler secret put <NAME> --name draft-by-daylight`.
- **D1:** apply new migrations (`apps/worker/migrations`) before deploying code that needs them.
- **Admin console:** until `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` are set in `wrangler.admin.jsonc`, it refuses every request. To enable it: Dashboard → Workers → draft-by-daylight-admin → Settings → Domains & Routes → workers.dev → Enable Cloudflare Access and restrict the policy to the administrators. Then copy the team domain and the application's AUD tag into `vars` and deploy it again.
- **Rate limits:** keep the `ratelimits` `namespace_id` values unique within the account (dbd-tally-obs uses 41001/41002).
- **CI/CD:** `.github/workflows/ci.yml` runs typecheck and tests on every push and PR. `main` is the integration branch and doesn't deploy. Pushes to `release` (or a manual run on `release`) apply D1 migrations, deploy both Workers and smoke-check the live site. To ship, open a PR from `main` into `release`. The deploy needs the repo secret `CLOUDFLARE_API_TOKEN`, a Cloudflare API token from the "Edit Cloudflare Workers" template plus D1 Edit, and the repo variable `CLOUDFLARE_ACCOUNT_ID`.
