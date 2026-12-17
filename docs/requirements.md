# DBD Pick & Ban

Working specification after five rounds of product decisions. The name is provisional. The last section lists open decisions. This document describes the intended product, with implementation and load testing still ahead.

## Purpose

Two teams draft the killers, maps and starting sides for an entire series before gameplay. Tournament organizers and practice teams can use the service without registering. Staff can supervise a room, and teams can also draft without staff present.

Each participant chooses English or Japanese independently. A participant can change language without changing the rules or what other people see.

## Create and share

1. Create a standalone room or start from a reusable ruleset. Choose the Simple preset for alternating bans followed by picks, or Custom for a blank sequence.
2. Name the room and both teams. Configure the killer pool, set count, maps, draft sequence, start mode and optional timer. Review the preview and resolve validation errors.
3. Share a dedicated invitation for each team by default. Alternatively, share one participant link and let entrants choose a team. Staff always use a separate private link.
4. Each entrant supplies a display name. A team can have multiple members and one active captain. Members explicitly claim the captain role. Captains can transfer it and staff can reassign it.
5. Both captains confirm readiness. Start automatically by default or wait for staff to start, according to the room setting. Editing the rules before the start clears both ready indicators. Lock the rules at the start.

Limit each room to 16 participants. Live access is limited to the two teams and staff. There is no public spectator mode, OBS overlay or in-room chat.

Save reusable rulesets and killer pools locally in the browser, through server-side secret management links, or as exportable and importable JSON. A room uses a copy of its configuration. Editing a template must leave existing rooms unchanged.

## Ruleset editor

Use a single page with section navigation, an editable step list, real-time validation and a preview showing who acts when, how many killers remain and how many sets the sequence produces.

- Select individual killers from the full roster, select all or deselect all. Support saved pools. There are no tiers or group restrictions.
- Enter the number of sets explicitly. Check that the sequence produces exactly that number. Block impossible steps, exhausted pools and unresolved turn or map assignments.
- Support public, sequential bans and picks, random bans, selection of the last remaining killer, coin tosses, order choices, private simultaneous preference submissions for rights, map selection and starting-side selection.
- Once picked or banned, a killer cannot be used again in the draft. Exclude random killer picks, protection, simultaneous hidden killer picks and simultaneous hidden killer bans.
- Configure a fixed map, a choice by the picking team, a choice by its opponent, or a map veto. Schedule map selection immediately after a killer is determined or after all killers are determined.
- Complete every draft step before gameplay. No step depends on a match result.

## Live room

Keep the current phase, acting team, next actions, team members, captain and connection status, remaining killers, confirmed bans and picks, maps, starting sides and optional timer in view. Put full history and rules in expandable panels. Only staff see staff controls.

### Taking a turn

1. The acting captain selects a candidate. Only that team sees the tentative selection. The captain can change it before committing.
2. A separate button confirms the action. Show the action and target clearly before confirmation.
3. Validate the action on the server, save it, reveal the public result and advance to the next step. When a team acts twice in a row, require a fresh selection for the second action.
4. A countdown may warn participants. Reaching zero leaves the action pending. Never skip the turn or choose on the team's behalf because time elapsed.

### Recovery and intervention

- Reconnect automatically and restore the participant's identity after reload. Show connection status, recover the current committed state and pause the timer if the active captain disconnects.
- Allow a teammate to claim captaincy after a configurable grace period. Staff can transfer it immediately. A returning former captain must respect the current assignment.
- Either captain can request an undo. The opposing captain must approve. Staff can undo directly. Ordinary undo preserves random outcomes and cannot erase information already revealed.
- Staff can start, pause, resume, act on behalf of a team, override a provisional result, restart before finalization, remove participants, transfer captaincy, regenerate invitations or simply observe. Record interventions in the history.
- Require explicit confirmation before finalization. Completed results are immutable, including for staff.

## Design principles

Use neutral branding. Give organizers a restrained, information-dense editor and participants a competitive live view with clear team colors. Keep status readable through text or icons as well as color.

- Use a symmetrical desktop layout with a team on each side, the killer pool in the center and an action sequence showing past, current and upcoming turns.
- Target a live view without page scrolling at 1366×768 and 1920×1080. Keep all actions usable on mobile, including confirmation and staff controls.
- Show portraits and localized names together. Support localized alphabetical sorting and search by name or alias. Keep unavailable killers in place, dimmed and marked as picked or banned. Show which team committed each action.
- Use subtle confirmation transitions, a brief coin toss reveal, optional notification sounds, turn and timer warnings, a turn indicator in the tab title and reduced-motion support.

## Results and retention

Generate a separate, unguessable read-only link with search indexing disabled. Show the room and team names, completion time, ordered sets with killer, map and starting side, chronological public action history, coin toss results, ruleset summary and expiration date. Include a copy-as-text action.

Omit participant display names, invitation and management links, tentative choices and unrevealed preferences from shared results and copied text. Keep the result readable independently after the live room expires.

| Resource | Fixed lifetime |
| --- | --- |
| Unstarted room | 24 hours from creation |
| In-progress room | 24 hours since last activity |
| Completed room | 7 days from completion |
| Shared result | 30 days from completion |
| Server-side ruleset or killer pool | 180 days since last use |
| Browser-local configuration | Until deleted or browser data is cleared |

## Service and technical design

Prefer Cloudflare's free tier and accept modest paid usage when justified. Anyone can create rooms, subject to rate limits and automated abuse protection. Use Turnstile where appropriate. Protect a minimal service administrator console with Cloudflare Access. Keep service administration separate from room staff permissions.

| Component | Agreed technology and responsibility |
| --- | --- |
| Web client | React, Vite, Tailwind CSS and TypeScript |
| API | Cloudflare Workers, Hono and Zod for input validation |
| Draft logic | Shared TypeScript rules engine independent of React and Cloudflare for validation, preview, simulation and live decisions |
| Room | One Durable Object per room, SQLite for durable state and WebSockets for live updates |
| Saved configurations | Cloudflare D1 |
| Web and roster assets | Workers Static Assets |
| Testing | Vitest for unit and integration tests, Playwright for browser tests |
| Deployment | Wrangler and GitHub Actions |

Synchronize canonical slugs, localized names, aliases, portraits and map assets from `dbd-assets` during development or CI. Serve them independently. Snapshot the relevant roster version when creating a room and retain required assets for the life of its result.

### Verification targets

- Exercise 100 concurrent rooms with up to 16 participants each. Target propagation within 500 ms under normal conditions. Measure latency and cost before deciding on a paid plan.
- Use server timestamps for timers. Race two submissions for one turn and retry a confirmed action. Exactly one action should be committed.
- Restart the room process and reconnect participants. Accepted actions and the current turn must survive. A temporary connection loss must leave the draft recoverable.
- Verify each role's actual network payloads during selection, preference submission, reconnect and undo. Never send hidden information to unauthorized clients.
- Test expiration independently for rooms, results and saved configurations. A result must remain usable after its room expires.

## Open decisions

1. How the editor assigns the first team in each phase and resolves conflicting blind preferences.
2. How to attribute the last remaining killer and decide which team starts on killer.
3. How eligible maps, repeat maps and veto order work across sets.
4. Who confirms completion in staffed and self-service rooms.
5. Operational defaults including captain recovery time, staff counting toward the participant limit and the minimal service administrator controls.
