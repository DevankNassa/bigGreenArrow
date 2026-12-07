# Big Green Arrow: Product Spec

**Status:** Draft v0.5
**Date:** 2026-10-21
**Owner:** Devank Nassa

---

## 1. Summary

Big Green Arrow is a mobile weight tracker that ignores the day-to-day noise of the scale. It shows a **trend weight** (a rolling average) and the **rate of change** of that trend. The main screen is one large arrow, and its direction and color tell you right away whether your trend is moving the right way at a healthy pace for your goal.

A single scale reading is a snapshot. Water, sodium, glycogen, digestion, and time of day can move it by 1–2 kg in a day. The trend is what matters.

## 2. Problem

- Daily scale readings are noisy. People overreact to them by panicking, crash dieting, or giving up.
- Moving weight **too fast** in either direction has real costs:
  - **Cutting too fast** loses more lean mass, hurts performance and recovery, and makes rebound more likely.
  - **Bulking too fast** adds a lot of fat for little extra muscle.
- Most weight apps show the raw number, or a chart with no judgment attached. They don't answer the question users actually have: *"Am I on track, and is my pace right?"*

## 3. Goals and Non-Goals

### Goals
1. Answer "am I on track?" in under a second, from the arrow alone.
2. Logging a weigh-in takes under 5 seconds.
3. Treat both directions of "wrong" as wrong: a trend that goes the wrong way *and* a trend that goes the right way too fast.
4. Let users tune what "optimal" means for them in settings.
5. Private by default: data stays on the device, and no account is needed.
6. Use the weight data already in Apple Health / Health Connect, so smart-scale users never have to type a number.
7. **Free.** No ads, no in-app purchases, no subscriptions, no paywalled features. No backend, so running costs stay at zero.

### Non-Goals (v1)
- Calorie or macro tracking, food logging. (Labs may read a daily calorie total from Health, see §18; there is still no food logging)
- Workout tracking. (Labs may read daily steps and walking distance)
- Social features, sharing feeds, leaderboards
- Cloud accounts or multi-device sync
- Medical advice or diagnosis

## 4. Target Users

| Persona | Goal | What they need |
|---|---|---|
| **The Cutter** | Lose fat, keep muscle | Reassurance during flat or noisy weeks, and a warning when loss is too aggressive |
| **The Lean Bulker** | Gain muscle, limit fat | A brake when the scale climbs too fast |
| **The Maintainer** | Hold a weight after a diet | An early warning when weight drifts outside a band |

## 5. Core Concepts

### 5.1 Weigh-in
A raw scale reading with a timestamp. Stored in kg internally and displayed in the user's unit.

### 5.2 Trend Weight
A smoothed estimate of "true" weight. Default algorithm: a **time-aware exponential moving average (EMA)**. It handles missed days correctly, which a simple N-day average does not.

```
On each new weigh-in w at time t (days since previous weigh-in = Δd):

  α_eff  = 1 − (1 − α)^Δd           // decay scales with the gap
  trend  = trend_prev + α_eff × (w − trend_prev)

Seed: trend_0 = first weigh-in
Default α = 0.10  (Hacker's Diet style; roughly a 10–20 day memory)
```

Selectable in settings:
| Method | Notes |
|---|---|
| EMA (default) | Smooth, handles gaps, responds steadily |
| Simple moving average (7 / 14 / 21 days) | Easiest to understand, but lags more and jumps when an old value drops out of the window |

**Multiple weigh-ins on one day:** use the **first** one of the day by default, since morning fasted weight is the most consistent. Setting: `first | last | average`.

### 5.3 Rate of Change
The slope of the trend line, expressed as **% of body weight per week** by default. A percentage scales fairly for a 55 kg person and a 120 kg person. Users can switch the display to kg/week or lb/week.

```
slope_per_day = linear regression of trend values over the lookback window
rate_%bw_wk   = (slope_per_day × 7) / current_trend × 100

Default lookback window = 14 days (setting: 7 / 14 / 21 / 28)
```

**Before the lookback window has filled** (the first 14 days), the rate comes from a straight line fitted to the raw weigh-ins so far, with its slope pulled toward flat by `Sxx / (Sxx + 7)` (Sxx = spread of the days, in day²). Two days in a row keep about 7% of the raw slope, a week of daily weigh-ins about 80%, two weeks about 97%. One noisy morning can't swing the arrow, but a real change shows from day 2. The EMA trend starts on that same line, at the lag an EMA settles into ((1 − α) / α days behind), rather than flat at the first weight. That keeps the hand-over to the trend's own slope smooth, and stops the rate reading low for the first few weeks while the EMA catches up.

### 5.4 Goal
| Goal type | Meaning |
|---|---|
| `lose` | Reduce weight toward a target |
| `gain` | Increase weight toward a target |
| `maintain` | Stay within ± a band around a target |

Target weight is optional for `lose` and `gain`. When it is set, the app shows the estimated time to reach it at the current rate.

## 6. The Arrow (Core Feature)

### 6.1 Arrow States
The arrow's state comes from **goal type + rate zone**.

**The user chooses their own optimal pace.** During onboarding they set an optimal range (min–max % BW/week), and they can change it in Settings at any time. The other zones are derived from it:

| Zone | Boundary |
|---|---|
| Maintenance (dash) | ± maintenance band (default ±0.15, adjustable) |
| Slow (right direction) | between the maintenance band and the user's optimal **min** |
| Optimal | between the user's optimal **min** and **max**. The min can't be inside the flat band |
| Too fast | beyond the user's optimal **max** |
| Slow (wrong direction) | between the maintenance band and the **red threshold** on the wrong side |
| Wrong way | beyond the **red threshold** on the wrong side |

The **red threshold** is set by the user (Settings → Arrow zones). By default it equals the user's optimal min, mirrored to the wrong side. A user who wants a stricter alarm can lower it, for example to 0.2% so that small gains on a cut show red sooner. A user who finds red too stressful can raise it. It can never be set below the maintenance band.

**Color language** (the same for every goal):
| Color | Meaning |
|---|---|
| 🟢 **Big green** | Right direction at the right pace. Celebrate |
| 🟩 Light green | Right direction, but slow |
| ⚪ Gray dash | Flat |
| 🟥 Light red | Wrong direction, but slow |
| 🔴 Red | Wrong direction, clearly |
| 🟠 Orange (warning) | Right direction, but too fast |

The tables below use example ranges of 0.5–1.0% (lose) and 0.25–0.5% (gain). They are only examples; the user's values replace them.

#### Goal = `lose`
| Rate (% BW / week) | State | Visual |
|---|---|---|
| > +0.50 | **Wrong way** | 🔴 Red arrow pointing up |
| +0.15 … +0.50 | **Slow gain (wrong way)** | 🟥 Light red arrow angled up |
| −0.15 … +0.15 | **Maintenance** | ⚪ Gray dash ( — ) |
| −0.50 … −0.15 | **Slow loss** | 🟩 Light green arrow angled down, no celebration |
| −1.00 … −0.50 | **Optimal** | 🟢 **Big green arrow** pointing straight down, with celebration |
| < −1.00 | **Too fast** | 🟠 Orange arrow pointing straight down, with a warning |

#### Goal = `gain` (mirror of `lose`)
| Rate (% BW / week) | State | Visual |
|---|---|---|
| < −0.25 | **Wrong way** | 🔴 Red arrow pointing down |
| −0.25 … −0.15 | **Slow loss (wrong way)** | 🟥 Light red arrow angled down |
| −0.15 … +0.15 | **Maintenance** | ⚪ Gray dash |
| +0.15 … +0.25 | **Slow gain** | 🟩 Light green arrow angled up, no celebration |
| +0.25 … +0.50 | **Optimal** | 🟢 **Big green arrow** pointing straight up, with celebration |
| > +0.50 | **Too fast** | 🟠 Orange arrow pointing straight up, with a warning |

#### Goal = `maintain`
For `maintain`, "flat" is the goal, so the celebrating arrow points **sideways** (→) instead of showing a dash.

| Condition | State | Visual |
|---|---|---|
| Trend within ± band (default ±1.5%) of target **and** rate within ± maintenance band | **On target** | 🟢 **Big green arrow pointing sideways (→)**, with celebration |
| Trend inside band but drifting (rate beyond the maintenance band) | **Drifting** | 🟥 Light red arrow angled in the drift direction |
| Trend outside band and moving further away | **Off target** | 🔴 Red arrow angled away from target |
| Trend outside band but moving back toward target | **Returning** | 🟩 Light green arrow angled toward target |

### 6.2 Arrow Angle
The arrow always points to the right, like a trend line read left to right. Its **angle maps continuously to the rate** up to the slowest optimal pace: horizontal (→) is flat, and it tilts until it points **straight down (−90°) for Optimal loss or straight up (+90°) for Optimal gain**. The whole optimal zone is vertical. **Too fast** stays vertical too; it is told apart by its orange warning color, not by angle. Wrong-way rates tilt on the same scale. (For `maintain`, straight up or down is 1% BW/week, and the on-target arrow sits at or near horizontal.)

### 6.3 Hysteresis (prevent flicker)
When the rate sits near a zone boundary, the state could flip every day. Rules:
- A state change needs the rate to pass the boundary by **≥ 0.05% BW/week**, **or** to stay past it for **2 consecutive weigh-ins**.
- The celebration animation plays only on a **transition into** Optimal (or On target for `maintain`), plus at most once per day on the first app open while in that state.

### 6.4 Calibrating State
The arrow needs enough data before it can mean anything.
- **Day 1** (one weigh-in): a dimmed gray arrow headed *"Calibrating"*, with *"Log again tomorrow and your arrow goes live."*
- **From day 2** the arrow is live, using the early rate (§5.3). Until there are **5 weigh-ins over 7 days** a note reads *"Early read, day 2 of 7. The arrow firms up as you log."* The arrow itself is not dimmed, and celebrations play.
- If the lookback window has fewer than 4 weigh-ins (sparse logging), show the arrow at reduced opacity with *"Low confidence: log more often"*.

### 6.5 Celebration
- **Style:** Poster. The home screen's top block fills with the arrow's tone, and a flat arrow sits on it. The headline is the state in heavy uppercase type (for example, "OPTIMAL LOSS."), and it stamps in word by word. Each beat has a haptic.
- **On fire (Optimal and On target):** the block is ink (#111111) and the arrow is bright green. Once the entrance motion ends, the arrow catches fire: a cel-style flame trail behind its tail (three hand-drawn frames at ~8 fps), sparks thrown back off it, speed streaks rushing past the block the other way, and a small 3 px jitter. The headline ends in a green period. Under it, a ruled line shows the rate, "a week", and the user's zone (or band, for `maintain`). The streak row has a flickering flame.
- **Other states:** a pill above the headline names the situation, with an icon (Too slow, Ease off, Wrong way, Maintenance…). A subline gives the rate and a short verdict, and a plain sentence under the numbers says what it means. The flat state shows a gray arrow pointing right, headed "Holding steady". Slow in the right direction is the one light block: pale green with an ink arrow and ink type.
- **Optimal loss: Noise Breaker.** The arrow drops in and slams a black "SCALE NOISE" slab twice. The first hit cracks it (medium tap). The second shatters it, and the halves fall off the bottom (heavy tap) with flat confetti. The headline stamps into the gap (two rigid taps), then a "success" notification plays.
- **Optimal gain: Plateau Breaker.** The mirror image: the arrow punches up from below through a "PLATEAU" slab, and the pieces fly out of the top.
- **On target (`maintain`):** the arrow slides in flat from the left, sticks with a wobble and throws confetti.
- **Too fast: Brake.** Never celebrated. The arrow drops in hard and rattles while speed lines stream past (ticks). Then the block snaps from green to the orange warning color with a double blink (warning haptic), and the headline stamps in. No confetti and no streak. A supportive message follows, such as *"You're losing faster than your 1%/week limit. Consider eating a bit more to protect muscle."* (the number shown is the user's own optimal max).
- **Other states:** the block fills and the arrow drops into place with a light tap.
- **Reduced motion:** no slams, slabs, particles or streaks; the fire holds still on one frame. Everything appears in place, and the success (or warning) haptic still plays.
- **Streak:** a "Days on pace" row (or "Days holding steady" for `maintain`) whose number rolls over from yesterday's count once the rest of the screen has risen in.

## 7. Screens

### 7.1 Home
```
┌─────────────────────────────┐
│                             │
│ (▮▮▮)                (⚙)    │  ← round History and Settings buttons
│                        ↓    │  ← green arrow riding a fire trail (ink block when on pace)
│ OPTIMAL                     │
│ LOSS.                       │  ← state as a stamped headline
│ ─────────────────────────── │
│ −0.70% a week  zone −0.5…−1 │
├─────────────────────────────┤
│ 82.4 KG TREND               │  ← paper: big trend number
│ ─────────────────────────── │
│ Scale today        83.1 kg  │  ← de-emphasized rows between rules
│ Days on pace            12  │
│ To reach 78 kg   ~9 weeks   │
│                             │
│      ( + Log weight )       │
└─────────────────────────────┘
```
- The scale weight is visually secondary on purpose.
- With the Labs option on (§18), a tab bar along the bottom switches between *Arrow* (Home) and *Steps*, which shows today's steps in the tab. Until it's been set up, on an iPhone with a `lose` goal, the tab bar is there too (*Steps* opens the setup) and a card under the numbers offers it (*Try Steps*, after the first weigh-in). *Not now* puts both away; once set up and switched off, neither shows.
- Optional setting: **"Hide scale weight"**, which shows only trend and rate. This helps users who find raw numbers stressful.

### 7.2 Log Weight
- Opens with a number pad pre-filled with the last value, so a typical entry only changes the last 1–2 digits.
- Date and time default to now. A day stepper (‹ Today ›) handles back-dated entries, keeping the current time of day. A full date/time picker can come later.
- −/+ buttons step the value by 0.1. A decimal comma is accepted as well as a point.
- Values outside 20–400 kg are rejected as typos.
- Optional note.
- **Outlier check:** if the entry differs from the trend by more than 3%, ask *"That's a big jump from your trend. Save anyway?"* to catch typos such as 8.24 vs 82.4.
- If Health write-back is on, the manual entry is also written to Apple Health / Health Connect (see §8).

### 7.3 Chart
- Raw weigh-ins as faint dots and the trend as a bold line.
- A shaded **"optimal corridor"** projected forward from the start of the current window, showing where the trend would be at the min and max optimal rates.
- Target weight shown as a horizontal line.
- Range selector: 2W / 1M / 3M / 6M / 1Y / All.
- Background tinted by arrow state over time, so you can see which periods were on pace.

### 7.4 History
- A reverse-chronological list showing date, scale weight, trend at that point, and the difference from trend.
- Tap a row to edit it (weight, day, note), exclude it from the trend, or delete it (with confirmation). Swipe actions can be added later as a shortcut. All trend values after the edited date are recomputed.
- Each entry shows a small source badge (manual, Apple Health, Health Connect, import). Entries that came from Health can be **excluded** but not edited, because Health owns that data.

### 7.5 Settings
| Section | Setting | Default |
|---|---|---|
| **Goal** | Goal type | `lose` |
| | Target weight | (none) |
| | Maintain band | ±1.5% |
| **Pace** | Optimal range: min and max (% BW/week), set per goal type | chosen by user in onboarding |
| **Arrow zones** | A vertical slider from +1.5% to −1.5% BW/week, with stage names on the left and a draggable tab at each cutoff on the right, in 0.05 steps. Lose and gain have five tabs: wrong way starts (the red threshold), the maintenance band's top and bottom (they move together), optimal starts (optimal min) and too fast starts (optimal max). Maintain has the two maintenance-band tabs | see below |
| | Maintenance band (the dash zone) | ±0.15% BW/week |
| | Red threshold: how far the trend can move the wrong way before the arrow turns from light red to red | same as the optimal min |
| | Rate display unit | % BW/week |
| **Trend** | Smoothing method | EMA |
| | EMA α or SMA window | 0.10 / 7 days |
| | Slope lookback window | 14 days |
| | Same-day weigh-in rule | first |
| **Display** | Units | kg / lb (from locale) |
| | Hide scale weight | off |
| | Celebrations (animation and haptics) | on |
| **Reminders** | Daily weigh-in reminder | on, 07:00 |
| **Data** | Import CSV, Export CSV, Delete all data | (none) |

Settings changes are collected in a draft and saved with a **Save changes** button, so goal validation and the over-1% warning (§7.5.2) run once, on save. The warning comes back only when the fastest pace or the goal type changed.

**Built so far:** Goal, Pace (preset chips), Arrow zones (vertical slider), Trend, Units, Hide scale weight, Health, Export CSV, Delete all data. **Still to come:** Celebrations, Reminders, CSV import.
| **Labs** | Steps to goal (iPhone only, §18) | off |
| **Health** | Read weight from Apple Health / Health Connect | on if permission granted |
| | Write manual entries back to Health | on |
| | Re-import full history | (action) |

#### 7.5.1 Choosing a pace
The user sets their own optimal range; the app does not impose a default. The pace picker has:
- **The arrow-zones slider** (§7.5) sets the slowest and fastest optimal pace with its "optimal starts" and "too fast starts" tabs, in 0.05 steps. Each tab is an adjustable control for screen readers. Onboarding uses the preset chips only.
- **Live translation** next to the sliders, in the user's own numbers. Example: *"At 82 kg, that's 0.41–0.82 kg per week"* and *"~9–18 weeks to 78 kg"*.
- **Optional quick-pick chips** that only fill in the sliders and can be adjusted afterward. They are labeled *Gentle* (lose 0.25–0.5 / gain 0.15–0.25), *Moderate* (lose 0.5–1.0 / gain 0.25–0.5), and *Fast* (lose 0.75–1.25 / gain 0.5–0.75).

#### 7.5.2 Over-1% warning
If the optimal **max** is set above **1.0% BW/week in either direction** (lose or gain):
- The slider track past 1.0% turns amber while dragging.
- On save, a confirmation dialog appears:
  - **Lose:** *"Losing more than 1% of your body weight per week increases muscle loss and makes it harder to keep the weight off. Keep this pace?"*
  - **Gain:** *"Gaining more than 1% of your body weight per week usually adds mostly fat rather than muscle. Keep this pace?"*
  - Buttons: **Keep it** / **Go back to 1%**
- After the user confirms, a small amber caution tag ("Above 1%/week") stays next to the pace in Settings and on the chart's optimal corridor. The app does not keep nagging after that.
- The warning comes back if the user changes the pace again.

### 7.6 Onboarding (short steps)
Units come before the goal, because the target weight is typed in the user's unit.
1. "The scale lies day to day. The trend doesn't." (short explanation, plus the "not medical advice" note)
2. **Connect Health** (skipped where there is no health store, e.g. web or iPad). Ask for Apple Health / Health Connect permission to read weight. If the user grants it, import their history. If that history is long enough, the arrow skips the calibrating state and is live right away.
3. **Units**, plus current weight if there is no data yet (optional; it becomes the first weigh-in).
4. **Goal** (lose / gain / maintain) and target weight (optional, but required for `maintain`). A hint appears if the target is on the wrong side of the current weight.
5. **Pace** (see §7.5.1), with the over-1% warning if it applies (§7.5.2). For `maintain`, the band was already set on the goal step, so this step only explains what "steady" means.
6. **Reminders** *(once reminders exist)*. Smart-scale users get a "remind me only if no weigh-in synced by 10:00" option.

The home screen redirects to onboarding until it is finished.

## 8. Health Integration

| Platform | API | Data type |
|---|---|---|
| iOS | Apple HealthKit | `HKQuantityTypeIdentifierBodyMass` |
| Android | **Health Connect** | `WeightRecord` |

> **Note on Google Fit:** Google has deprecated the Google Fit APIs in favor of Health Connect. Google Fit, Samsung Health, Withings, Fitbit, and most smart-scale apps write their data into Health Connect, so reading from Health Connect gets Google Fit weight data and more.

### 8.1 Read
- **Permissions:** read body weight only. The app asks for nothing else, unless the user turns on the Labs option (§18), which then asks to read steps and walking + running distance, and dietary energy only from someone who says they count calories.
- **First connection:** import all available weight history.
- **Ongoing sync:** pull new samples each time the app comes to the foreground. On iOS, also use a HealthKit background observer so the widget and reminders stay current. On Android, use the Health Connect changes token to fetch only what changed. *(Built: foreground sync with the HealthKit anchor and the Health Connect changes token. The iOS background observer waits for the widget and reminders.)*
- **History limit (Android):** the app also asks for `READ_HEALTH_DATA_HISTORY`; without it Health Connect only returns the 30 days before permission was first granted.
- **Deduplication:** each Health sample is stored with its external ID. Re-syncing never creates duplicates. Samples deleted in Health are also deleted locally.
- **Multiple sources** (for example, a smart scale *and* manual entries in Health): the same-day rule (§5.2) picks one value per day.

### 8.2 Write
- Manual entries are written to Health as body-weight samples (when write-back is on).
- The app records the external ID it gets back. When that sample comes back in a later sync, the app recognizes it as its own and does not import it twice.
- Health samples can't be edited, so editing the weight or day of a written-back entry deletes the old sample and writes a new one. Deleting the entry deletes its sample too. Entries logged before Health was connected are not written back.
- A sample deleted in Health unlinks the manual entry; the entry stays.

### 8.3 Permission denied or revoked
- The app works fully with manual entry only.
- Settings shows "Health: not connected", with a button that opens the system permission screen.
- Data already imported is kept, and the user can delete it. iOS never reports a denied *read* (it just returns no samples), so an empty full re-import is not treated as "everything was deleted".

## 9. Data Model

```ts
WeighIn {
  id: uuid
  timestamp: ISO8601 (with tz offset)
  weightKg: number           // canonical storage unit
  source: 'manual' | 'apple_health' | 'health_connect' | 'import'
  externalId?: string        // HealthKit UUID / Health Connect record id
  originApp?: string         // e.g. "Withings", "Google Fit" (shown in History)
  note?: string
  excluded: boolean          // user-flagged outlier; ignored by trend
}

Goal {
  type: 'lose' | 'gain' | 'maintain'
  targetKg?: number
  targetBandPct: number      // maintain: ± % of target that counts as on target, default 1.5
  startedAt: ISO8601
  optimalMinPct: number      // user-chosen, % BW/week (magnitude)
  optimalMaxPct: number
  flatBandPct: number        // dash zone, default 0.15
  redThresholdPct?: number   // light red → red boundary on the wrong side; unset = optimalMinPct
  aboveLimitAcknowledged: boolean // user confirmed the >1%/week warning
}

Settings {
  unit: 'kg' | 'lb'
  smoothing: { method: 'ema', alpha: number } | { method: 'sma', windowDays: number }
  slopeLookbackDays: 7 | 14 | 21 | 28
  sameDayRule: 'first' | 'last' | 'average'
  hideScaleWeight: boolean
  celebrations: boolean
  reminder: { enabled: boolean, time: 'HH:mm', onlyIfNoSync: boolean }
  health: { read: boolean, writeBack: boolean, lastSyncToken?: string }
  labs: { steps: StepsSettings }   // §18
}

StepsSettings {
  on: boolean                // default false
  startDate?: local date     // set the first time it's turned on; editable
  view: 'number' | 'plates'
  setUp?: boolean            // the setup was finished
  inviteDismissed?: boolean  // Home's offer was put away
  countsCalories?: boolean   // unset until asked; only true reads calories eaten
  stepPlan?                  // steps a day
  foodLess?                  // kcal a day less than now, for someone who doesn't count (negative is more)
  caloriePlan?               // kcal a day, only used while countsCalories and food is logged
  heightCm?, birthYear?, sex?, country?
  celebrated: string[]       // achievements whose unlock moment has been shown
  model?                     // the learned estimate, kept for a week
}
```

Stored preferences are merged over the defaults at every level, so a setting added later keeps its default. Daily steps, distance and calories are not stored: they are read from Health each time.

Trend values are **derived**. They are recomputed from weigh-ins and cached, never treated as the source of truth, so any edit, delete, or settings change recomputes them correctly.

## 10. Edge Cases

| Case | Behavior |
|---|---|
| Long gap (for example, a 2-week vacation) | Time-aware EMA handles it. After a gap longer than 7 days, show a "Welcome back" message and mark the arrow low-confidence until 3 new weigh-ins |
| Back-dated entry | Insert in order and recompute the trend from that point |
| Unit switch | Display only. Stored data is unchanged |
| Goal changed mid-way | Keep history. Zones switch immediately and the chart marks the goal change |
| Target reached | Prompt: "You hit your target 🎉 Switch to maintain?" |
| Clear typo (more than 3% off trend, or physiologically implausible) | Confirm before saving. The entry can be flagged `excluded` later |
| Daylight saving or timezone travel | Group days by the local calendar date at the time of the weigh-in |
| Smart scale logs someone else's weight (shared scale) | Outlier check flags it. The user can exclude it, and can also exclude a whole source app in Settings |
| Health sample edited or deleted in another app | Mirrored on the next sync, and the trend is recomputed |

## 11. Non-Functional Requirements

- **Platforms:** iOS 16+ and Android 10+
- **Offline-first:** works fully without network
- **Privacy:** no analytics in v1 unless they are opt-in. Health data never leaves the device except through user-initiated export
- **Performance:** cold start to arrow in under 1.5 s. Full trend recompute for 5 years of daily data (about 1,800 points) in under 50 ms
- **Accessibility:** arrow states must not rely on color alone. Shape and angle differ, and each state has a text label and screen-reader description (for example, "Optimal loss, down 0.7 percent per week"). Support Dynamic Type. Use a colorblind-safe palette. Red vs. green is the classic colorblind problem, so the light and full tints must also differ in brightness, and the red arrows use a different fill (outlined, or with a ✕ badge) from the green ones
- **Localization-ready:** all strings externalized, and locale-aware number formatting (decimal comma)
- **Cost:** free to users and free to run. No servers, no third-party paid services. The only costs are store fees (Apple Developer Program, Google Play registration)
- **Open source:** the code is public on GitHub under the **MIT License** (see §13.1)

## 12. Disclaimers and Safety
- Show a clear "not medical advice" note in onboarding and on the About screen.
- Warn when the optimal pace max is above 1% BW/week in either direction (§7.5.2).
- Never show celebration visuals for the "too fast" state.
- Never show or suggest a calorie plan below the floor, and say to talk to a doctor before going lower (§18.3).

## 13. Tech Stack (decided)

| Concern | Choice | Why |
|---|---|---|
| Framework | **Expo (React Native) + TypeScript**, using **development builds** (not Expo Go) | One codebase for iOS and Android. Development builds are needed for the native HealthKit and Health Connect modules |
| Navigation | `expo-router` | File-based routing, standard for Expo |
| Storage | `expo-sqlite` | Local, reliable, easy CSV import and export |
| Arrow, charts, confetti | `@shopify/react-native-skia` + `react-native-reanimated` | GPU-drawn custom arrow, smooth angle animation, particles |
| Apple Health | `@kingstinct/react-native-healthkit` | Actively maintained, TypeScript-first, has an Expo config plugin, supports background observers |
| Health Connect | `react-native-health-connect` + `expo-health-connect` config plugin | Standard Health Connect binding for React Native |
| Notifications | `expo-notifications` | Local daily reminders, no push server needed |
| Haptics | `expo-haptics` | Celebration tap |
| Widgets (v1.1) | iOS: WidgetKit (Swift) via `expo-apple-targets`; Android: `react-native-android-widget` | Widgets have to be native on iOS |
| Testing | Jest for the trend and zone engine; Maestro for end-to-end flows | The math is the product. It must be correct |
| Builds | EAS Build (free tier) | Can build iOS apps without owning a Mac |

The **trend and arrow engine** is a pure, framework-agnostic TypeScript module (`weighIns + settings → trend series + rate + arrowState`) with no React or native imports. That makes it easy to test and to reuse in widgets.

### 13.1 Open Source
- **License: MIT.** It is simple and widely understood, and it is compatible with App Store distribution. (GPL has known conflicts with Apple's App Store terms.)
- **No secrets in the repo.** There are no API keys, because there is no backend. Signing credentials live only in EAS, never in git.
- **CI:** GitHub Actions (free for public repos) runs type checks, lint, and the engine's unit tests on every pull request.
- **Repo files:** `README.md`, `LICENSE`, `CONTRIBUTING.md`, `SECURITY.md` (how to report a vulnerability privately), and issue and pull-request templates.
- **Privacy statement:** the README and the store listing say plainly that no data leaves the device, and that anyone can check this in the code.

## 14. Roadmap

### MVP (v1.0)
- Manual logging, history edit and delete
- **Apple Health and Health Connect: read, write-back, history import, deduplication**
- EMA trend, rate, arrow with all states, hysteresis, calibrating state
- Home, Log, Chart, History, Settings, Onboarding
- User-chosen pace with the over-1% warning
- Daily reminder (with "only if no sync")
- CSV import and export

### v1.1
- Home-screen widget showing the arrow
- Streaks and milestone celebrations

### Later
- Apple Watch and Wear OS complication
- Optional encrypted cloud backup
- Body-fat % trend, if the scale provides it
- Diet-phase planning (for example, "12-week cut then 2-week diet break")

## 15. Success Metrics
The app has no analytics, so these can only be measured through opt-in feedback or store reviews. They describe what "working" means:
- Users who log 5 or more weigh-ins are still logging at day 30
- Median log time under 5 s
- Weekly-active users open the app 4 or more days per week

## 16. Decisions Log
| Date | Decision |
|---|---|
| 2026-10-21 | Stack: Expo + TypeScript with development builds |
| 2026-10-21 | Health data: Apple HealthKit + Health Connect (replaces the deprecated Google Fit APIs) in the MVP |
| 2026-10-21 | Pace: chosen by the user, no imposed default. Warn above 1% BW/week in either direction |
| 2026-10-21 | Business model: completely free, no ads or IAP, no backend |
| 2026-10-21 | Name: "Big Green Arrow" |
| 2026-10-21 | `maintain` goal: the celebrating big green arrow points sideways (→) when on target |
| 2026-10-21 | Slow movement gets light tints: light green when slow in the right direction, light red when slow in the wrong direction |
| 2026-10-21 | Open source under the MIT License |
| 2026-10-21 | Flat (dash) zone is ±0.15% BW/week by default and adjustable |
| 2026-10-21 | Red threshold (light red → red) is set by the user. Default: the optimal min, mirrored |
| 2026-10-21 | Arrow angle: optimal max at 60°, vertical at 1.5× optimal max. Time-to-target hidden while flat |
| 2026-11-03 | Design language: Poster (state-colored hero block, flat white arrow, Archivo Black headlines, paper and ink) |
| 2026-11-03 | Arrow angle: vertical from the optimal min, so Optimal points straight down or up; Too fast stays vertical and turns orange. Replaces the 60° rule |
| 2026-11-03 | Celebrations: Noise Breaker (loss), Plateau Breaker (gain), stamp (maintain); Brake warning for too fast |
| 2026-11-03 | Arrow zones edited with a vertical multi-tab slider in Settings |
| 2026-11-09 | Optimal and On target use the "on fire" hero: ink block, green arrow on a cel-style fire trail. Other states get a chip, a subline and a plain-language sentence |
| 2026-11-09 | Faster calibration: the arrow is live from day 2 using a shrunk early rate; "early read" until 5 weigh-ins over 7 days. Replaces the 5-weigh-ins/7-days calibration gate |
| 2026-12-01 | Labs: optional features, off by default, in Settings. First one: Steps to goal (§18), iPhone only. It may read daily steps, walking distance and a calorie total from Health; no food logging. Changes the v1 non-goals |
| 2026-12-06 | Steps works without counting calories: calories are read only from someone who says they count, food is planned relative to now, and stopped or patchy logs fall back to the weigh-ins. Steps becomes a tab beside the arrow, with a setup and a Home offer. *What changes it* replaces Path, Why it moved and Out of reach; the time map turns to steps across, food up |
| 2026-10-21 | Storage: SQLite (`expo-sqlite`), schema versioned with `PRAGMA user_version`. Preferences stored as JSON values per key |
| 2026-10-21 | Onboarding order: intro → units → goal → pace. Pace uses steppers with preset chips instead of sliders |
| 2026-10-21 | The rate is hidden while calibrating; a rate from a few points is noise (calibrating is now day 1 only, see 2026-11-09) |

## 17. Open Questions
1. **Optimal / On target celebration animation:** a first Duolingo-style pass is in (§6.5, 2026-10-21). It still needs tuning on a real device, especially the haptic feel on Android. It is drawn with plain Views; moving it to Skia (§13) is still open.

## 18. Labs: Steps to goal

An optional part of the app that counts the steps toward a weight-loss goal and says how far it still is, as a range. Off by default and visible in Settings → Labs. iPhone only for now; hidden on Android, web and iPad. With it off nothing changes, and no new permission is asked.

### 18.1 Data
- The first time it's turned on, a five-step setup explains it, asks height, birth year and sex, asks *"Do you count calories?"*, then asks Apple Health for **read** access to steps and walking + running distance, plus dietary energy only for a *Yes*. Last, it picks a daily step goal and shows the month that goal gives. Weight-only users never see a Health prompt. Nothing is written, and nothing leaves the phone.
- Read per **local calendar day** (midnight to midnight) with HealthKit's daily statistics (cumulative sum), which count what the phone and the Watch both recorded once. Raw samples are never added up.
- A day Health has nothing for is empty, not zero. Calories under 800 a day count as partly logged and are skipped.
- iOS never reveals a denied read, so no steps at all shows *"No steps yet, check permissions"* with a button to the Health app.
- The total counts from the day the option was turned on (editable).
- Height, birth year and sex are typed in the setup (or Labs) and used only for the burn estimate. Without them, steps show but no forecast. They are not read from Health, to keep the permission prompt small.

### 18.2 Estimate
Only for a `lose` goal with a target weight. Pure functions in `src/engine/steps`.

```
rmr      = 10·kg + 6.25·cm − 5·age + (male 5, female −161)
burn     = 1.2·rmr + offset + eff·0.5·kg·km          eff ∈ {1, 0.86, 0.72}
a        = 12 + eff·0.5·steps·kmPerStep
b        = 1.2·(6.25·cm − 5·age + c) + offset
levelOff = (kcal − b) / a
days     = (7700/a)·ln((W0 − levelOff) / (goal − levelOff))      unreachable when levelOff ≥ goal
```
- `W0` is the trend weight. `kmPerStep` is measured from the last 28 days, with 0.414·height as the fallback.
- **Range:** all the walking counts, down to 72% of it (the body offsets about 28% on average), combined with what hasn't been learned yet. Never a single date without its range nearby.
- **Learning:** starts from the formula. For someone who counts calories and is still logging (food on at least 60% of the last 14 days), mean intake and the weight's slope over the last 56 days give a personal `offset`, pulled toward zero by the slope's uncertainty, 7700·0.7/√Sxx kcal a day (about 190 at 3 weeks, 45 at 8; wider with gaps). Everyone else, and anyone whose logging stopped or turned patchy, gets intake inferred from the weight's slope instead. So no food data, stopped logs and patchy logs all still give a forecast.
- **What it assumes each day:** the user's plan: their daily steps, plus food relative to what the weigh-ins say they eat now (*as now*, *100 less*) for someone who doesn't count, or a calorie plan for someone who does and is still logging. With no plan, what they eat and walk now (last four weeks). Food is never planned below the floor. With a plan, a line points out where the last four weeks lead if that is clearly later or levels off short.
- Someone who doesn't count calories never sees a calorie number: food is *"as now"*, *"100 less"* (about a spoon of oil), walking energy is in kilos.
- No forecast before weigh-ins on **14 days**. Learned again at most **once a week**, so it doesn't jump; in between it counts down. Changing the plan or goal shows at once.

### 18.3 Calorie floor
The larger of 90% of resting burn (rounded to 50) and 1,500 (male) or 1,200 (female). A cautious heuristic, not medical guidance. No plan, map position or suggestion goes below it. For someone who counts, the UI says *"Talk to a doctor before going lower"*; for someone who doesn't, the map simply stops at *too little food*. The estimate is for adults.

### 18.4 Screens
| Screen | What it shows |
|---|---|
| Setup | Five steps, one route: what it is, about you, *Do you count calories?*, Apple Health (what's read and what isn't asked), daily steps with the month they give. Also from Labs → *Run setup again*, and from the Steps tab before it's set up |
| Steps (tab) | Today's steps against the daily goal, with a bar and the minutes of walking left. The month the goal weight is reached on the plan, its range, and *See what changes it*. For someone who doesn't count calories, a line says it works without calorie data. Rows to This week, Time map (always; until there's a forecast it says what it waits for: weigh-ins, the profile, a goal, steps), Walked so far, Achievements. A one-time *Do you count calories?* card for anyone who turned it on before the setup existed |
| What changes it | When the goal is reached as now, walking more (the next round thousand a day, and 2,000 beyond it), eating 100 or 200 less (or fewer calories), the first walk and 100 less together, and the user's plan, each with its month, how much sooner, and a bar. A tap makes it the plan. Below: what one lazy day or one feast costs, and the steps to walk a feast back |
| Time map | Steps a day across, food up the side (less food higher), with filled bands of months to the goal, a hatched area where weight levels off short of it and a hatched strip of too little food. A dashed line and ring mark now, a puck the plan. Up and right is sooner. Dragging or the steppers try a plan; nothing is saved until *Make this my plan*. Food is *as now / 100 less* or calories, by whether the user counts. Bounds and bands come from the person's own numbers |
| This week | The last 7 full days as bars against the daily goal, what they did to the date (*On track*, *2 days sooner*), the finish month, and food over or under plan only for someone who counts |
| Walked so far | Total steps and walking energy (calories for someone who counts, kilos otherwise), or a plate per kilo between the starting trend weight and the goal (7,700 kcal each). Today, last 7 days, distance, best day |
| Too little data | Today's steps and the weigh-ins still needed, as dots, with no estimate |
| Achievements | 30, worked out from the days walked. No streaks: a missed day loses nothing. Four are hidden until earned. Once celebrated, one stays done |
| Planet | Real distances, each checked against a source noted beside it in `planet.ts`. The user's own country comes from a small table |
| Unlock | The plate stamps down with a heavy tap, once per achievement. Reduced motion: everything in place, and the success haptic |

For `gain` and `maintain`, steps and achievements show without a forecast.
