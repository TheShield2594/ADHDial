---
name: ADHDial
description: Dial in. A calm task, project and second-brain app for ADHD minds.
colors:
  accent: "#6f7fa6"
  accent-strong: "#56658c"
  accent-ink: "#45527a"
  accent-soft: "#dce2f0"
  on-accent: "#f3f5f9"
  success: "#6e9f82"
  success-ink: "#406b54"
  success-soft: "#dceae1"
  warn: "#c79e58"
  warn-ink: "#7a5a1e"
  warn-soft: "#f2e9d7"
  urgent: "#bf7468"
  urgent-ink: "#924a40"
  urgent-soft: "#f3e0dc"
  effort: "#9a86bd"
  effort-soft: "#e7e2f1"
  bg: "#e9edf5"
  surface: "#f3f5f9"
  surface-2: "#dde3ef"
  line: "#d3daea"
  line-strong: "#b9c4db"
  control: "#767e96"
  text: "#2b3350"
  text-2: "#424b69"
  muted: "#59627f"
typography:
  display:
    fontFamily: "Bricolage Grotesque Variable, Bricolage Grotesque, Atkinson Hyperlegible, system-ui, sans-serif"
    fontSize: "clamp(2rem, 4vw, 2.6rem)"
    fontWeight: 800
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Bricolage Grotesque Variable, Bricolage Grotesque, Atkinson Hyperlegible, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Bricolage Grotesque Variable, Bricolage Grotesque, Atkinson Hyperlegible, system-ui, sans-serif"
    fontSize: "1.05rem"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Atkinson Hyperlegible, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Atkinson Hyperlegible, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "0.9rem"
    fontWeight: 700
    lineHeight: 1.4
  overline:
    fontFamily: "Atkinson Hyperlegible, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "0.78rem"
    fontWeight: 700
    letterSpacing: "0.08em"
  chip:
    fontFamily: "Atkinson Hyperlegible, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "0.78rem"
    fontWeight: 400
rounded:
  kbd: "6px"
  sm: "10px"
  md: "14px"
  modal: "20px"
  pill: "999px"
spacing:
  xs: "0.4rem"
  sm: "0.75rem"
  md: "1rem"
  lg: "1.25rem"
  xl: "1.5rem"
components:
  button:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.pill}"
    padding: "0.6rem 1rem"
  button-primary:
    backgroundColor: "{colors.accent-strong}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.pill}"
    padding: "0.6rem 1rem"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.text}"
    rounded: "{rounded.pill}"
    padding: "0.6rem 1rem"
  button-ghost-hover:
    backgroundColor: "{colors.surface-2}"
  pill-on:
    backgroundColor: "{colors.accent-strong}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.pill}"
    padding: "0.35rem 0.8rem"
  capture-button:
    backgroundColor: "{colors.accent-strong}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.md}"
    padding: "0.7rem 0.9rem"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    padding: "1.25rem"
  task-row:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    padding: "0.8rem 0.9rem"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.sm}"
    padding: "0.65rem 0.8rem"
  chip:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.text-2}"
    typography: "{typography.chip}"
    rounded: "{rounded.pill}"
    padding: "0.12rem 0.55rem"
  nav-item-active:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.sm}"
    padding: "0.6rem 0.8rem"
---

# Design System: ADHDial

## Overview

**Creative North Star: "The Quiet Dial"**

ADHDial should feel like a calm instrument. It gives one clear reading at a time and nothing on the screen competes for attention. The dial in the logo and the Focus timer is the whole idea in one shape: time made visible, a single wedge of colour that *is* the time left. Every screen should feel the same way. It answers "what now?", shows the next thing, and keeps everything else quiet.

Density is moderate and forgiving. There are big hit targets, soft pill buttons, generous radii, and surfaces that float just above the page on diffuse shadows. Colour is rationed: neutrals carry the page and the five meaning colours appear only where they mean something. Motion is short and soft, and turns off completely under Calm mode or `prefers-reduced-motion`.

The look is set by tokens, not by components. Every colour is a CSS custom property in `src/styles.css`, and four schemes (Moonstone by default, then Ocean, Sand and Lavender) × light/dark change the mood without changing what any colour means. The values in the frontmatter are **Moonstone light**, the default.

**Key Characteristics:**
- Cool, desaturated neutrals; no pure black (#000) or pure white (#fff) anywhere.
- Five colour meanings, the same in every scheme and theme.
- Body text around 10–13:1 contrast; muted text never below 4.5:1.
- Rounded and reassuring: pill buttons, 10–14px card and field radii.
- Soft, barely lifted surfaces on diffuse shadows.
- Atkinson Hyperlegible for reading, Bricolage Grotesque for headings.
- No motion under Calm mode or reduced motion.

## Colors

The palette is cool and quiet: one hue family for the neutrals and accent, plus four muted meaning colours used sparingly.

### Primary
- **Moonstone Slate** (accent): focus, primary actions, "the thing you're doing". It's used for the Focus dial wedge, the active nav icon, focus rings, selected states and links.
- **Deep Moonstone** (accent-strong): filled primary buttons, the Brain dump capture button, and selected pills. Text on it uses **Frost** (on-accent).
- **Moonstone Ink** (accent-ink): accent-coloured text on light surfaces, such as page-head overlines.
- **Moonstone Mist** (accent-soft): tinted states such as selected toggles, the "next step" panel, text selection and the Big 3 wash.

### Secondary
- **Sage** (success, with success-ink and success-soft): done, calm, low energy. It's also the colour of checkboxes, the Focus dial during a break, and "Low" energy chips.
- **Muted Amber** (warn, with warn-ink and warn-soft): heads-up, "soon", medium energy, a starred Big 3 star, and the Doing-limit warning.

### Tertiary
- **Clay** (urgent, with urgent-ink and urgent-soft): due today or past due, and errors. **Only** these.
- **Dusk Lavender** (effort, with effort-soft): high-energy or demanding work. In Moonstone it leans a touch more violet than the slate accent so the two never blur. In the Lavender scheme, effort swaps to blue for the same reason.

### Neutral
- **Moonstone Haze** (bg): the page and the sidebar.
- **Frost** (surface): cards, task rows, inputs, the active nav item.
- **Periwinkle Wash** (surface-2): quiet fills such as chips, ghost-button hover, mood circles and kbd keys.
- **Hairline** (line) and **Firm Hairline** (line-strong): card borders; line-strong for hover borders and dashed chips.
- **Control Edge** (control): the resting border of inputs, search and add boxes, and task checkboxes. At least 3:1 on every neutral (WCAG 1.4.11). Cards and dividers keep the hairlines.
- **Dusk Ink** (text): body and headings, about 11:1 on surface.
- **Slate Ink** (text-2): secondary text and nav labels.
- **Pewter** (muted): hints, metadata, placeholders, at least 4.5:1 on every surface.

### Project colours
Projects use six fixed muted hues (`PALETTE` in `shared/model.ts`): #5B88B4, #6E9F82, #C79E58, #8B84B6, #5E9AA0, #BF7468. They show only as a dot, a strip or an underline that identifies the project, and never as a wash.

### Named Rules
**The Five Meanings Rule.** Accent, success, warn, urgent and effort are the only meaning colours, and each means one thing everywhere. A colour that is just decoration doesn't belong.

**The Clay Whisper Rule.** Urgent appears only as small markers ("Due today", "Was due") and error text. It is never a background wash or a dominant colour, because red can raise impulsivity.

**The Token-Only Rule.** Components never hard-code hex values. Every colour comes from a token, so every scheme, dark mode and Calm mode works unchanged. The only literal hexes live in `src/styles.css` (scheme definitions and Settings swatches) and in `PALETTE`.

**The No-Glare Rule.** No #000 and no #fff. Body text sits at 10–13:1, never 21:1.

## Typography

**Display Font:** Bricolage Grotesque (with Atkinson Hyperlegible, then system-ui)
**Body Font:** Atkinson Hyperlegible (with system-ui, -apple-system, Segoe UI)
**Label/Mono Font:** ui-monospace only for keyboard shortcuts (`kbd`)

**Character:** Bricolage gives headings warmth and a little personality at heavy weights. Atkinson Hyperlegible, designed by the Braille Institute so letters are hard to confuse, carries everything you read. Both fonts are self-hosted.

### Hierarchy
- **Display** (800, clamp(2rem, 4vw, 2.6rem), 1.15): page titles ("Today", "Brain Dump") and the large clock. The Focus dial time uses the same face at clamp(2rem, 7vw, 2.75rem) with tabular numerals.
- **Headline** (700, 1.25rem, 1.15): section heads such as "Big 3" and "8 waiting".
- **Title** (700, 1.05rem, 1.15): card titles and empty-state headings.
- **Body** (400, 16px, 1.5): all reading text. Task titles are body-size at weight 700.
- **Label** (700, 0.9rem): form field labels.
- **Overline** (700, 0.78rem, 0.08em, uppercase, accent-ink): the contextual greeting above a page title ("Still up, Sam", "Get it out of your head"). It's the only uppercase text in the app.
- **Chip** (400, 0.78rem): metadata chips. Hints use 0.82rem in muted.

### Named Rules
**The Hyperlegible Rule.** Anything a person reads to decide or act is set in Atkinson Hyperlegible. Bricolage is for headings and large numbers only.

**The Tabular Time Rule.** Clocks, timers and durations use tabular numerals so the digits don't jitter as time passes.

## Layout

On desktop the shell is a two-column grid: a sticky 248px sidebar (brand, Brain dump capture button, nav, sync state, account) and a main column with 2.25rem top padding and clamp(1rem, 4vw, 3rem) side padding. Pages are centred at a maximum of 1120px, and Settings and similar form pages use a narrow 680px column. Today splits into a main column and a narrower side column of cards.

Rhythm comes from flex and grid gaps rather than margins. Page sections are 1.5rem apart, card interiors use 0.75rem, list rows 0.4rem, and option grids 0.75rem × 1rem.

At 780px and below, the sidebar is replaced by a top bar (logo plus shortcut icons) and a bottom tab bar (Today, Dump, Focus, Projects) with a raised round Brain dump button in the centre. Bottom padding reserves space for the tab bar and the safe-area inset. Option grids collapse to as many columns as fit. A 380px breakpoint tightens the smallest phones, and pointer type (`hover: none`) decides when touch-friendly drag handles appear.

## Elevation & Depth

Surfaces are soft and only barely lifted. Cards, task rows on hover and the active nav item sit on a faint two-layer shadow tinted with the scheme's ink colour, never grey. Overlays (modals, drawers, the command palette, toasts) use one deeper diffuse shadow. Depth comes mostly from tone, with surface lighter than bg, and the shadow only confirms it. Dark themes use stronger, near-black shadows because a tinted shadow disappears on a dark page.

### Shadow Vocabulary
- **Rest** (`box-shadow: 0 1px 2px rgb(43 51 80 / 0.05), 0 4px 14px rgb(43 51 80 / 0.07)`): cards, the active nav item, task-row hover.
- **Overlay** (`box-shadow: 0 12px 44px rgb(43 51 80 / 0.18)`): modals, drawers, palette, toasts.

### Named Rules
**The Whisper Lift Rule.** Shadows have an offset and a wide, soft blur, and they're tinted with the scheme's ink. There are no hard offset shadows and no coloured glows.

## Shapes

The form language is rounded and reassuring. Buttons, pills and chips are full pills (999px). Cards and task rows use 14px corners, inputs and nav items 10px, modals 20px, and kbd keys 6px. Borders are hairlines (1px on cards, 1.5px on inputs and buttons). Circles are for things that are a single tap or a single state: task checkboxes, icon buttons, mood choices, avatars, the mobile capture button and the Focus dial.

**The Full-Border Rule.** Emphasis on a rounded box is a full tinted border or a soft tint, never a bar down one side. Big 3 rows, for example, use an accent-tinted border and a faint accent wash.

## Components

### Buttons
Rounded and reassuring, with big targets and a gentle press.
- **Shape:** full pill (999px).
- **Default:** surface fill, 1.5px line-strong border, weight 700, padding 0.6rem 1rem. Hover darkens the border to text-2, and pressing scales to 0.97.
- **Primary:** accent-strong fill with on-accent text. Hover darkens slightly in light themes and lightens in dark themes.
- **Ghost:** transparent until hover, then a surface-2 fill.
- **Sizes:** small (0.35rem 0.75rem, 0.85rem text), large (0.85rem 1.4rem, 1.05rem text), and block (full width).
- **Icon buttons:** 38px circles (28px for subtle ones), transparent with a surface-2 hover.
- **Disabled:** 45% opacity and a not-allowed cursor.
- **Focus:** a 2.5px accent outline offset by 2px.

### Chips
- **Style:** small pills, surface-2 fill, text-2 colour, 0.78rem. A leading 7px dot shows a project colour.
- **Meaning variants:** energy chips use the success, warn or effort soft fill with an icon. Due chips use urgent-soft and urgent-ink (bold) for "due", and warn colours for "soon". The planned-date chip is dashed and transparent.

### Selection pills
- **Style:** 0.35rem 0.8rem pills with a line border. The selected pill fills with accent-strong and on-accent text. They're used for list/timeline toggles, filters and settings choices.

### Cards / Containers
- **Corner Style:** 14px.
- **Background:** surface on the bg page.
- **Shadow Strategy:** Rest shadow (see Elevation & Depth).
- **Border:** 1px line.
- **Internal Padding:** 1.25rem, with a 0.75rem gap between children.

### Task row
The core repeated unit.
- A surface row with 14px corners, a 1px line border and 0.8rem 0.9rem padding. A round checkbox leads, then the title (700) and a wrapping line of chips.
- Hover adds a line-strong border and the Rest shadow.
- Big 3 rows get an accent-tinted border and a faint accent-soft wash.
- The compact variant tightens padding to 0.55rem 0.7rem.

### Inputs / Fields
- **Style:** surface fill, 1.5px control border, 10px radius, 0.65rem 0.8rem padding, full width.
- **Focus:** the border shifts to accent, with an accent ring around it. Borderless editors (note body, titles) show focus on their container instead.
- **Labels:** 0.9rem weight 700 above the field, hints in muted 0.82rem below.
- **Checkboxes:** native checkboxes tinted deep sage (success-ink) through `accent-color`.

### Navigation
- **Desktop sidebar:** 0.6rem 0.8rem items with 10px corners, text-2 at weight 700, and a leading Lucide icon. Hover fills surface-2. The active item lifts onto a surface fill with the Rest shadow, and its icon turns accent.
- **Count badges:** accent-soft pills, right-aligned.
- **Brain dump capture button:** at the top of the sidebar, an accent-strong block with 14px corners and a ⌘K hint.
- **Mobile:** a top bar of icon shortcuts and a bottom tab bar with a raised circular capture button in the centre.

### Check-in strip
A one-line strip above the work, never a form in front of it. "How's your battery?" sits beside three pill-shaped energy options, and tapping one checks you in. Mood (labelled emoji: Rough, Low, Okay, Good, Great) and "one win" are optional, behind a "Mood & one win" toggle, and every part stays editable all day. Before check-in it has an accent-tinted border and a faint accent-soft wash. Afterwards it is a plain surface.

### Big 3 chooser
Empty Big 3 slots are dashed buttons that open a short list of today's other tasks, one tap each. Starring a task when Big 3 is full opens a swap list (current Big 3 with filled amber stars) with Undo. It never refuses silently. List rows are at least 44px tall with 10px corners.

### The Focus Dial (signature)
A circular SVG timer, min(340px, 80vw) square. The face is surface with a line stroke and line-strong ticks. A single wedge in accent (success during a break) shows the time left, and the time sits in the centre in Bricolage at 800 with tabular numerals and a muted caption. The logo repeats the same idea: an accent-strong tile with a soft ring, a lighter arc and a centre dot.

**The day dial** on Today uses the same drawing at 200px. The whole face is the time left until the day ends (Settings → day ends at), with one tick per hour still to come, and the accent wedge is the planned work. If the plan is bigger than the day, the wedge fills in warn amber, and the note says "More than fits today. That's planning, not failing." It shows only once something is planned and never counts what's done, so it can't read as a score.

## Do's and Don'ts

### Do:
- **Do** take every colour from a token (`var(--accent)`, `var(--surface)`…) so all four schemes, both themes and Calm mode work.
- **Do** keep body text around 10–13:1 and muted text at 4.5:1 or above. A new scheme defines every token in light and dark and passes that check.
- **Do** use pill buttons (999px) and 10–14px radii for fields and cards.
- **Do** lift surfaces with the Rest shadow only, and keep overlays on the Overlay shadow.
- **Do** show emphasis on a rounded box with a full tinted border or a soft tint.
- **Do** use tabular numerals for clocks, timers and durations.
- **Do** show time as a dial (a wedge against a face) rather than a progress score.
- **Do** switch off all motion and confetti under Calm mode and `prefers-reduced-motion`.

### Don't:
- **Don't** use #000, #fff or saturated brights.
- **Don't** add a sixth meaning colour or a seventh project hue.
- **Don't** wash a background in urgent clay or use it for anything but due/urgent and errors.
- **Don't** let a scheme change what a colour means. Schemes change neutrals and accent hue only.
- **Don't** hard-code hex values in components.
- **Don't** put a bar down one side of a rounded card.
- **Don't** use hard offset shadows or coloured glows.
- **Don't** show "x of y done" counters; they read as falling short until late in the day.
