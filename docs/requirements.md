# Draft by Daylight

Working specification. The Decisions section records the choices that were open in the baseline design, and the Releases section splits the work. This document describes the intended product, with implementation and load testing still ahead.

## Purpose

Two teams draft the killers, maps and starting sides for an entire series before gameplay. Tournament organizers and practice teams can use the service without registering. Staff can supervise a room (a staffed room), and teams can also draft without staff present (a self-service room). The creator chooses which when creating the room. There is no deadline: the Community Cup rules are a test case for the editor, not a date.

Each participant chooses English or Japanese independently. A participant can change language without changing the rules or what other people see.

## Create and share

1. Create a room from a template in one click (see Room templates), or set up a standalone room, optionally from a reusable ruleset. Choose the Simple preset for alternating bans followed by picks, or Custom for a blank sequence.
2. Name the room and choose where the side names come from. Configure the killer pool, set count, maps, draft sequence, start mode and optional timer. Review the preview and resolve validation errors.
3. Share a dedicated invitation for each team by default. Alternatively, share one participant link and let entrants choose a team. They can switch teams until the start, while the other team has room. A captain who switches gives up the role and their old team's ready status. Staff always use a separate private link.
4. Each entrant supplies a display name. A team can have multiple members and one active captain. Members explicitly claim the captain role. Captains can transfer it and staff can reassign it. The creator can optionally limit how many members a team may have. A full team accepts nobody else, and lowering the limit removes no one. When a team is limited to one member, whoever joins it becomes its captain automatically. If that member stays disconnected past the captain grace period, a newcomer can join in their place. The absent member leaves the room, and the newcomer becomes captain.
5. Both captains confirm readiness. Start automatically by default or wait for staff to start, according to the room setting. Staff can start before both captains are ready after a warning, and the override is logged. Editing the rules before the start clears both ready indicators. Lock the rules at the start.

Limit each room to 16 team members plus up to 4 staff. Staff do not count toward the 16. Live access is limited to the two teams and staff. There is no public spectator mode, OBS overlay or in-room chat.

Save reusable rulesets, killer pools and room templates locally in the browser, through server-side secret management links, or as exportable and importable JSON. A room uses a copy of its configuration. Editing a template must leave existing rooms unchanged.

A ruleset, killer pool or template saved on the server gets two secret links. The private management link opens, updates and deletes it, and can replace the copy link. The read-only copy link lets another organizer create rooms from it or save their own copy, without changing the original. Replacing the copy link stops the old one at once. Saving on the server needs the Turnstile check, and a blocked creator cannot save. A saved ruleset may be unfinished: it is validated when a room is created from it. A template can only be saved when its rules are valid. The browser keeps every saved item, local or server, in one list on the home page, each marked with where it lives. Opening a server item loads its latest version, and falls back to the copy kept in the browser if the server cannot be reached.

### Side names

The creator chooses where the names of the two sides come from:

- **Fixed:** typed when setting up the room. Both are required.
- **Captain:** the room starts with "Team 1" and "Team 2", shown in each viewer's language. Each captain can name their own team until the draft starts, which keeps both teams' ready status. Whoever sets up the room can name either team in the editor.
- **Player:** each side carries its player's display name, for 1v1. This needs a limit of one member per team. The shared participant link seats each newcomer on the first free side, without a team choice. It admits nobody after the start: the opponent holds the same link and could otherwise take an absent player's seat and see their private choices.

### Room templates

A template creates the same kind of room again and again. It holds its own copy of the draft rules and all room settings, plus how to fill in what differs per room: the room title (a text, optionally followed by the date) and where the side names come from. Later changes to a template, or to the ruleset it was made from, never reach existing rooms or forks.

Creating a room from a template asks for nothing. It only runs the Turnstile check, then shows the new room's links. The creator gets the participant links and the private link, and plays by opening a participant link like anyone else.

Anyone with a template's copy link can create their own rooms from it, or fork it into a template of their own. Only the management link can change it.

Two built-in templates are offered to everyone on the home page. Both are self-service and can be forked:

| Template | Side names | Invitations | Members per side |
| --- | --- | --- | --- |
| 1v1 | Player | One shared link | 1 |
| Team vs Team | Captain | One per team | Up to 8 |

Both play a best of 3: a coin toss for who goes first, alternating bans, 1 pick each, then alternating bans until one killer is left for set 3. There are no maps, starting sides or timer.

- **1v1:** 11 killers, with 3 bans each before the picks and 1 each after. Blight, Cannibal, Clown, Demogorgon, Doctor, Hillbilly, Mastermind, Nightmare, Pig, Trapper and Wraith.
- **Team vs Team:** 25 killers, with 5 bans each before the picks and 6 each after. Artist, Blight, Cannibal, Cenobite, Clown, Dark Lord, Demogorgon, Doctor, Dredge, Ghost Face, Ghoul, Good Guy, Hillbilly, Krasue, Lich, Mastermind, Nightmare, Nurse, Oni, Pig, Slasher, Spirit, Twins, Unknown and Wraith.

Rooms from the 1v1 template are titled "1v1 Draft" and the date.

## Ruleset editor

Use a single page with section navigation, an editable step list, real-time validation and a preview showing who acts when, how many killers remain and how many sets the sequence produces.

- Select individual killers from the full roster, select all or deselect all. Support saved pools. There are no tiers or group restrictions.
- Enter the number of sets explicitly. Check that the sequence produces exactly that number. Block impossible steps, exhausted pools and unresolved turn or map assignments.
- Support public, sequential bans and picks, random bans, selection of the last remaining killer, coin tosses, private simultaneous requests for rights, map drafts and starting-side selection.
- Once picked or banned, a killer cannot be used again in the draft. Exclude random killer picks, protection, simultaneous hidden killer picks and simultaneous hidden killer bans.
- Optionally assign any number of distinct maps to each killer in the ruleset. No map leaves the set without one, one map is used automatically, and several start a map draft for the set. Sets may share a map.
- When a map draft runs is one setting for the whole ruleset, independent of the blocks: right after each killer is settled (including a last killer credited to a team), or after every block, in set order and before the starting sides.
- How a map draft runs is set per number of maps, and the number the set's killer has decides which rule applies: the picking team picks, its opponent picks, or the teams ban in turn (choose who bans first and the total number of bans, at most one fewer than there are maps) and then the chosen team picks. As soon as one map is left it is used, so with the most bans there is no pick to set. Map bans and picks count for their own set only. Without these settings, the picking team picks right after the killer.
- The editor lists only the numbers of maps killers in the pool have, with how many killers have each and which ones, and follows changes to the pool and the maps.
- Rulesets saved with the earlier one-rule-per-set form stay valid and play as written (running rooms, results, rooms created directly from a saved template). The editor converts them: without loss if every set plays out the same, otherwise with set 1's rule and a warning.
- Reject a last killer credited to no team while any killer of the pool has several maps: the map draft would have no picking team.
- Each phase has a First and a Second team, and steps refer to those. The editor decides who is First: a fixed team, the coin toss winner, a team that chooses (the chooser is fixed or decided by a toss), the holder of a right, or the same as or opposite of an earlier phase.
- A phase can repeat its steps a set number of times, either in the same order or with First and Second swapped every round. First is decided once, before the first round. Step limits count repeats.
- A rights request step offers exactly two rights, built by the organizer. Each right is choosing who goes first, going first or going second, tied to a phase. Both teams submit privately and the server reveals both together. If both request the same right, the ruleset sets the outcome: coin toss (default), priority team, or submit again. Submitting again is allowed once, and a second clash goes to a coin toss.
- The last remaining killer is credited by rule: to the team that made the last ban (default), to the other team, or to neither. If neither team is credited, that set needs an explicit side rule (coin toss or a team's choice), or no side rule at all.
- Deciding starting sides is optional, for the whole ruleset or per set, and is off in a new ruleset until the creator turns it on. A set whose side is not drafted shows no starting side, and staff can still set one by override.
- In each set, the picking team plays killer first by default. Any set can override this with the opponent, a coin toss or a team's choice.
- The Simple preset asks for bans per team, number of sets, alternating or snake order, and an opening coin toss. With an odd number of sets the decider is the last killer left, so every other killer must be banned. The editor shows the extra bans needed and asks for a smaller pool when more than 4 extra bans are required.
- The timer is off by default. Set it per action, with an optional override per phase.
- Complete every draft step before gameplay. No step depends on a match result.

## Live room

Keep the current phase, acting team, next actions, team members, captain and connection status, remaining killers, confirmed bans and picks, maps, starting sides and optional timer in view. Maps follow what each place is for: the killer pool lists every map a killer can be played on, in full; the draft timeline names each map banned and picked; a summary of the sets (here, on the result page, in its text copy and in its image) names only the map each set ended up with. Put full history and rules in expandable panels. Only staff see staff controls.

### Taking a turn

1. The acting captain selects a candidate. Only that team sees the tentative selection. The captain can change it before committing.
2. A separate button confirms the action. Show the action and target clearly before confirmation.
3. Validate the action on the server, save it, reveal the public result and advance to the next step. When a team acts twice in a row, require a fresh selection for the second action.
4. A countdown may warn participants. Reaching zero leaves the action pending. Never skip the turn or choose on the team's behalf because time elapsed.
5. After every coin toss the draft waits until both teams have confirmed the result: each captain confirms for their own team, and staff can confirm for either team. No timer runs while it waits. Confirmations survive undo, so redoing the steps before a toss reaches the same, already confirmed result.

### Recovery and intervention

- Reconnect automatically and restore the participant's identity after reload. Show connection status, recover the current committed state and pause the timer if the active captain disconnects.
- Allow a teammate to claim captaincy after a grace period of 60 seconds by default, configurable from 15 seconds to 5 minutes. Staff can transfer it immediately. A returning former captain must respect the current assignment.
- Either captain can request an undo. The opposing captain must approve. Staff can undo directly. Undo reverses one team action at a time and can pass over random steps, whose results are kept. Revealed rights requests also survive undo, so teams cannot resubmit after seeing the other's request. Undo resets finalization confirmations, and a pending undo request is cancelled when a new action is confirmed. Ordinary undo cannot erase information already revealed.
- Staff can start, pause, resume, act on behalf of a team, override a provisional result, restart before finalization, remove participants, transfer captaincy, regenerate invitations or simply observe. Record interventions in the history.
- Require explicit confirmation before finalization. In a staffed room, staff confirm. In a self-service room, both captains confirm. Completed results are immutable, including for staff.
- A draft can be abandoned once it has started and before finalization, when the teams decide not to finish it. In a self-service room one captain asks and the other captain agrees, as with undo. The requester can cancel until the other captain answers, and the draft goes on meanwhile. In a staffed room staff abandon directly, after typing a confirmation word, and captains cannot ask. Abandoning is final: no result is created, the room accepts no further commands or participants, and it closes 1 hour later. The history records who asked and who agreed. The abandoned room offers a new room with the same settings and rules, which can be edited before creating it. There is no partial result.
- Staff see the same public state as everyone else, but never a captain's tentative selection or a rights request before both teams have submitted.
- After all steps are done, staff can override a set's killer or starting side before finalization. The map follows the killer: with no map or one map it is settled at once. A killer with several maps reopens the map draft of that set only, with the team originally credited with the pick. The other sets and all starting sides stay, confirmations of the result are reset, and the result cannot be finalized until the map is settled. An override still cannot repeat a killer.
- In a self-service room, the creator chooses at creation whether the private creator link keeps any power. After the start it has none.

## Design principles

Use neutral branding and a dark theme only. Give organizers a restrained, information-dense editor and participants a competitive live view with clear team colors. Keep status readable through text or icons as well as color.

- Use a symmetrical desktop layout with a team on each side and the killer pool in the center. An optional action sequence above the pool shows past, current and upcoming turns.
- Target a live view without page scrolling at 1366×768 and 1920×1080. Keep all actions usable on mobile, including confirmation and staff controls.
- Show portraits and localized names together. Support localized alphabetical sorting and search by name or alias. Keep unavailable killers in place, dimmed and marked as picked or banned. Show which team committed each action.
- Use subtle confirmation transitions, a coin toss reveal, optional sound alerts, turn and timer warnings, a turn indicator in the tab title and reduced-motion support.

- The coin toss reveal shows a coin whose two faces are the team colors, without names, that lands on the winner's face. Then it shows the winner, what each team gets and whether each team has confirmed, with a confirm button for whoever may confirm for a team. Everyone in the room sees it, including for a toss made the moment the draft starts. It stays until both teams have confirmed and never blocks the rest of the room. After a reload it shows the waiting result without the flip. With reduced motion, the result shows without the flip.
- The action sequence is hidden by default and chosen per browser from the room header: hidden, team lanes (one row per team plus a neutral row for random bans, rights and turns whose team is not known yet, divided by phase) or a strip where banned and picked killers show as portraits, banned ones grayed out.
- Sound alerts (通知音 in Japanese, the same name everywhere) are off by default and switched per browser from the room header. They cover the viewer's turn, the timer at 10 seconds and at zero, confirmed actions, coin tosses and the completed draft. Playback while the page is in the background is not guaranteed, and the wording never promises it.
- The lobby always shows a sound alert card with what the alerts are for, whether they are on in this browser, and the switch. For members it sits right above the Ready button (above the seat buttons before they have a seat), because the draft may start with that press; staff and organizers get it in the same part of the page. It never switches the alerts on by itself.
- Once a member has a seat in the lobby (by their own choice, seated by the room, or already seated when they arrive), captain or not, a window asks once whether to turn the alerts on, before they can press Ready. It is not shown to staff, organizers or members without a team, during the draft, in the practice draft of the tutorial, or in a browser where the alerts are on or were kept off knowingly. It has three full-width buttons, one below the other: turn on (plays the turn sound and reports the result), not now, and keep off without asking again. Esc and a press beside the window mean not now.
- "Not now" saves no choice: this tab does not ask again, neither with the window nor with the bar during the draft, but the next visit does. "Keep off" is remembered by the browser. An answer given in another tab closes the window, and so does the start of the draft, which the window never holds back; without an answer, the bar then repeats the offer.
- While the window is open, the lobby behind it does not scroll; on a low screen the window itself does.
- The window opens by itself, so its buttons, Esc and the backdrop take no answer for the first 400 ms (the buttons look the same all along), a held Enter never presses a button, and the focus starts on the heading. Answered by keyboard, the focus returns to where it was, or to the card's switch if that is gone. If the browser cannot store an answer, it lasts for the page.
- Until answered, the card is highlighted and also has a button labeled as keeping them off; its button to switch on is outlined, so that Ready stays the only filled main button there. During the draft, a slim, non-modal bar below the header repeats the offer for those with turns (team members, and staff while they act for a team; not viewers). Switching on, or off with any of the current controls, is an answer too: it is remembered and the offer does not return. An "off" saved by an earlier version stays off but does not count as an answer. A choice made in one place or tab applies to all. Answered by keyboard, the card keeps the focus and the bar passes it on to the header toggle.
- While the alerts are on but the browser holds audio back (for example after a reload), the draft shows those with turns a bar in the same place, with a button to enable the sound and one to turn the alerts off. Any press on the page also releases the audio; the bar then stays until a quiet moment, so the page never shifts under a press.
- The header's sound toggle keeps one accessible name; its pressed state tells on from off and its description says what to do. On phones the word On or Off stands in small print under the icon. It carries an accent dot until the offer is answered ("not now" counts for that tab), and a warning mark with an exclamation point while audio is held back. Pressing it then releases the audio instead of switching off. Switching on or releasing with a control plays the turn sound, and the message says what happened: switched on, able to play again, or no sound could be played.

## Results and retention

Generate a separate, unguessable read-only link with search indexing disabled. Show the room and team names, completion time, ordered sets with killer, map and starting side, chronological public action history, coin toss results, ruleset summary and expiration date. Include a copy-as-text action, and let viewers download the action history as structured data: JSON for tools and CSV for spreadsheets, with each action's time, team, killer, set and phase alongside its description. The live room's history panel offers the same downloads.

To post the result on social media or in a community, viewers of the result page and participants in the finalized room can save it as a PNG image in their own language. The image always shows the room and team names and each set's killer portrait and picking team, in 16:9 when it fits. The viewer chooses what else it shows: the draft timeline, the whole killer pool the teams drafted from with banned and picked killers marked, the draft log, the completion time, maps, starting sides and the result link. Maps and starting sides are offered only when the result has them. The log lists the draft actions that stand at the end, without undone actions or room events such as pauses. Everything but the log and the result link is on at first, and the choice is kept in the browser. A preview is drawn as soon as the viewer opens the image dialog, not when the page opens, and is redrawn whenever they change what it shows. The download is the image in the preview. On devices that can share files, such as phones, it can go straight to the share menu.

In rooms whose sides are named after their players, the two names are part of the result, and the join form says so beforehand. Otherwise omit participant display names. Always omit invitation and management links, tentative choices and unrevealed preferences from shared results, copied text and downloaded history. Keep the result readable independently after the live room expires.

The home page lists the drafts this browser recently took part in, so that someone who closed the room or the result can get back to it. A draft is listed from its start, for every participant including staff, so it can also be found when the last confirmation comes after they left. Finalized drafts lead to the shared result, the others to the room. The list keeps only ids, names and status in the browser, never the result itself, and leaves out the tutorial and results merely viewed through a link. Entries can be removed one by one, with undo. Abandoned drafts leave the list, and so do rooms without a result that turn out to be gone when opened.

| Resource | Fixed lifetime |
| --- | --- |
| Unstarted room | 24 hours from creation |
| In-progress room | 24 hours since last activity (a saved command, not an open connection) |
| Completed room | 7 days from completion |
| Abandoned room | 1 hour from abandonment |
| Shared result | 30 days from completion |
| Server-side ruleset or killer pool | 7 days since last use (opened through either link, or changed) |
| Server-side room template | 30 days since last use |
| Browser-local list of recent drafts | 7 days from the draft's last event seen, at most 10 drafts |
| Browser-local configuration | Until deleted or browser data is cleared |

## Service and technical design

Prefer Cloudflare's free tier and accept modest paid usage when justified. Anyone can create rooms, subject to rate limits and automated abuse protection. Use Turnstile where appropriate. Protect a minimal service administrator console with Cloudflare Access. It offers a usage overview, closing or deleting rooms, and blocking creators, with no pause switch. Keep service administration separate from room staff permissions. Host on `workers.dev` for now.

On `workers.dev`, Access can only protect a whole Worker. The console is therefore a separate Worker on its own `workers.dev` address, behind Access, sharing the D1 database and reaching rooms through a binding to the room Durable Objects. It verifies the Access token itself and refuses everything until Access is configured. It is plain server-rendered HTML in English.

- Usage overview: live rooms by status, rooms created, drafts finalized and configurations saved per day, shared results and server-saved configurations kept, and the most active creators of the last 7 days.
- Close: the room ends at once, as if it expired. Participants are told that the service closed it. A shared result that already exists is kept.
- Delete: close the room and also delete its shared result, after typing a confirmation word.
- Block: a creator, identified by a keyed hash of their IP address, cannot create rooms or save configurations on the server for 1, 7, 30 or 365 days. Rooms they already created keep working.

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

Synchronize canonical slugs, localized names, aliases, portraits, square killer icons and map assets from `dbd-assets` during development or CI. Serve them independently. Snapshot the relevant roster version when creating a room and retain required assets for the life of its result.

### Verification targets

- Exercise 100 concurrent rooms with up to 16 participants each. Target propagation within 500 ms under normal conditions. Measure latency and cost before deciding on a paid plan.
- Use server timestamps for timers. Race two submissions for one turn and retry a confirmed action. Exactly one action should be committed.
- Restart the room process and reconnect participants. Accepted actions and the current turn must survive. A temporary connection loss must leave the draft recoverable.
- Verify each role's actual network payloads during selection, preference submission, reconnect and undo. Never send hidden information to unauthorized clients.
- Test expiration independently for rooms, results and saved configurations. A result must remain usable after its room expires.

## Decisions

| Topic | Decision |
| --- | --- |
| Deadline | None. Community Cup is a test case, not a date |
| Maps | Any number per killer, set in the ruleset and optional. One is automatic; several are settled by a map draft by the rule for that many maps (pick by either team, or alternating bans then a pick), right after each killer or after all of them. Sets may share a map |
| Turn order | Each phase has a First and a Second team, and steps refer to those |
| Rights | A request step offers exactly two rights, built by the organizer |
| Same request | Configurable: coin toss (default), priority team or submit again |
| Last killer | Credit is configurable: team that made the last ban (default), the other team or neither |
| First killer | The picking team by default. Any set can override with the opponent, a coin toss or a team's choice |
| Finalize | Staffed rooms: staff confirm. Self-service rooms: both captains confirm |
| Creator | Chooses staffed or self-service. In self-service, the private link has no power after the start |
| Undo | One team action at a time. Can pass random steps, whose results are kept |
| Abandon | After the start and before finalization. Self-service: one captain asks, the other agrees. Staffed: staff alone. No result; the room closes after 1 hour |
| Captain loss | Claimable after 60 seconds, adjustable from 15 seconds to 5 minutes |
| Room limit | 16 team members plus up to 4 staff |
| Team size | Optional limit per team, 1 to 16. A team limited to one member makes that member captain, and a newcomer can replace that member after the grace period |
| Staff view | Staff never see tentative selections or unrevealed requests |
| Staff start | Needs both captains ready. Staff can override after a warning, and it is logged |
| Simple preset | Bans per team, number of sets, alternating or snake order, opening coin toss |
| Admin console | Usage overview, close or delete, block creators. No pause switch |
| Look and address | Dark theme only, on `workers.dev` |
| Side names | Fixed, named by each captain in the lobby, or the player's own name (one member per side) |
| Room templates | Own copy of rules and settings. One click creates a room. Anyone with the copy link can create rooms or fork |
| Built-in templates | 1v1 (11 killers) and Team vs Team (25 killers), self-service, best of 3 |
| Names in results | Participant names only where sides are named after their players |
| Saved links | Each server-saved item has a private management link and a read-only copy link |
| Admin host | A separate Worker on its own `workers.dev` address behind Cloudflare Access. English, server-rendered |
| Admin close and delete | Close ends the room and keeps its result. Delete also removes the result |
| Sound alerts | Off by default, always shown in the lobby, asked in a window once seated, offered until answered, switched per browser |
| Action sequence | Hidden by default. Team lanes or a portrait strip, chosen per browser |

Defaults filled in where the decisions left a gap:

1. Revealed requests survive undo. Teams cannot resubmit after seeing the other's request.
2. Submit again is allowed once. A second clash goes to a coin toss.
3. A Simple preset with an odd number of sets needs a small pool. The editor shows the extra bans and asks for a smaller pool above 4.
4. If the last killer belongs to neither team, that set must use a coin toss or a team's choice.
5. Undo resets finalization confirmations, and a pending undo request is cancelled when a new action is confirmed.
6. Activity that extends the 24-hour room lifetime means a saved command, not an open connection.
7. The timer is off by default and set per action, with an optional override per phase.
8. Staff overrides of a set's killer (and with it the map) or starting side open once all steps are done and cannot repeat a killer.

## Releases

1. **Live draft:** rules engine, editor, live rooms with staff controls, undo and recovery, results, English and Japanese, JSON and browser saving, rate limits and Turnstile.
2. **Service:** server-saved rulesets and killer pools (7 days), the administrator console behind Cloudflare Access, sound alerts, coin toss animation and polish.
3. **Templates:** room templates, built-in 1v1 and Team vs Team, side names from captains or players.
4. **Maps (done):** team map choice and map veto.
