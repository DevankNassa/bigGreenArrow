# Big Green Arrow

A free, open-source weight tracker that ignores the day-to-day noise of the scale. It shows your **trend weight** and how fast that trend is moving. One big arrow tells you whether you're on track for your goal and whether your pace is healthy.

- 🟢 **Big green arrow**: right direction, at the pace you chose
- 🟩 **Light green**: right direction, but slow
- ⚪ **Dash**: flat
- 🟥 **Light red / 🔴 red**: going the wrong way
- 🟠 **Amber**: right direction, but too fast

No accounts, no ads, no servers. Your data stays on your phone. See [SPEC.md](SPEC.md) for the full product spec.

> **Status:** early development. You can set up your goal and pace in onboarding, log weigh-ins, see your trend and animated arrow, and edit, exclude or delete past entries in History. Settings let you change your goal and pace later. Weigh-ins sync from Apple Health / Health Connect, and manual entries can be saved back. **Labs** (Settings, off by default, iPhone only) has *Steps to goal*: it counts your steps and estimates how far your goal still is. Reminders are next.

## Development

Requires Node 22+ (Node 24 LTS recommended).

```bash
npm install
npm test            # unit tests (engine, storage, helpers)
npm run typecheck   # run `npx expo start` once first so it generates expo-env.d.ts
npm run lint
npx expo start      # dev server: press a for Android, w for web, or scan the QR code with Expo Go
```

Health sync uses native modules that aren't in Expo Go. To try it, use a development build (`npx expo run:ios` / `npx expo run:android`) or a TestFlight build.

The web build is only for development. It stores data in the browser with SQLite compiled to WebAssembly, which is why `metro.config.js` sets cross-origin isolation headers.

### Project layout

| Path | What it is |
|---|---|
| `src/engine/` | The trend and arrow engine: pure TypeScript, no React or native imports. Weigh-ins + settings → trend, rate, arrow state. `steps/` holds the Labs estimate |
| `src/app/` | Screens (Expo Router) |
| `src/data/` | On-device storage: SQLite schema and migrations, weigh-ins, preferences |
| `src/health/` | Apple Health / Health Connect sync: one adapter per platform, plus the merge rules (dedupe, deletions, write-back). Daily steps, distance and calories for Labs |
| `src/lib/` | Small app helpers: dates, weight input parsing, labels |
| `src/components/` | UI components, including the arrow |
| `src/demo/` | Sample histories for trying the arrow and every Steps screen (`/demo` in a development build) |

The engine is the heart of the app. Every rule in it (smoothing, rate, zones, anti-flicker, confidence) has unit tests in `src/engine/__tests__/`.

## Privacy

Big Green Arrow has no backend and collects no analytics. Health data is read from Apple Health / Health Connect with your permission, and only leaves your device when you export it yourself. The app reads body weight; if you turn on *Steps to goal* in Labs it also reads steps and walking distance, and calories eaten only if you say you count calories. Those daily numbers are never stored or exported; only the estimate worked out from them is kept on your phone. The code is public so anyone can check this.

## Disclaimer

Big Green Arrow is not medical advice. Talk to a healthcare professional before starting a diet or weight-change plan.

## License

[MIT](LICENSE)
