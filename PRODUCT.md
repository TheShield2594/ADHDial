# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Adults with ADHD who self-host ADHDial, or use it on a server someone else runs. The open-source audience matters as much as any one person's use. Each person has their own account and data. The job: catch every thought, choose the one thing that matters today, and actually start it, without relying on working memory or willpower.

## Product Purpose

ADHDial is a calm task, project and second-brain app built for ADHD minds. It applies Barkley's point-of-performance model: put information, time and motivation where the work happens (capture, clock times, visible timers, tiny next steps). Success means the person captures without friction, keeps today small, starts the work, and ends the day without shame.

## Positioning

Every feature traces back to a specific ADHD challenge and the evidence for its fix, written up in RESEARCH.md, which also says plainly where the evidence is thin. It is self-hosted and multi-user, with no ads or tracking, and an MCP endpoint lets an AI assistant see the day and help run it. It is narrower than team tools such as Leantime: it covers one person's day, with no team tooling.

## Operating Context

- **Desktop at work:** remote or hybrid workdays alongside calendar and mail. Composio connects Google, Outlook, Todoist and others.
- **Phone on the go:** the installed PWA, used for quick capture (share sheet, voice, home-screen shortcuts), checking Today, and push reminders.
- **Through an AI assistant:** Grok or another assistant reads and changes the day over MCP (`/mcp`, personal API tokens).
- Rituals built into the product: daily energy/mood check-in, Big 3, Focus blocks, Wind Down shutdown, weekly review.

## Capabilities and Constraints

- Views: Today (check-in, Big 3, list and timeline), Brain Dump, Focus (visual time dial, tiny steps, brown noise, buddy), All tasks, Projects (kanban with a Doing limit), Waiting on, Notes (markdown, wiki links, backlinks, tags), Wins, Wind Down, Weekly review, Settings, Recently let go (30 days).
- Stack: React + Vite PWA; Express + SQLite (`node:sqlite`) server with per-user data; works browser-only when no server runs. Every data change is a pure op in `shared/model.ts`, so the browser, server and MCP behave the same.
- Project rules in CLAUDE.md: capture never requires a decision; shame-free language ("carried over", never "overdue"); no streaks that can break; Big 3 keeps today small; durations are shown as clock times.
- Colour is governed by CLAUDE.md and the tokens in `src/styles.css`. There are five fixed colour meanings and six project hues, and schemes change the mood, never the meanings.
- Terminology in use: Brain Dump, Big 3, Pick for me, Dial in, Let it go, Carried over, Wind Down, Wins.

## Brand Commitments

- Name **ADHDial**, tagline **"Dial in."**, and the dial logo (`public/icon.svg`, `Logo` in `src/components/bits.tsx`) are fixed.

## Evidence on Hand

- RESEARCH.md: the feature-to-evidence table with sources, including honest caveats such as thin evidence for body doubling.
- There are no testimonials, user counts, case studies or press. Future work must not invent any.
- ADHDial is a productivity tool, not medical advice or treatment.

## Product Principles

1. Lower cognitive and sensory load with every change.
2. Externalise: put time, memory and motivation on the screen at the moment of action.
3. Capture first, organise later.
4. Keep today small and choices few.
5. The same behaviour everywhere: browser, server and AI assistant.

## Accessibility & Inclusion

- Body text uses Atkinson Hyperlegible, and hit targets are large.
- Text passes WCAG AA (4.5:1 or better). Body contrast sits around 10–13:1, with no pure black or white.
- Respect `prefers-reduced-motion`. Calm mode removes all motion and confetti and desaturates further.
- Light, dark and match-device themes work in every scheme.
