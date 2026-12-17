# JAI / JAILA — Smart Morning Greetings Array Kernel

Build a standalone, zero-dependency monolithic HTML module housing an isolated, portable conversational greeting engine (`window.JAIGreetingKernel`) with 300+ original one-line American English morning greetings, generic holiday mode, smart local-time daily scheduling, Fisher-Yates anti-repetition shuffle-bag, immediate rejection fallback, React integration documentation, and a minimal interactive test/validation harness—without modifying a single file in the existing JAI application.

## User Review & Critical Decisions

> [!IMPORTANT]
> All scope boundaries from the **Codex Engineering Directive (v1.0)** are locked before execution. Confirmed no conflict exists at the target isolated output location (`jai-greetings-kernel` does not exist yet). Click **Proceed** to generate the standalone module and run the automated validation suite.

- **Strict Isolation Confirmed**: Zero changes will be made to the existing JAI React application, server, Gemini voice pipeline, avatars, CSS, or configuration. Zero external libraries, CDNs, fonts, API calls, or audio playback will be included.
- **Greeting Bank Scope**: 300+ genuinely distinct, natural, single-line American English greetings across 10 conversational categories (incorporating your 5 starter entries `jai-001` through `jai-005`), strictly excluding any `"Good morning"` openings, corporate/support clichés, or developer jargon.
- **Generic Holiday Mode**: Strictly isolated holiday pool returning exclusively `"Happy holidays!"` when `holidayMode: true`, with zero named holidays or cultural/religious assumptions.
- **Explicit Delivery Confirmation**: Selecting or claiming a greeting does **not** consume the daily quota until the host explicitly calls `markDelivered(id, dateKey)`. Rejected greetings never count as delivered.

---

## 1. Overview & Core Concept

- **What It Does**: Supplies a reusable, framework-agnostic JavaScript greeting brain that decides *whether* JAI/JAILA should greet the user on a given local morning, selects a fresh non-repeating conversational opening line, immediately replaces any rejected greeting without stalling, and hands structured text metadata back to the host app's existing Gemini speaking pipeline.
- **Target Audience / Persona**: The JAI engineering team and host React application integrating conversational morning openings for JAI / JAILA without coupling greeting logic to UI rendering or voice synthesis.
- **Key Value**: Eliminates repetitive or intrusive greetings across reloads, route transitions, and React re-renders while ensuring every spoken opening sounds warm, intelligent, varied, and human.

---

## 2. User Experience & Visual Design

Because this deliverable is a standalone developer verification harness (not a new branded product), the preview UI stays clean, minimal, readable, and strictly decoupled from the core engine.

- **Key User Flows**:
  1. **Instant Inspection**: Opening the standalone HTML directly in any browser displays live counts (general greetings, holiday entries, remaining cycle size, rejected count), active eligibility state, and the automated 18-point self-validation report.
  2. **Interactive Testing**: Clicking **Preview Next Greeting** draws from the shuffle-bag without mutating daily delivery state; **Reject & Get Next** immediately excludes the active line and returns the next eligible greeting (or the neutral exhaustion fallback); toggling **Holiday Mode** switches exclusively to `"Happy holidays!"`.
  3. **Morning Scheduler Simulation**: Clicking **Simulate Morning Greeting** runs the full eligibility gate (`shouldGreet` → `claimMorningGreeting` → optional `markDelivered`) with configurable local hour/minute, quiet mode, enabled flag, ready flag, and active-conversation guard so reopening on the same local date proves zero double-delivery.
  4. **Bank Explorer & Reset**: A searchable, category-filterable table browses all 300+ greetings, and **Reset Testing State** clears in-memory/storage test keys cleanly.
- **Visual Identity & Theme**:
  - *Aesthetic Direction*: Minimal, utilitarian engineering console—crisp contrast, clear information hierarchy, zero decorative clutter.
  - *Color Palette & Mood*: Deep slate canvas (`#0b1020`) with elevated charcoal cards (`#131a2e`), crisp light slate text (`#e5ecf6`), muted secondary labels (`#94a3b8`), restrained cyan accent (`#38bdf8`) for primary actions, emerald (`#34d399`) for passing validation checks, and amber/rose (`#f43f5e`) for rejection and failed-gate badges—all written in inline CSS with system font stacks (zero external requests).
  - *Typography & Hierarchy*: System sans-serif stack (`system-ui, -apple-system, Segoe UI, sans-serif`) for readable greeting display and labels paired with system monospace (`ui-monospace, SFMono-Regular, Menlo, monospace`) for greeting IDs, local date keys, state inspection JSON, and validation telemetry.
  - *Component Styling & Layout*: Centered responsive grid (`max-width: 1120px`) with a top KPI strip, two-column control + live preview deck, live scheduler/state inspector, automated self-validation panel, and a scrollable searchable greeting catalog below.
- **Interactive Feedback & Motion**: Instant state badges for eligibility decisions (showing the exact reason code when gated, e.g., `OUTSIDE_WINDOW`, `ALREADY_DELIVERED_TODAY`, `QUIET_MODE`, `CONVERSATION_ACTIVE`), zero auto-played audio, and clear console diagnostics on boot.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: Curated Original 300+ Greeting Corpus Across 10 Categories**
  - *Chosen Approach*: Hand-craft 300+ genuinely distinct one-line greetings (30+ per category across all 10 requested categories, starting with `jai-001` through `jai-005` in *Friendly and welcoming*), verified programmatically for zero normalized duplicates, zero multi-line text, zero `"Good morning"` prefixes, and natural spoken cadence.
  - *Why*: Combinatorial sentence templates produce robotic phrasing; distinct hand-crafted lines sound natural when passed to Gemini Live speech synthesis.
  - *Alternatives Considered*: Procedural template combinations (rejected due to unnatural phrasing and near-duplicate feel).

- **Decision 2: Two-Phase Claim & Confirm Daily Gate (`claimMorningGreeting` + `markDelivered`)**
  - *Chosen Approach*: `shouldGreet(context)` evaluates all guards (enabled, quiet mode, host ready, no active conversation, local time within configurable `[startHour, endHour]` window defaulting to `05:00–11:59`, and `lastDeliveredDateKey !== localDateKey`). `claimMorningGreeting(context)` enforces an in-flight/re-render lock and returns the greeting object without marking it delivered; the host calls `markDelivered(id, dateKey)` only after display or handoff to Gemini speech succeeds.
  - *Why*: Prevents lost greetings if speech handoff fails or the user rejects the opening line, while guaranteeing React StrictMode double-mounts, re-renders, and same-day reloads never double-greet.
  - *Alternatives Considered*: Auto-marking delivered on selection (rejected because failed speech or rejected lines would prematurely burn the day's greeting).

- **Decision 3: Independent Fisher-Yates Shuffle-Bags with Cross-Cycle Anti-Repeat**
  - *Chosen Approach*: Separate shuffle-bags for the general pool and holiday pool using an unbiased Fisher-Yates shuffle with an injectable `randomFn` parameter for deterministic testing. When a cycle exhausts and reshuffles, if the next drawn ID matches `lastDeliveredId` (or the current day's delivered IDs), it is swapped forward so consecutive repeats never occur across cycle boundaries. Rejected IDs are filtered out for the active cycle, and full exhaustion safely returns `{ id: "jai-fallback-001", text: "What would you like to do next?", category: "Fallback", type: "fallback", ... }`.
  - *Why*: Eliminates birthday-paradox repeats common with naive `Math.random()` picks and guarantees graceful continuation even if every line is rejected.
  - *Alternatives Considered*: Simple random indexing with last-item exclusion (rejected because it still repeats frequently within a week).

- **Decision 4: Resilient Storage Adapter (Safe `localStorage` + In-Memory Fallback)**
  - *Chosen Approach*: Wrap storage access in a pluggable adapter interface (`getItem`, `setItem`, `removeItem`) that detects unavailable or throwing `localStorage` (e.g., private browsing, sandboxed iframes, quota errors) and seamlessly falls back to an in-memory map storing only minimal metadata (`lastDeliveredDate`, `deliveredIdsToday`, `lastDeliveredId`, `remainingBagIds`, `rejectedIds`).
  - *Why*: Guarantees zero crashes under restricted browser privacy settings while preserving zero-PII minimal persistence.
  - *Alternatives Considered*: Direct `localStorage` calls (rejected due to uncaught security/quota exceptions).

- **Decision 5: Strictly Delimited Portable Kernel + Commented React Integration Guide**
  - *Chosen Approach*: Place the entire greeting database, engine factory, and `window.JAIGreetingKernel` export inside one clearly fenced `/* === PORTABLE KERNEL START === */ ... /* === PORTABLE KERNEL END === */` inline `<script>` block completely separate from the preview UI `<script>`, accompanied by a copy-ready commented React hook/component integration guide matching the exact public API.
  - *Why*: Allows future extraction into a standalone ES module or script load without dragging any test UI code into the React app.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & Component Diagram

```text
┌──────────────────────────────────────────────────────────────────────────┐
│                 Standalone Monolithic HTML Deliverable                   │
│                                                                          │
│  ┌────────────────────────────────────────────────────────────────────┐  │
│  │  PORTABLE KERNEL SCRIPT  (window.JAIGreetingKernel — Zero UI Refs) │  │
│  │                                                                    │  │
│  │  ┌──────────────────────┐      ┌────────────────────────────────┐  │  │
│  │  │ Greeting Corpus      │      │ Storage Adapter                │  │  │
│  │  │ • 300+ General Lines │      │ • Safe localStorage wrapper    │  │  │
│  │  │ • 1 Holiday Entry    │      │ • Automatic in-memory fallback │  │  │
│  │  │ • 1 Safe Fallback    │      │ • Minimal keys only (no PII)   │  │  │
│  │  └──────────┬───────────┘      └───────────────┬────────────────┘  │  │
│  │             │                                  │                   │  │
│  │             ▼                                  ▼                   │  │
│  │  ┌──────────────────────┐      ┌────────────────────────────────┐  │  │
│  │  │ Shuffle-Bag Engine   │◄────►│ Smart Local-Time Scheduler     │  │  │
│  │  │ • Fisher-Yates       │      │ • Local YYYY-MM-DD key         │  │  │
│  │  │ • Injectable RNG     │      │ • Window 05:00–11:59 (config)  │  │  │
│  │  │ • Cross-cycle guard  │      │ • Quiet / Ready / Active gates │  │  │
│  │  │ • Rejection filter   │      │ • Idempotent claim + confirm   │  │  │
│  │  └──────────┬───────────┘      └───────────────┬────────────────┘  │  │
│  │             └──────────────────┬───────────────┘                   │  │
│  │                                ▼                                   │  │
│  │    Public API: create · shouldGreet · claimMorningGreeting ·       │  │
│  │    getNextGreeting · rejectAndGetNext · markDelivered ·            │  │
│  │    clearRejections · getState · getGreetingCount · resetForTesting │  │
│  └────────────────────────────────┬───────────────────────────────────┘  │
│                                   │ (Consumed strictly via public API)   │
│                                   ▼                                      │
│  ┌────────────────────────────────────────────────────────────────────┐  │
│  │  DECOUPLED PREVIEW & SELF-VALIDATION SCRIPT                        │  │
│  │  • Live Greeting Deck & Controls  • Scheduler Simulator Controls   │  │
│  │  • Searchable 300+ Bank Explorer  • 18-Check Automated Test Suite  │  │
│  └────────────────────────────────────────────────────────────────────┘  │
│                                                                          │
│  ┌────────────────────────────────────────────────────────────────────┐  │
│  │  COMMENTED REACT INTEGRATION GUIDE (Documentation Only)            │  │
│  │  • Load/extract instructions • Eligibility → Speak → MarkDelivered │  │
│  │  • Explicit rejection handling via rejectAndGetNext()              │  │
│  └────────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────────┘
```

### Data Model & State

- **Greeting Entry**: `{ id: string, text: string, category: string, type: 'general' | 'holiday' | 'fallback' }`.
- **Selection Result**: `{ id, text, category, type, timestamp, localDateKey, isFallback, holidayMode }`.
- **Eligibility Context**: `{ now?: Date, enabled?: boolean, quietMode?: boolean, appReady?: boolean, conversationActive?: boolean, holidayMode?: boolean, morningWindow?: { startHour: number, endHour: number } }`.
- **Eligibility Verdict**: `{ eligible: boolean, reason: string, localDateKey: string, localHour: number }`.
- **Persisted State Snapshot (Minimal, Zero PII)**: `{ lastDeliveredDateKey: string | null, lastDeliveredId: string | null, deliveredIdsByDate: Record<string, string[]>, normalBag: string[], holidayBag: string[], rejectedIds: string[], activeClaim: { id: string, dateKey: string } | null }`.

### Interactive Component & State Mapping

- **Preview Next Greeting**: Invokes `getNextGreeting({ holidayMode, preview: true })` → updates active greeting card, category pill, and state JSON without setting `lastDeliveredDateKey`.
- **Reject & Get Next**: Invokes `rejectAndGetNext({ holidayMode })` → pushes current ID to `rejectedIds`, excludes it from the active cycle, immediately draws the replacement (or fallback when exhausted), and refreshes live counters and rejection list.
- **Simulate Morning Greeting**: Reads simulator toggles (local time override, enabled, quiet mode, app ready, conversation active, holiday mode) → calls `shouldGreet(ctx)` and `claimMorningGreeting(ctx)` → displays exact gate verdict and allows clicking **Confirm Delivered (`markDelivered`)** to verify same-day suppression.
- **Reset Testing State**: Invokes `resetForTesting()` → restores fresh shuffled bags, clears rejections and daily delivery lock, and updates all UI indicators.
- **Self-Validation Runner**: Automatically runs an isolated test instance (`JAIGreetingKernel.create(...)` with deterministic mock RNG, broken-storage mock, date/hour fixtures, full-cycle exhaustion, and rejection loops) on page load and on demand, displaying pass/fail badges in the UI and structured summary logs in the browser console.
