# ADHDial

**Dial in.** ADHDial is a calm task, project and second-brain app built for ADHD minds. It helps you catch every thought, choose the one thing that matters, and actually start it.

It's a self-hosted, multi-user app with no ads or tracking. Each person signs in to their own account, and their data is stored in a database on your server. It syncs across phone and computer, and an **MCP endpoint** lets an AI assistant such as Grok see your day and help run it. **Composio** connects calendars, mail and task apps (Google, Outlook, Todoist and more). The app installs on a phone or desktop (PWA). If no server is running, it still works entirely in the browser.

## What's inside

| | |
|---|---|
| **Today** | A daily energy and mood check-in, a **Big 3** for the day, *Pick for me*, the total planned time as a real finish time, a gentle overload warning, and a note from yesterday-you. Drag tasks into your own order, or switch to a **timeline** that slots today's tasks between calendar events, with a "now" line and a gentle note about what won't fit. |
| **Brain Dump** | ⌘K / Ctrl+K from anywhere. Paste a messy list and each line becomes an item, or tap the mic and talk: each pause becomes its own item. Share text or a link from any app to ADHDial and it lands here. Long-press the installed app's icon for *Brain dump*, *Start focus* or *Today*. Sort later, one item at a time: Today · Up next · Someday · It's a note · Let it go. |
| **Focus** | A visual time dial, tiny-step checklist, 2-minute wrap-up chime, thought parking lot, brown noise, focus buddy, and a "where I left off" breadcrumb. The timer keeps running on every page and syncs across devices: start it on the laptop, pause or stop it from the phone. |
| **All tasks** | Every task in one place, including Someday and project-less ones. Filter by the time and energy you have right now ("I have 15 min, low battery"). |
| **Projects** | A kanban board per project (Ideas → Up next → Doing → Done) with a *Doing* limit and a "Why this matters" banner. Cards can be put in your own order within a column. |
| **Waiting on…** | Park a task that's someone else's move ("Sam's numbers") with a check-back date. It stays out of *Pick for me* and the Big 3, and comes back to Today on that date. |
| **Notes** | Your second brain: lightweight markdown, `[[wiki links]]`, backlinks, `#tags`, checklists and search. |
| **Wins** | What you did, how long you focused, and your personal time-estimate multiplier. No streaks to break. |
| **Wind Down** | An end-of-day shutdown ritual that closes open loops and leaves a note for tomorrow. |
| **Weekly review** | About ten minutes, once a week: the week's wins, Someday (keep or let go), each project's why and next step, what keeps being carried, and what next week is about. An optional nudge on a day you choose; never a streak. |
| **Repeats & undo** | Tasks can repeat (daily, weekdays, weekly, every 2 weeks, monthly, or a custom rhythm such as every 3 days or Mon + Thu). "After I finish" counts the next date from completion, for chores like watering plants. Tick one off and a fresh copy comes back on its next date; missed ones are skipped, never piled up. Completing or letting go of anything shows an **Undo** toast instead of an "are you sure?" box. |
| **Reminders** | Opt-in push notifications that arrive even when the app is closed: a focus block or break ending, a morning heads-up about what's due today, "Ready to pick today's three?", and a Wind Down nudge, each at an hour you choose, with quiet hours. Turned on per device in **Settings → Reminders**. |
| **Recently let go** | Tasks, notes and projects you let go of stay in **Settings → Recently let go** for 30 days, so changing your mind the next day costs one tap. |
| **Settings** | Light, dark or auto theme, **Calm mode**, timer defaults, limits, and JSON backup and restore. |

The reasoning and evidence behind each feature (including where the evidence is weak) are in **[RESEARCH.md](./RESEARCH.md)**.

## Run it

**Option 1: Docker (recommended for everyday use).** You need Node 22.22+ or Docker.

```bash
cp .env.example .env        # set PUBLIC_URL; optionally COMPOSIO_API_KEY
docker compose up -d        # pulls ghcr.io/theshield2594/adhdial → http://localhost:8787
docker compose logs         # shows the first-run setup code
```

Use `docker compose up -d --build` to build from source instead of pulling.

**Portainer:** go to **Stacks → Add stack → Web editor** and paste [`deploy/portainer-stack.yml`](./deploy/portainer-stack.yml) (it's also attached to every [release](https://github.com/TheShield2594/ADHDial/releases)). Under **Environment variables**, set `PUBLIC_URL` and optionally `ADHDIAL_PORT`, `ADHDIAL_TAG`, `ALLOW_SIGNUP` or `COMPOSIO_API_KEY`, then **Deploy the stack**. The setup code is in the container's **Logs**. Data lives in the `adhdial-data` volume. To update, open the stack and choose **Update the stack** with **Re-pull image** turned on.

**Image tags** (`ghcr.io/theshield2594/adhdial`, for `linux/amd64` and `linux/arm64`): `latest` and `1.1.1` / `1.1` / `1` follow releases, and `edge` follows `main`. The container runs as an unprivileged user, has a health check on `/api/health`, and keeps everything in `/data`.

**Cutting a release:** push a tag such as `v1.2.0` (a draft release you made for that tag is fine). GitHub Actions builds and publishes the image, then creates or completes the GitHub Release, attaches the stack file and marks it latest.

**Option 2: plain Node**

```bash
npm install
npm run build
npm start                   # reads .env, → http://localhost:8787, prints the setup code
```

**First run:** open the app and create the admin account using the **setup code** printed in the server log. Requiring the code means a stranger who finds the URL first can't claim the server. Then go to **Settings → People → Invite someone** and send her the link.

**Development** uses two terminals: `npm run dev:server` (API + MCP on :8787, localhost only) and `npm run dev` (app on :5173, which proxies to the server).

To reach it from a phone and from Grok, the server needs a public HTTPS address. Put it behind something like Cloudflare Tunnel, Tailscale Funnel, Caddy, or a small VPS or Fly.io/Railway app. On the phone, open that address and choose **Add to Home Screen**.

**Reminders** need HTTPS (browsers only allow push on secure origins) and outbound access from the server to the browsers' push services. The server makes its own VAPID key pair on first start and keeps it in the database; see `.env.example` to bring your own. On iPhone and iPad, push works only once ADHDial is added to the Home Screen.

If the reverse proxy isn't on the same machine (for example, it reaches Docker over a bridge network), set `TRUST_PROXY` to the proxy's address so login rate limiting sees real client IPs.

## Accounts & data

- **Storage:** a SQLite database at `data/adhdial.db`, using the SQLite built into Node, so there's nothing extra to install. Tasks, projects, notes, check-ins, focus sessions and wind-down notes each have their own table, and every row is scoped to its owner.
- **Backups:** copy `data/` (for example `sqlite3 data/adhdial.db ".backup backup.db"`), or use **Settings → Export backup** per person.
- **Sign-in:** email and password. Passwords are hashed with scrypt. Sessions are HttpOnly, SameSite cookies that last 30 days and are extended while in use. Login attempts are rate-limited, and cross-site writes are blocked.
- **Who can join:** invite-only by default (**Settings → People**). Set `ALLOW_SIGNUP=true` for open sign-up.
- **Forgot password:** an admin creates a one-time reset link that's valid for 24 hours. There's no email server to configure.
- **Privacy between accounts:** admins manage accounts but can't see anyone else's tasks or notes.
- **Upgrading from the first version:** the old `data/adhdial.json` is imported into the admin account automatically.

## Connect Grok (MCP)

ADHDial serves a remote MCP server (Streamable HTTP, stateless) at **`https://<your-host>/mcp`**. In Grok (or any MCP client, such as Claude, ChatGPT or Cursor), add a remote MCP server with:

- **URL:** `https://<your-host>/mcp`
- **Auth header:** `Authorization: Bearer <your personal key>`

Each person creates their own key under **Settings → Connections → Create key**. A key only sees that person's data, and keys can be revoked at any time. For clients that only accept a URL, `https://<your-host>/mcp?key=<key>` also works, but it's less private because URLs end up in logs.

For the xAI API (Remote MCP tools), use:

```json
{ "type": "mcp", "server_url": "https://<your-host>/mcp", "server_label": "adhdial", "authorization": "<your personal key>" }
```

**Tools:**

| Area | Tools |
|---|---|
| Overview | `get_today` (check-in, Big 3, carried-over tasks, done, focus time, calendar, yesterday's note), `suggest_next` (beats decision paralysis using energy and free time), `get_wins` |
| Tasks | `brain_dump`, `add_task`, `update_task`, `complete_task`, `delete_task`, `list_tasks`, `get_task`, `plan_today`, `reschedule` (any day, optionally snoozed), `upcoming`, `break_down_task`, `toggle_step`, `edit_step`, `reorder_tasks`, `log_check_in` |
| Weekly review | `get_week_review`, `save_week_intentions` |
| Projects & notes | `list_projects`, `create_project`, `search_notes`, `read_note`, `write_note` |
| Calendar | `calendar_events`, `schedule_time_block` (puts a task on Google Calendar or Outlook) |

There are also three prompts: `plan_my_day`, `wind_down` and `weekly_review`. The server sends instructions telling the assistant to be brief and shame-free, capture before organizing, keep today to 3 Big tasks, break tasks into tiny physical steps, and talk in clock times. Tasks, projects and notes can be referred to by title, so "mark the dentist thing done" works. `add_task` and `update_task` take a `repeat` rule (with optional `on_days` and `after_done`), `update_task` can set a task to `waiting` with `waiting_on` and `follow_up`, and `complete_task` creates the next copy of a repeating task.

## Connect your apps (Composio)

1. Get a **project API key** from the Composio developer platform ([dashboard.composio.dev](https://dashboard.composio.dev) → **Open Platform** (or **Switch** at the top left) → your project → Settings → API Keys). It starts with `ak_`. The `ck_` key shown in Composio's consumer dashboard is a different kind and is rejected.
2. Set `COMPOSIO_API_KEY` in `.env` (or the stack's environment) and recreate the container. A plain restart keeps the old environment.
3. Each person goes to **Settings → Connections** and connects the apps they use. Every account connects its own, and Composio holds the tokens, not ADHDial.

What ADHDial reads, and nothing more:

| App | What shows up |
| --- | --- |
| Google Calendar, Outlook | Events on Today and the "next event" nudge. Time blocks are written to whichever is connected; with both, you choose in Settings → Connections. |
| Gmail, Outlook | Mail you starred or flagged yourself, never the whole unread pile. |
| Todoist, Google Tasks, Microsoft To Do (via Outlook) | Open tasks, dated ones first. |

Mail and tasks appear in **Brain Dump → Waiting in your apps**, a few at a time. **Keep** drops one into your brain dump with a link back; **Not for me** stops it being offered. Nothing is imported on its own. Assistants get the same list through the `app_items` and `keep_app_item` MCP tools.

Notion, Slack, Trello, Asana, Linear, ClickUp and monday.com can be connected on the same screen for your assistant to use. **Composio MCP for Grok** gives you Composio's hosted MCP URL: add it to Grok as a second server and it can use those and Composio's other apps alongside ADHDial.

## How sync works

Every change, from the app or from Grok, is a small named operation such as `completeTask`. The browser and the server run the same functions on it (`shared/model.ts`). The browser applies a change instantly and sends it to the server. The server's copy is the source of truth, and edits made in Grok appear in the app within about 10 seconds, or immediately when you switch back to the tab. Edits made offline are queued and sent when you reconnect. Typing is merged into one change per field, so a long offline session stays small, and if the server ever refuses a change only that one change is dropped, never the edits around it.

## Stack

React 19, TypeScript, Vite, Zustand, lucide icons and vite-plugin-pwa on the front end. Node 22 + Express 5, SQLite (`node:sqlite`), the official MCP TypeScript SDK and `@composio/core` on the server.

## Brand

- **Name:** ADHD + *dial*, as in tuning in and turning the noise down.
- **Mark:** a dial ring, ¾ filled in sage, on a soft-blue tile.
- **Colour:** calm by default. Soft blue, sage green and muted neutrals, with no pure black or white and no saturated brights. Five colours carry meaning: blue = focus and actions, green = done, amber = heads-up, red = urgent only, lavender = high effort. There are three schemes (Ocean, Sand, Lavender), each with light and dark versions. See [RESEARCH.md](./RESEARCH.md#colour) and [CLAUDE.md](./CLAUDE.md).
- **Type:** Bricolage Grotesque for headings and Atkinson Hyperlegible for everything you read.
- **Voice:** warm, short and shame-free. "Let it go" is a valid option.
