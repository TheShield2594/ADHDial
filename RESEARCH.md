# Why ADHDial works the way it does

ADHDial's features come from ADHD coaching practice, clinical models of executive function, and accommodation guidance. Each section below says what the problem is, what the app does about it, and **how strong the evidence is**. Some popular ADHD strategies have thin research behind them, and this document says so.

## The core model: point-of-performance support

Russell Barkley's executive-function model treats ADHD mainly as a problem with *doing what you know* at the moment it matters, rather than a problem of knowing what to do. His most consistent recommendation is to **externalize** information, time and motivation at the "point of performance". The idea is to stop relying on working memory and willpower and put cues where the work happens. Clinical writing such as [Psychology Today: Managing ADHD in the Workplace](https://www.psychologytoday.com/us/blog/on-your-way-with-adhd/202602/managing-adhd-in-the-workplace) makes the same point: external structure such as lists, reminders and calendars beats willpower.

That idea shapes everything in the app.

| ADHD challenge | What ADHDial does | Evidence |
|---|---|---|
| **Working memory**: thoughts vanish, or buzz around nonstop | **Brain Dump** (⌘K from anywhere, paste a messy list and it splits into items). Capturing a thought requires no decisions: you sort later, one item at a time, or never. | Strong clinical consensus. Externalizing is a core CBT-for-adult-ADHD skill. |
| **Time blindness**: trouble sensing how much time is passing or left | A **visual time dial** (the coloured wedge *is* the time left). Clock times instead of durations ("done around 3:40 PM"). A large always-visible clock. The running timer stays on screen on every page. A **2-minute transition warning** chime. | Time-perception differences in ADHD are well documented (e.g. Ptacek et al., cited in [CHADD: Time Unbound](https://chadd.org/attention-article/time-unbound-managing-time-blindness-at-work/)). CHADD recommends timers, visual schedules and time-blocking. |
| **Planning fallacy**: chronic underestimation | Estimates are compared with the time actually spent in Focus. **Wins** shows your personal multiplier ("you usually take 1.6× your guess"). Today warns when you've planned more than about 5 hours. | CHADD recommends padding estimates by 2–3×. ADHDial uses your own data to set the padding. |
| **Task initiation**: the wall before starting | **Tiny steps**, with starter prompts when a task has none. Focus shows *only* the next step ("Just do this"). 5-minute timers are explicitly OK ("permission to stop when it rings"). | A [2013 PLoS One study](https://pubmed.ncbi.nlm.nih.gov/23484020/) found adults with ADHD were most impaired at *planning* complex tasks, so breaking a task down in advance targets the weak point. Breakdown is standard in college ADHD support ([U. Minnesota](https://effectiveu.umn.edu/academics/adhd-executive-functioning/adhd-skills-getting-started)). |
| **Decision paralysis**: too many options | A **Big 3** limit for the day. **Pick for me** (prefers the Big 3, then tasks that match your current energy). A one-at-a-time inbox sort. | Coaching consensus. Fewer options reduce choice overload. |
| **Variable energy and interest** | A daily **check-in** for energy and mood. Tasks are tagged by the energy they need. "Low-battery wins" are suggested on low days. | Commonly recommended ("work with your brain, not against it"). Little formal research. |
| **Interruptions and context loss** | **"📍 Where I left off"** breadcrumbs, prompted when a focus block ends and during Wind Down. A **thought parking lot** inside Focus that sends ideas to the Brain Dump without leaving the timer. | Resuming interrupted work is costly for everyone and more so for people with ADHD. Leaving a breadcrumb is a cheap, well-known mitigation. |
| **Too many things in flight** | A **"Doing" limit** per project (default 3). The column turns amber and asks "finish or park one?" | Borrowed from Kanban WIP limits. Matches ADHD-coach advice to limit open loops. |
| **Reward deficiency and low motivation** | Confetti and a chime on completion. A **Wins** log. Project **"Why this matters"** shown on every board. | Delayed-reward sensitivity in ADHD is well established, so immediate small rewards help. |
| **Shame spiral** from red overdue badges and broken streaks | No red overdue states. Late items appear as "Came along from before, no guilt". **No streaks**: Wins counts the days you showed up and never shows a broken chain. "Let it go" is a first-class option. A task that has been carried over 3 times gets a gentle "break it down, delegate, or drop it?" prompt. | Emotional dysregulation and rejection sensitivity are common with ADHD. Coaches widely recommend shame-free systems. |
| **Hard to stop work / rumination** | A **Wind Down** shutdown ritual: review what's done, decide on what's left, empty your head, leave a note for tomorrow-you. That note appears on tomorrow's Today screen. | Based on Cal Newport's "shutdown complete" practice. Closing open loops reduces intrusive "did I forget…?" thoughts. |
| **Body doubling** | A Focus "buddy" that breathes alongside you while the timer runs. | ⚠️ **Thin and mixed evidence.** It's very popular, but controlled studies are few and inconclusive ([arXiv 2025 review + study](https://arxiv.org/abs/2509.12153), [NPR](https://www.npr.org/2024/07/25/nx-s1-4860330/come-study-with-me-how-virtual-buddy-might-help-you-get-things-done)). It's included as a light, optional comfort rather than a core feature. |
| **Sensory overload** | **Calm mode** (muted colours, no motion, no confetti). Respects the OS *reduced motion* setting. Optional in-browser **brown noise**. | Sensory sensitivity is common. Brown/white noise has mixed but promising evidence for attention in ADHD (the stochastic-resonance hypothesis). |
| **Readability** | Body text uses **Atkinson Hyperlegible**, a typeface designed by the Braille Institute so that letters are easy to tell apart. Hit targets are large. | Accessibility best practice. |

## Colour

| Principle | What ADHDial does |
|---|---|
| Cool, desaturated tones (soft blue, sage green, muted neutrals) reduce visual arousal and support sustained focus, while keeping enough contrast that the screen doesn't feel sterile and disengaging. | The default **Moonstone** scheme runs one periwinkle-slate family from frosted blue-white to deep dusk, so neutrals and accent never compete. **Ocean** is soft blue and sage on muted grey-green neutrals, **Sand** uses warm paper with slate blue, and **Lavender** uses dusty violet. |
| Avoid harsh combinations: no stark black-on-white and no saturated brights. | No pure black or white anywhere. Body text is about 10–13:1 contrast, comfortably readable but well short of black-on-white's 21:1. All text still passes WCAG AA (4.5:1). |
| Colour-coding reduces prioritisation effort by playing to the ADHD brain's sensitivity to novelty, as long as the palette is limited to 3–6 colours. | Five meaning colours, used the same way everywhere: **blue** for focus and actions, **green** for done and low energy, **amber** for heads-up, "soon" and medium energy, **red** for due today or past due, and **lavender** for high-effort work. Project colours come from six muted hues. Settings includes a "What the colours mean" key. |
| Red can help with detail-oriented work but may increase impulsivity as a dominant colour. Blue promotes calm and creativity. | Red appears only as small "Due today" or "Was due" markers and error messages, never as a background. The focus timer, Big 3 marker and primary buttons are blue. |
| Dark mode and customisable schemes reduce glare and eye strain for people with visual sensitivity. | Light, dark or match-device, × 4 schemes. Dark mode uses deep blue-slate rather than black, with softened text and deeper buttons to cut glare. **Calm mode** desaturates further and removes all motion and confetti. |

## Workplace notes

- Remote and hybrid work strips away natural time cues and adds distractions ([MIT Sloan](https://sloanreview.mit.edu/article/how-to-help-employees-with-adhd-address-the-challenges-of-remote-work)). The persistent clock, visible timer and Today screen try to give some of that structure back.
- Common accommodations, such as written priorities, regular check-ins and quieter workspaces, map onto the Big 3, the daily check-in, and Focus mode with noise.
- For formal workplace accommodations in the US, see the [Job Accommodation Network (JAN)](https://askjan.org/disabilities/Attention-Deficit-Hyperactivity-Disorder-AD-HD.cfm) for practical guidance.

## Inspiration

[Leantime](https://github.com/leantime/leantime) is an open-source project manager designed with neurodivergent users in mind. It inspired the combination of tasks, projects, kanban and notes, and the emphasis on "why" (goals) over Gantt charts. ADHDial is narrower and more personal: one person's day, without the team tooling.

*ADHDial is a productivity tool, not medical advice or treatment.*
