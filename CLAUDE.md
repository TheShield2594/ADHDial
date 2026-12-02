# ADHDial: project notes

ADHDial is a task, project and notes app for an adult with ADHD. Every change should lower cognitive and sensory load. See RESEARCH.md for the evidence behind each feature.

## Colour & visual rules (non-negotiable)

- **Calm base.** Soft blue, sage green and muted neutrals. Cool, desaturated tones reduce visual arousal and support sustained focus.
- **No harsh extremes.** No pure black (#000) or pure white (#fff), and no saturated brights. Body text sits around 10–13:1 contrast. That passes WCAG AA comfortably without black-on-white glare (21:1). Muted text must still reach at least 4.5:1.
- **Colour means something, and there are only five meanings** (tokens in `src/styles.css`):
  - `--accent` (soft blue): focus, primary actions, the current thing
  - `--success` (sage green): done, calm, low energy
  - `--warn` (muted amber): heads-up, "soon", medium energy
  - `--urgent` (clay red): due or urgent **only**. Never a background wash or dominant colour, because red can raise impulsivity.
  - `--effort` (lavender): high-energy / demanding work
- **Project colours** come from a fixed set of 6 muted hues (`PALETTE` in `shared/model.ts`). Don't add more.
- **Never hard-code hex values in components.** Use the tokens, so every scheme and dark mode works.
- **Schemes** (`moonstone` (default), `ocean`, `sand`, `lavender`) × light/dark change the mood (neutrals and accent hue), never the meanings. A new scheme must define every token in both light and dark, and pass the contrast check.
- **Calm mode** desaturates further and removes all motion. Always respect `prefers-reduced-motion`.

## Product rules

- Capture first, organise later. Capturing must never require a decision.
- Shame-free language: "carried over", never "overdue" or "failed". No streaks that can break.
- Keep today small (Big 3). Turn durations into clock times.
- Every data change is a pure op in `shared/model.ts`, so the browser, server and MCP behave identically.

## Dev

- `npm run dev:server` + `npm run dev`. `npm run build` type-checks app, server and shared code.
- Server: Express + SQLite (`node:sqlite`), per-user data, MCP at `/mcp` (personal API tokens).
