# ADHDial

**Dial in.** ADHDial is a calm task, project and second-brain app built for ADHD minds. It helps you catch every thought, choose the one thing that matters, and actually start it.

It's private and self-hosted, with no ads or tracking. A small server keeps your data in one JSON file, syncs it across your phone and computer, and exposes an **MCP endpoint** so an AI assistant such as Grok can see your day and help run it. **Composio** adds Google Calendar and other apps. The app installs on a phone or desktop (PWA). If no server is running, it still works entirely in the browser.

## What's inside

| | |
|---|---|
| **Today** | A daily energy and mood check-in, a **Big 3** for the day, *Pick for me*, the total planned time as a real finish time, a gentle overload warning, and a note from yesterday-you. |
| **Brain Dump** | ⌘K / Ctrl+K from anywhere. Paste a messy list and each line becomes an item. Sort later, one item at a time: Today · Up next · Someday · It's a note · Let it go. |
| **Focus** | A visual time dial, tiny-step checklist, 2-minute wrap-up chime, thought parking lot, brown noise, focus buddy, and a "where I left off" breadcrumb. The timer keeps running on every page. |
| **Projects** | A kanban board per project (Ideas → Up next → Doing → Done) with a *Doing* limit and a "Why this matters" banner. |
| **Notes** | Your second brain: lightweight markdown, `[[wiki links]]`, backlinks, `#tags`, checklists and search. |
| **Wins** | What you did, how long you focused, and your personal time-estimate multiplier. No streaks to break. |
| **Wind Down** | An end-of-day shutdown ritual that closes open loops and leaves a note for tomorrow. |
| **Settings** | Light, dark or auto theme, **Calm mode**, timer defaults, limits, and JSON backup and restore. |

The reasoning and evidence behind each feature (including where the evidence is weak) are in **[RESEARCH.md](./RESEARCH.md)**.

## Run it

**Option 1: Docker (recommended for everyday use).** You need Node 22.22+ or Docker.

```bash
cp .env.example .env        # then set ADHDIAL_TOKEN (openssl rand -base64 32)
docker compose up -d        # → http://localhost:8787
```

**Option 2: plain Node**

```bash
npm install
npm run build
ADHDIAL_TOKEN=your-secret npm start      # → http://localhost:8787
```

**Development** uses two terminals: `npm run dev:server` (API + MCP on :8787, localhost only) and `npm run dev` (app on :5173, which proxies to the server).

To reach it from a phone and from Grok, the server needs a public HTTPS address. Put it behind something like Cloudflare Tunnel, Tailscale Funnel, Caddy, or a small VPS or Fly.io/Railway app. On the phone, open that address and choose **Add to Home Screen**. The server won't start on a public interface without `ADHDIAL_TOKEN`.

Data is stored in `data/adhdial.json`. Back that file up, or use **Settings → Export backup**.

## Connect Grok (MCP)

ADHDial serves a remote MCP server (Streamable HTTP, stateless) at **`https://<your-host>/mcp`**. In Grok (or any MCP client, such as Claude, ChatGPT or Cursor), add a remote MCP server with:

- **URL:** `https://<your-host>/mcp`
- **Auth header:** `Authorization: Bearer <ADHDIAL_TOKEN>`

For clients that only accept a URL, `https://<your-host>/mcp?key=<ADHDIAL_TOKEN>` also works. It's less private, because URLs end up in logs. **Settings → Connections** shows both, ready to copy.

For the xAI API (Remote MCP tools), use:

```json
{ "type": "mcp", "server_url": "https://<your-host>/mcp", "server_label": "adhdial", "authorization": "<ADHDIAL_TOKEN>" }
```

**Tools:**

| Area | Tools |
|---|---|
| Overview | `get_today` (check-in, Big 3, carried-over tasks, done, focus time, calendar, yesterday's note), `suggest_next` (beats decision paralysis using energy and free time), `get_wins` |
| Tasks | `brain_dump`, `add_task`, `update_task`, `complete_task`, `delete_task`, `list_tasks`, `get_task`, `plan_today`, `reschedule`, `break_down_task`, `toggle_step`, `log_check_in` |
| Projects & notes | `list_projects`, `create_project`, `search_notes`, `read_note`, `write_note` |
| Calendar | `calendar_events`, `schedule_time_block` (puts a task on Google Calendar) |

There are also two prompts: `plan_my_day` and `wind_down`. The server sends instructions telling the assistant to be brief and shame-free, capture before organizing, keep today to 3 Big tasks, break tasks into tiny physical steps, and talk in clock times. Tasks, projects and notes can be referred to by title, so "mark the dentist thing done" works.

## Connect Google Calendar (Composio)

1. Get an API key at [dashboard.composio.dev](https://dashboard.composio.dev) and set `COMPOSIO_API_KEY` in `.env`, then restart.
2. In ADHDial, go to **Settings → Connections → Connect Google Calendar** and sign in with Google once. Composio holds the OAuth tokens, not ADHDial.
3. Today then shows **"Next: Standup at 10:00 · in 25 min"** and a calendar card, task drawers get **Block time**, and Grok gets `calendar_events` and `schedule_time_block`.

**Settings → Connections → Composio MCP for Grok** also gives you Composio's hosted MCP URL. Add it to Grok as a second server and Grok can use Gmail, Slack, Notion and Composio's other 1000+ apps alongside ADHDial.

## How sync works

Every change, from the app or from Grok, is a small named operation such as `completeTask`. The browser and the server run the same functions on it (`shared/model.ts`). The browser applies a change instantly and sends it to the server. The server's copy is the source of truth, and edits made in Grok appear in the app within about 10 seconds, or immediately when you switch back to the tab. Edits made offline are queued and sent when you reconnect.

## Stack

React 19, TypeScript, Vite, Zustand, lucide icons and vite-plugin-pwa on the front end. Node 22 + Express 5, the official MCP TypeScript SDK and `@composio/core` on the server. Storage is a single JSON file, with no database to run.

## Brand

- **Name:** ADHD + *dial*, as in tuning in and turning the noise down.
- **Mark:** a dial ring, ¾ filled in coral.
- **Palette:** warm paper `#FBF8F3`, ink `#1E1B2E`, and one loud accent, coral `#FF6B4A`, reserved for "the thing that matters". Violet `#7C6CF2` marks interactive elements and mint `#2BB673` marks done.
- **Type:** Bricolage Grotesque for headings and Atkinson Hyperlegible for everything you read.
- **Voice:** warm, short and shame-free. "Let it go" is a valid option.
