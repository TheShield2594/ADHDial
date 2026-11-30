# ADHDial

**Dial in.** ADHDial is a calm task, project and second-brain app built for ADHD minds. It helps you catch every thought, choose the one thing that matters, and actually start it.

The app is local-first and private. There is no account, no server and no tracking: everything is stored in your browser. It's installable as an app on a phone or desktop (PWA).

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

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # production build in dist/ (static, host anywhere)
```

To use it on a phone, deploy `dist/` to any static host (Netlify, Vercel, Cloudflare Pages or GitHub Pages), open it in the phone's browser, and choose **Add to Home Screen**.

Data lives in the browser's localStorage, so each device keeps its own copy. Use **Settings → Export backup** regularly, and use the same file to move data between devices.

## Stack

React 19, TypeScript, Vite, Zustand (persisted state), lucide icons and vite-plugin-pwa. There is no backend.

## Brand

- **Name:** ADHD + *dial*, as in tuning in and turning the noise down.
- **Mark:** a dial ring, ¾ filled in coral.
- **Palette:** warm paper `#FBF8F3`, ink `#1E1B2E`, and one loud accent, coral `#FF6B4A`, reserved for "the thing that matters". Violet `#7C6CF2` marks interactive elements and mint `#2BB673` marks done.
- **Type:** Bricolage Grotesque for headings and Atkinson Hyperlegible for everything you read.
- **Voice:** warm, short and shame-free. "Let it go" is a valid option.
