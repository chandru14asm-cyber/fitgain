# FitGain for iPhone (and Android)

FitGain is a private, offline nutrition, home-workout and weight-gain tracker. It is a native app built with React Native and Expo. It is not a website, PWA or WebView, and the installed app needs no server, VPS or dev server. All data stays on the phone. There is no account, no cloud, no ads and no analytics.

It comes pre-configured for one person: male, 185 cm, 59.5 kg, lean build, targets 65 → 70 → 75 kg, home workouts with two 5 kg dumbbells, a South Indian vegetarian diet with eggs and dairy, INR prices, Asia/Kolkata time, and English and Tamil. Age and activity level are asked on first launch. Everything else can be changed under **More**.

> FitGain gives general nutrition and fitness estimates. It is not medical advice or a medical device.

**Important:** FitGain keeps your data only on the phone. **Deleting the app deletes its data, including progress photos**, unless you exported a backup (More → Backup & restore).

---

## Contents

1. [What's in the app](#whats-in-the-app)
2. [Install on your iPhone](#install-on-your-iphone)
3. [Install on Android](#install-on-android)
4. [Developer setup](#developer-setup)
5. [Builds: dev, internal, TestFlight, App Store, APK, AAB](#builds)
6. [How the numbers are calculated](#how-the-numbers-are-calculated)
7. [Data, storage and security](#data-storage-and-security)
8. [Testing](#testing)
9. [Status: completed, incomplete, unverified](#status-completed-incomplete-unverified)
10. [Maintenance guide](#maintenance-guide)

---

## What's in the app

**Five tabs:** Home, Nutrition, Workout, Progress, More.

- **Home:** current weight, gained, remaining, BMI, calorie and protein rings, carbs and fat bars, water, meal timeline with the next meal, today's workout, sleep, daily completion score, a 7-day bar, top recommendations and quick actions.
- **Nutrition:** the 7-day plan repeats every week. Tick items, mark a meal complete, partly eaten, skipped or replaced (swipe left on an item), add foods, change servings, edit meal times, edit the weekly template, and browse history. Every item shows quantity, kcal, protein, carbs, fat and fibre. Eaten amounts are kept separately from planned amounts. **Meal swaps:** every meal time (early morning, breakfast, mid-morning, lunch, evening, dinner, bedtime) has its own list of replacement meals, made from your weekly plan for that time plus built-in alternatives. Tap **Swap** on a meal to see only that meal time's options; single-food replacements are also limited to foods from the same meal time (or search any food). Food database with IFCT sources, units, raw/cooked, custom foods, a recipe builder, and **What should I eat now?** (rule-based, no paid AI, one tap to log).
- **Workout:** the Today tab follows the calendar: a week strip shows what each day is (strength, walk & mobility, easy run, active recovery or rest). Tap any day and **Change this day** to swap it for one date only (the weekly plan stays the same). If you missed a strength day in the last two days, it offers to do it today. A full-screen session with instructions, muscles, target vs actual reps, weight, rest countdown (with a notification if the app is in the background), live duration, previous performance, difficulty, RIR, pain, tempo, skip/replace, and finish. Every set is saved immediately, with haptics. Progress & PRs shows rule-based progressive-overload suggestions that change the plan only when you tap Apply. Weekly plan editor and exercise library.
- **Progress:** weight chart (1W, 1M, 3M, 6M, 1Y, custom) with 7-day average, a forecast shown separately as a dashed estimate, milestones, weekly and monthly change, BMI trend, energy reference, all weigh-ins; nutrition, water, sleep and workout charts; streaks calendar; body measurements (chest, waist, shoulders, biceps, forearm, thigh, calf) with appetite, energy, digestion and sleep-quality check-ins.
- **Progress photos:** in-app camera with front/side/back, rule-of-thirds grid, body framing guide, previous-photo overlay, self-timer, date stamp and the weight at that date. Compare side by side or with a drag slider. Photos stay inside FitGain. No body-fat estimation.
- **More:** grocery planner (today, tomorrow, 7 days; categories; inventory subtraction; to buy; estimated and actual cost in INR; purchased checkbox; daily, weekly and monthly spending; budget; cheaper alternatives; cooked → raw conversion), kitchen inventory, water, sleep, smart recommendations (approval required), weekly reports (PDF, CSV, JSON via the share sheet), notifications, settings, profile, nutrition targets (versioned), privacy & Face ID lock, backup & restore, and optional Apple Health / Health Connect.
- **Native extras (need a real build):** local notifications, Face ID / Touch ID app lock, Home Screen quick actions (long-press the icon: Log water, Log meal, Log weight, Start workout), iOS Home Screen widgets (small, medium) and Lock Screen widgets (circular, rectangular, inline).

---

## Install on your iPhone

There is no way to put an app on an iPhone without Apple code signing. **An unsigned IPA cannot be installed on an iPhone.** You have two options. Neither was done for you, because both need your Apple account, and option B costs money.

### Option A: free, with a Mac (app works for 7 days, then re-install)

You need a Mac with Xcode (free from the Mac App Store), your iPhone and a USB cable, and your free Apple ID.

1. On the Mac, install Node.js 22 (nodejs.org) and CocoaPods (`sudo gem install cocoapods` or `brew install cocoapods`).
2. Unzip `fitgain-native-source.zip`, open Terminal in that folder, and run:
   ```bash
   npm ci
   npx expo prebuild --platform ios
   ```
3. Change the bundle ID to something unique to you, because `com.fitgain.app` may already be taken. Edit `app.json` → `ios.bundleIdentifier`, for example `com.yourname.fitgain`. Then run `npx expo prebuild --platform ios --clean` again.
4. Open `ios/FitGain.xcworkspace` in Xcode.
5. In Xcode → Settings → Accounts, add your Apple ID.
6. Select the **FitGain** target → Signing & Capabilities → Team: *Your Name (Personal Team)*. Do the same for the widget extension target (named like `ExpoWidgetsTarget`).
7. Plug in the iPhone, unlock it, and tap **Trust**. On the iPhone, turn on **Settings → Privacy & Security → Developer Mode** and restart when asked.
8. In Xcode, choose your iPhone as the run destination, switch the scheme to **Release** (Product → Scheme → Edit Scheme → Run → Build Configuration → Release) so the app runs without a computer, and press **Run**.
9. On the iPhone, go to **Settings → General → VPN & Device Management**, tap your Apple ID, and tap **Trust**.

Limits of a free Apple ID: the app stops opening after **7 days**. Re-run from Xcode to refresh it; your data stays as long as you don't delete the app. Apple allows up to 3 sideloaded apps per device with a free account. HealthKit and App Groups (widgets) are supported on a free account. Push notifications are not, and FitGain doesn't use them; it only uses local notifications, so the push entitlement is removed (`plugins/withoutPushEntitlement.js`).

### Option B: paid Apple Developer Program ($99/year) with TestFlight, no Mac needed

Only do this if you decide it's worth the yearly fee. Nothing here was bought or signed up for.

1. Join the Apple Developer Program at developer.apple.com.
2. Create a free Expo account at expo.dev, then on any computer: `npm i -g eas-cli`, `eas login`.
3. In the project folder: `eas build --platform ios --profile production`. EAS creates the certificates and provisioning profile for you (it asks for your Apple ID login).
4. `eas submit --platform ios` uploads the build to App Store Connect.
5. In App Store Connect → your app → TestFlight, add yourself as an internal tester. Install **TestFlight** from the App Store on the iPhone and install FitGain from there. TestFlight builds last 90 days; uploading a new build refreshes it.

The EAS free plan includes a monthly allowance of cloud builds, so there is no extra fee for occasional builds. Check expo.dev/pricing for current limits.

App Store release (not done, needs your approval): fill in the App Store listing, privacy "nutrition label" (FitGain collects no data), screenshots and HealthKit usage text in App Store Connect, then submit for review.

---

## Install on Android

`FitGain-android-release.apk` is attached. It was built on a Linux machine and signed with the standard **debug key** (the Expo template default), which is fine for installing on your own phone but **not for Google Play**.

1. Copy the APK to the phone (USB, Google Drive, or email to yourself).
2. Tap it. Android asks to allow installs from that app (Files, Chrome, Drive); allow it.
3. Tap **Install**. Play Protect may warn about an unknown developer; tap **Install anyway**.

Android 8.0 (API 26) or newer is required. For Google Play you need your own upload key and an AAB: `eas build --platform android --profile production` (EAS can create and store the key), then upload in the Play Console. That needs a one-time $25 Play developer account and your approval.

## Notifications, pop-ups and achievements

- **Smart reminders (local, on the phone):** FitGain plans one-off notifications for the next few days from what you've actually logged, and re-plans every time you log something or open the app. A logged meal cancels its reminder, water reminders stop at your daily target, there's no workout reminder on rest days or after a workout, meal reminders follow changed meal times, quiet hours are respected, and two reminders never land in the same minute. Missing logs are never treated as missed meals: messages ask, they don't accuse.
- **Modes:** Minimal (meals, workouts, rest timer), Balanced (default: routine reminders and progress updates), Detailed (everything you've switched on, incl. recommendations and walk-day reminders). Every category, quiet hours, snooze length, sound, vibration, haptics, motivational messages, achievement animations, app-opening pop-ups, morning briefing, evening summary and weekly review can be changed in **More → Notification settings**.
- **Action buttons:** Log meal, Add water, Start workout, Snooze, Reschedule +1 h, View report, Dismiss. "Log meal" and "Add water" open a confirmation in the app; nothing is recorded without you confirming.
- **App-opening pop-ups:** one card at a time (bottom sheet), the most relevant one: meal not logged yet, morning briefing (once a day), workout still open, daily health check-in (energy, appetite, sleep quality, soreness), evening review, weekly summary, important recommendation, grocery/kitchen alert. Snooze, dismiss, or switch off nonessential kinds. Reopen the briefing, check-in or evening review from the notification centre.
- **Toasts with Undo:** meal saved, item eaten, water, weight, exercise set, personal record, grocery purchased, report generated, backup completed, targets reached, and errors. Success only shows after the save worked.
- **Achievements:** first meal, first workout, first weekly review, 7-day streak, consistent month, personal record, weight milestones (7-day average). Nothing rewards eating beyond your plan or fast gain.
- **Notification centre (bell on Home):** All, Unread, Upcoming, Achievements, Recommendations; mark read, mark all read, clear. History is stored in SQLite on the phone.
- **OS limits:** iPhone allows 64 pending notifications per app, so FitGain plans about 2–3 days ahead; open the app every couple of days to keep reminders flowing. Android may delay notifications a few minutes in battery saver/Doze. On iPhone, vibration follows the phone's own settings. Snooze/Reschedule/Dismiss buttons work with the app closed on Android (background task); on iPhone they work when iOS wakes the app, which is **not verified on a device yet**.

---

## Developer setup

Requirements: Node.js 22, npm. For iOS builds: a Mac with Xcode 26+. For Android builds: Android SDK (API 36/37, NDK 27.1) and JDK 17 (the React Native Gradle plugin requires a Java 17 toolchain).

```bash
npm ci
npm test               # unit tests (Vitest, real SQLite through node:sqlite)
npm run typecheck      # TypeScript, strict
npx expo start         # Metro for a development build (not Expo Go)
npx expo run:ios       # build + run a development build on a simulator or a connected iPhone (Mac only)
npx expo run:android   # build + run on an emulator or connected Android phone
```

Expo Go will not work, because the app uses native modules (HealthKit, Health Connect, widgets, quick actions). Use a development build (`expo run:*` or `eas build --profile development`).

Project layout:

| Path | What |
|---|---|
| `src/app/` | Screens (Expo Router). `(tabs)/` has the 5 tabs; other files are stack screens, modals and sheets. |
| `src/core/` | Platform-free logic shared with the web version: SQLite data layer, migrations, nutrition, meal log, grocery, workout progression, analytics, consistency, recommendations, reports, reminders, backup. Fully unit-tested. |
| `src/services/` | Native bridges: notifications, photos, files/share/PDF, Face ID lock, health, widgets, bootstrap. |
| `src/ui/` | Design system (kit, theme, charts, date picker) and feature components. |
| `src/widgets/` | iOS widget layouts (Expo Widgets + SwiftUI components). |
| `plugins/` | Config plugin that removes the push entitlement. |
| `tests/unit/` | Vitest tests. |

---

## Builds

| Build | Command | Notes |
|---|---|---|
| iOS dev build | `npx expo run:ios --device` (Mac) or `eas build -p ios --profile development` | Development client; needs signing |
| iOS internal (ad hoc) | `eas build -p ios --profile preview` | Paid account; register device UDIDs with `eas device:create` |
| TestFlight / App Store | `eas build -p ios --profile production` then `eas submit -p ios` | Paid account; never submitted without your approval |
| Android debug | `cd android && ./gradlew assembleDebug` | Needs Metro running |
| Android APK (standalone) | `cd android && ./gradlew assembleRelease` or `eas build -p android --profile preview` | Built here, debug-key signed |
| Android AAB (Play) | `eas build -p android --profile production` | Needs your upload key |

IDs: iOS bundle `com.fitgain.app`, Android package `com.fitgain.app`, App Group `group.com.fitgain.app`, URL scheme `fitgain://`. Change the IDs to your own before any store release (in `app.json`).

---

## How the numbers are calculated

- **Food values:** raw ingredients come from the Indian Food Composition Tables 2017 (IFCT, National Institute of Nutrition, Hyderabad), transcribed from the MIT-licensed `@ifct2017/compositions` dataset. Energy is IFCT kJ ÷ 4.184. Each food shows its IFCT code. Oats and sugar use USDA FoodData Central; toned milk, curd and soya chunks use typical Indian label values; all are marked. Dishes (idli, dosa, sambar, poriyals and so on) are computed from ingredient recipes with cooked yield and marked "recipe estimate".
- **BMI:** weight ÷ height², WHO adult categories, with a note that BMI doesn't measure muscle or fat. No body-fat estimation.
- **Maintenance estimate:** Mifflin–St Jeor × activity factor, shown only as a reference. Targets are never changed automatically.
- **Weekly gain:** difference of 7-day average weights (needs at least 3 weigh-ins per window). The forecast needs 10+ weigh-ins over 14+ days and is always drawn dashed and labelled as an estimate.
- **Consistency score (0–100):** calories 25, protein 20, meals 20, workout 15, water 10, sleep 10. Calories above 110% of target score lower, so overeating is not rewarded. Rest days are left out, not penalised.
- **Preloaded plan totals** (IFCT-based estimates): Mon 2829 kcal / 116 g protein, Tue 3109 / 110, Wed 2789 / 101, Thu 2873 / 122, Fri 3039 / 122, Sat 3016 / 105, Sun 2968 / 122. Wednesday is slightly under the 105 g protein target and the app suggests an addition. Fibre comes to 57–87 g/day (IFCT total dietary fibre), above your 25–35 g target; the app flags this instead of hiding it.
- **Progressive overload:** suggestions look at reps achieved, RIR, difficulty, pain, sleep and recent consistency, never the calendar alone, and only apply when you tap Apply.
- **Plateau rules:** if the 7-day average gains less than your minimum for 2 weeks while you logged food on 5+ days a week, FitGain first suggests eating the full plan, then +150–250 kcal. Raising the target needs your confirmation; past days keep their old targets.

---

## Data, storage and security

- **Database:** SQLite (expo-sqlite), file `fitgain.db` in the app's private storage. Each table stores validated JSON with typed, indexed generated columns, UNIQUE constraints to prevent duplicates (for example one log per meal per day, one sleep record per date, one set per index), WAL mode, foreign keys on, `BEGIN IMMEDIATE` transactions, and numbered migrations tracked with `PRAGMA user_version`. Data survives restarts, app updates and offline use.
- **Photos:** JPEG files in the app's private `Documents/photos` folder; not added to your Photos library; never uploaded.
- **Backups:** JSON export through the share sheet (save it to Files or iCloud Drive yourself), optionally including photos. Restore validates every record before replacing anything. If iCloud Backup is on, Apple's device backup also includes FitGain's data; that is Apple's backup, not FitGain's.
- **App lock:** optional Face ID / Touch ID with passcode fallback. It **only gates the app's screens; it does not encrypt the database.** Data at rest is protected by the phone's own encryption (on whenever the phone has a passcode). The SQLite file has no separate encryption key.
- **No network use:** no analytics, no ads, no crash reporting, no accounts, no AI services. Apple Health / Health Connect stay off until you turn them on and grant permission; data then moves only between FitGain and the phone's own health store.

## Advanced upgrade, Phase 1 (grocery cost, Ask FitGain, presets, equipment)

- **Weekly grocery expense (Nutrition → Weekly plan):** approximate cost of the repeating weekly meal plan, per day, per meal and per grocery category, plus what's left to buy after your kitchen stock. Uses only the prices stored in the app. The 40 starting prices are labelled as estimates until you enter your own in Grocery; foods without a price are listed and left out (never guessed).
- **Ask FitGain (Home shortcut, More → Ask FitGain):** offline, rule-based questions and commands about nutrition, workouts, progress, grocery and schedule (examples are shown on the screen). Answers come from your own data and include "How I worked this out". Anything that would change data is shown first and only applied after you tap Confirm. Every applied change can be undone; undo is refused if you edited the same record afterwards, so a newer edit is never overwritten. Questions and changes are kept in a history ("Changes made"). Voice input uses the keyboard's dictation microphone; no speech or AI service is used, and nothing you type leaves the phone. Missing a workout never lowers your food targets.
- **Meal presets & favourites (Nutrition → Presets & favourites):** save a meal (or "Save as a preset" from any logged meal), see its nutrition and approximate cost, log it in one tap (with Undo), use favourites, recent, frequent, duplicate, edit, archive. Logging stores a copy, so editing a preset never changes history. A double tap within a minute is refused. Favourite and recent foods appear at the top of every food search.
- **Home equipment (Workout → Exercises → Home equipment, More):** starts with bodyweight and two 5 kg dumbbells; add others with type, weight, quantity, resistance, purchase date and cost. Shows which exercises your active equipment allows and suggests alternatives for planned exercises that need equipment you don't have. It never changes your plan by itself.
- **Database:** migration v3 adds three tables (`mealPresets`, `equipment`, `assistantLog`) without touching existing ones. Backups include them; restoring an older backup still works.
- **Rollback:** the code before this upgrade is on the GitHub branch `checkpoint-pre-advanced-upgrade`. Reinstalling an older build over a v3 database is not supported (the older app doesn't know the new tables); export a backup first.

## Advanced upgrade, Phase 2 (planning, prep, cooking, modes)

- **Plan next week (More → Planning, or Weekly plan → Plan next week):** a draft for next week with the week at a glance (workouts incl. any mode), optional small additions for days short of protein or calories (never removals or reductions), estimated grocery expense and shopping list, prep tasks, reminder times and objectives. Nothing changes until you approve; approving saves the old and the new plan to version history first, and logged meals keep what you logged.
- **Meal prep calendar (Nutrition → Prep calendar):** derived from the weekly plan: soak legumes (night before), idli/dosa batter (one batch covers up to 3 days), set curd, boil milk, eggs, cook dal/pulses, wash and chop vegetables. Each task shows ingredients and amounts, start time, ready-by time, a checklist and the meals it's for. Same task on the same day is listed once. Reminders at each start time (new "Meal prep" notification category, on in Balanced and Detailed).
- **Timers:** several named timers at once, saved across app restarts, each with a notification when it ends.
- **Cooking mode (open a recipe → Cooking mode):** full screen, keeps the screen on, scale servings, tick off ingredients, one step at a time, one-tap timer when a step mentions minutes or hours, optional read-aloud of each step (phone's built-in voice, offline, via expo-speech). When done: log servings as eaten, save leftovers to the kitchen inventory. Live Activity for cooking is part of Phase 5.
- **Travel, Busy days, Rest & recovery (More → Planning):** start and end dates; the normal plan comes back automatically after the end date or when you end it early. Travel: strength/run days become walk & mobility. Recovery: strength/run days become active recovery. Busy: strength stays but starts as a shorter session, and long prep tasks are flagged. Your own day changes win over a mode. Meals and targets are never changed or reduced. Ask FitGain understands "I'm travelling until Sunday" and similar.
- **Database:** migration v4 adds `modes` and `planVersions`. New dependencies: `expo-speech` and `expo-keep-awake` (Expo SDK 58 packages).

## Advanced upgrade, Phase 5: Live Activities and camera form assistant (experimental)

- **Live Activities (iPhone, iOS 16.2+):** native ActivityKit Live Activities built with Expo Widgets (`src/widgets/FitGainLiveActivities.tsx`, content from `src/core/liveActivityData.ts`, control in `src/services/liveActivity.ts`). Workout: exercise, set, target reps, rest countdown, workout duration, next exercise, progress. Cooking: current step, next step, the soonest running timer. Shown on the Lock Screen and in the Dynamic Island; countdowns are SwiftUI timer text, so they keep running with the app closed. Started when a workout or cooking mode is open, ended when you finish or leave. Switch off in Notification settings → Live Activities. Not available on Android.
- **Camera form assistant (Workout → Exercises → Form assistant):** experimental rep counting and simple form tips for squat, push-up, bicep curl, shoulder press, dumbbell row and Romanian deadlift, using on-device pose detection (Apple Vision on iPhone, Google ML Kit on Android) through `react-native-nitro-pose-exercises` and VisionCamera v5. Shows a confidence level from how well the key joints are visible, lets you correct the count by hand, and requires accepting a disclaimer first. Frames are analysed in memory and dropped: nothing is recorded, saved or uploaded. The row uses FitGain's own elbow-angle rule; the RDL uses the library's deadlift hip-hinge model. Not medically or professionally validated.
- **New dependencies:** react-native-vision-camera 5, react-native-vision-camera-worklets, react-native-vision-camera-resizer, react-native-nitro-image, react-native-nitro-pose-exercises (MIT).
- **Device testing needed:** neither feature has run on a real phone. Both need a physical device (Live Activities: an iPhone with iOS 16.2+; Dynamic Island: iPhone 14 Pro or later).

---

## Testing

- **Unit tests:** `npm test`. 134 tests in 13 files run the real logic against a real SQLite engine (Node's built-in `node:sqlite`): migrations and indexes, persistence across close and reopen, duplicate prevention, transaction rollback, concurrent writes, nutrition maths, meal logging, grocery lists and purchases, inventory deduction, workout progression, consistency scoring, recommendations, weekly reports, meal swaps by meal time, the day-by-day workout schedule, smart notification planning (cancel when logged, water target, quiet hours, modes, no duplicates, time zones), notification history, pop-up selection, achievements, reminder scheduling (including the iPhone 64-notification limit), backup validation, weekly plan cost, migration v3 on an existing database, meal presets (snapshot logging, duplicates), equipment eligibility, and Ask FitGain parsing, confirm-before-change, undo and undo conflicts.
- **Type check:** `npm run typecheck` (strict TypeScript) is clean.
- **Bundle:** `npx expo export --platform android` bundles the whole app with Hermes without errors.
- **Android build:** the release APK was compiled with Gradle on Linux (see the delivery note for the result).
- **Not tested on any physical device.** No iPhone, Mac, iOS Simulator or Android emulator was available in the build environment (no KVM). Nothing in this README claims device testing.

---

## Status: completed, incomplete, unverified

**Completed (code written, type-checked, logic unit-tested):** all screens listed above; SQLite schema, migrations and data layer; nutrition, meal plan, food database and recipes; workout sessions and progression; progress charts, measurements and photo comparison; grocery, inventory, water, sleep; recommendations; weekly reports and exports; backup and restore; settings; app icon and splash; iOS and Android configuration; EAS profiles.

**Unverified (built but not run on a real device):**
- The whole app on an iPhone. It has not been opened on one.
- Local notifications: delivery while closed, snooze action, tap-to-open routing, rest-timer alert.
- Camera screen, photo storage and the slider comparison.
- Face ID lock.
- Apple Health and Health Connect: permission prompts, reads, imports and writes.
- iOS Home Screen and Lock Screen widgets (Expo Widgets is new; widget layouts compile in the JS bundle but have not been rendered).
- Home Screen quick actions.
- PDF export layout (expo-print).
- Android APK: compiled, not installed on a phone.

**Incomplete / known gaps:**
- No exercise videos or images, only written instructions (to avoid licensing problems).
- Tamil covers main labels and food names; detailed text is English.
- Android widgets are not included (Expo Widgets' Android support is experimental and was left off).
- No cloud sync (by design; backups are manual).
- The iPhone allows 64 scheduled notifications per app; FitGain schedules 23 by default and skips the least important if you add many water times.

---

## Maintenance guide

- **Change your plan, foods or targets:** do it in the app (Weekly meal plan, Food database, Nutrition targets). Seed data in `src/core/seed/` only applies to a fresh install.
- **Add a database change:** add a new entry to `MIGRATIONS` in `src/core/db.ts` (never edit an old one), bump nothing else, and add a test in `tests/unit/database.test.ts`. Migrations run on launch inside a transaction.
- **Update Expo:** `npx expo install expo@latest --fix`, then `npx expo-doctor`, `npm test`, `npm run typecheck`, and rebuild the native app (`npx expo prebuild --clean`).
- **Rebuild after config changes:** anything in `app.json` plugins, permissions, icons or IDs needs a new native build; JS-only changes can ship with a rebuild too (no over-the-air updates are configured, to avoid a cloud dependency).
- **Back up before re-installing** the free-Apple-ID build if you ever delete the app.
- **Versioning:** raise `version` in `app.json` for each release, and `ios.buildNumber` / `android.versionCode` for each store upload.

## Advanced upgrade, Phase 3: journal, goals, body map, plan history, data correction

- **Fitness journal** (screens `journal`, `journal-edit`): observations, appetite, energy, mood, sleep, difficulty, soreness, digestion, meals, challenges, achievements, tags, private notes; calendar, search, weekly summaries, export. Text input; voice uses the keyboard's dictation key.
- **Goals** (`goals`, `goal-edit`): weight gain, strength, consistency, mobility, sleep, nutrition, hydration, budget and meal-prep goals with milestones, status (active, paused, completed) and history.
- **Body progress map** (`body-map`): front and back views; tap a region for its measurements, change and trend over 7 days to 1 year. Colours show measured larger or smaller only; changes are never labelled muscle or fat.
- **Plan history** (`plan-history`, `plan-compare`): uses the `planVersions` table. Compare versions side by side (meals, nutrition, exercises, volume, grocery cost); restore, duplicate, name, archive. Restoring adds a new version; history is never overwritten.
- **Data correction** (`data-quality`): finds duplicates, missing quantities, invalid servings, missing sets, unit mix-ups, outliers and incomplete days; explains each, suggests a fix, changes only after you confirm, keeps a correction history.
- Migration v5 adds `journal`, `goals` and `corrections`.

## Advanced upgrade, Phase 4: exercise library and health report

- **Exercise library** (`src/core/library/`, screens `exercise-library`, `lib-exercise/[id]`): 36 original exercises in 7 categories (dumbbell, bodyweight, band, mobility, warm-up, cool-down, stretching), each with main and secondary muscles, equipment, difficulty, steps, common mistakes, easier and harder versions and safety notes. Search, category/level/muscle filters, "my equipment only" (uses the equipment manager and suggests alternatives), favourites, and "save offline".
- **Diagrams, not video.** No licensed video exists to bundle, so each exercise has a simple original start/end diagram drawn from coordinates in `library/poses.ts`. "Save offline" writes that diagram as an SVG file into Documents/exercise-library on the phone (nothing is fetched from the internet), with progress, a storage total, delete, and a check that repairs flags after a restore.
- **Health report** (`healthReport.ts`, screen `health-report`, link in More > Insights): choose a period (30 days to 1 year or custom) and sections, preview, then create a PDF on the phone. Name, age/sex and written notes are off by default. Sections are labelled Measured, Estimated, User-reported or Calculated; missing records are listed. No diagnosis or prediction. Journal entries can be passed in through `ExtraSection` once the journal exists.
- Migration v6 adds the `exerciseAssets` table (favourites and download state). Version 5 is reserved for the journal/goals work.
- Not verified on a device: SVG rendering via react-native-svg, file writes via expo-file-system, and sharing the PDF. The logic is covered by `tests/unit/phase4.test.ts`.

## Advanced upgrade, Phase 6: verification status (2026-12-16)

What was run here: 138 unit/integration tests on real SQLite (node:sqlite), strict TypeScript, a web-export walk-through of 40 screens in Chromium (no page errors), and Android release builds (all-ABI and 64-bit-only, both signed and verified). New in Phase 6: `tests/unit/phase6-integration.test.ts` upgrades a database from the very first release (v1) to the latest version and checks that every record is kept, round-trips a backup containing data from every phase, and times a year of daily logs.

| Status | Features |
|---|---|
| Implemented and tested (logic, on SQLite) | Grocery cost, Ask FitGain (parse, confirm, undo), meal presets, equipment, weekly planner, prep calendar, modes, cooking maths/timers, journal, goals, body map maths, plan history, data correction, exercise library data, health report content, form-assistant rep logic, migrations v1→v6, backup/restore |
| Implemented, awaiting physical-device testing | Notifications and action buttons, Live Activities (iOS 16.2+), camera form assistant (pose detection), voice read-aloud, keep-awake, PDF sharing, Face ID lock, Apple Health / Health Connect, Home Screen widgets |
| Partially implemented | Ask FitGain is rule-based (no optional external AI provider connected); exercise library uses original diagrams, no videos |
| Not implemented | Barcode scanner (removed from scope by the owner) |
| Not possible here | iOS native build verification: needs a Codemagic run (no Mac in this environment) |

Smaller Android APK: `-PreactNativeArchitectures=arm64-v8a` builds only for 64-bit phones (almost every phone since 2017), about 79 MB instead of 171 MB.

## Food preferences screens (Thread A of the food preferences upgrade)
- `food-preferences` (More > Food, Nutrition tab chip): diet type cards, allergies, intolerances, restrictions, budget/cooking, searchable category list with Preferred / Allowed / Excluded chips (tap to cycle, hold for frequency, meals and favourite), select all / deselect all, filters (favourites, preferred, disliked, excluded). Edits are a draft until Save; Cancel or back discards. Logic is in `src/core/diet/prefsUi.ts` (engine untouched).
- After Save a dialog offers Keep current plan / Update future meals / Generate new weekly plan. The last two push `/meal-generator` with `mode=future|new` (screen built by the main thread).
- `preference-summary`: diet type, enabled groups, preferred, excluded (mandatory vs chosen), frequency rules, allergens, budget.
- `custom-food` now has category and diet class, subcategory, regional names, allergens, optional micronutrients (blank = unknown), own price, photo (stored privately in Documents/foods), notes. No new migration.
## Grocery and budget upgrade (food preferences, thread B)

- Grocery rows for every category (poultry, meat, fish and seafood, eggs, nuts and seeds, dried fruit, dairy, produce, grains and pulses), by category or by storage place.
- Prices can be per kg, litre, piece or packet (packet needs the pack size). Quantities show as g/kg, ml/L, pieces or whole packets.
- Foods with an `edibleFraction` (bone-in meat, whole fish, shell eggs) are bought by purchase weight, so the list and cost cover the bone, shell and skin.
- Cost metrics: price per kg, per meal, per day/week/month, per 100 kcal and per 10 g protein. Only prices the user entered (or the old seeded estimates) are used; foods with no price show "add price" and are left out of totals.
- Storage class and shelf life per food (`src/core/storage.ts`) with "use soon" reminders in Grocery and Inventory. Age counts from the day a purchase was ticked or stock was raised (meta key `stockedAt`). General guidance only.
- `nuts-seeds` screen: nuts, seeds and dried fruit in g, pieces, tsp or tbsp with real nutrition, omega-3 only when known, cost when priced, added to today's meal as planned or eaten. Foods excluded by Food preferences are hidden.
- `gramsPerUnit` now derives a missing teaspoon or tablespoon from the other (1 tbsp = 3 tsp). No migration; `PriceEntry` gained optional `packetSize` and `per: "packet"`.

## Food preferences and nutrition database upgrade: overall status (2026-12-16)

What it adds: diet presets (vegetarian, vegan, eggetarian, non-vegetarian, pescatarian, mixed, custom), per-category and per-food Preferred / Allowed / Excluded with frequency and meal rules, allergies, intolerances and restrictions as mandatory exclusions, micronutrients, a meal generator (1 meal to 28 days), diet-aware swaps and replacements, Ask FitGain food commands, grocery packets and budget metrics, and a nuts and seeds screen.

Data sources:
- 113 foods from ICMR-NIN IFCT 2017 (`scripts/build-ifct-foods.py`, `src/core/seed/foodsV7.ts`).
- 14 foods IFCT does not list, from USDA FoodData Central SR Legacy (public domain): chia, pumpkin and hemp seeds, hazelnuts, Brazil nuts, pecans, prunes, dried figs, olive oil, firm tofu, cheddar, butter, Greek yogurt, buffalo meat (`scripts/build-usda-foods.py`, `src/core/seed/foodsUsda.ts`, catalog version 8). Carbohydrate is stored as available carbohydrate (USDA total minus fibre) to match IFCT.
- Watermelon seeds were left out: USDA lists no fibre for them, and values are never guessed. Missing nutrients stay "not known", never 0. B12 is not in IFCT, so it is only known for USDA foods.
- No prices were added for new foods. Costs use prices you enter.

Safety defaults: existing installs keep the eggetarian default; meat, fish, seafood, nuts, seeds and dried fruits added by the upgrade start switched off; every red meat stays off until turned on one by one; no plan is replaced without your choice (Keep / Update future meals / Generate new). Ingredient filtering cannot guarantee protection against cross-contamination.

Checks: 190 unit tests (including the 8 required validation checks in `tests/unit/food-prefs-safety.test.ts`), strict TypeScript, web preview of every new screen with no page errors, signed 64-bit Android APK. Not tested on a real phone. iOS needs a new Codemagic build.

Rollback: branch `checkpoint-pre-food-preferences` (814ae1e) is the app before this upgrade. Database migrations v7 only add tables, so data stays readable.

## FitGain 2.0: profiles and personalization (version 2.2.0, build 22)

Rollback point: GitHub branch `checkpoint-pre-multiuser` (the 2.1.0 code). Design notes: `docs/multiuser-audit.md`, engine methods and sources: `docs/personalization-methods.md`, dashboard and journey: `docs/dashboard-journey.md`.

What changed:
- **Profiles on one phone** (More → Profiles). Each profile has its own database file, photos, reminders and backups. Your existing data became the owner profile in place: nothing was copied, rewritten or deleted. New profiles start empty with a 10-step setup; one guest profile is allowed. There is no sign-in or cloud sync, because that needs a server, which was not approved.
- **Setup wizard and goals** (`src/ui/onboarding/`, `src/core/personal/onboarding.ts`, `goals.ts`): 15 fitness goals with one main goal, conflicts explained, a preview before anything is saved, Personalization hub with impact cards that never change plans by themselves.
- **Engines** (`src/core/personal/safety.ts`, `nutritionEngine.ts`, `workoutEngine.ts`): one safety layer (minors, pregnancy, eating-disorder history, professional care, injuries, underweight) used by setup, Ask FitGain and the plans.
- **Your personal plan** (`src/app/my-plan.tsx`, `src/core/personal/recommend.ts`): suggested targets and a weekly workout plan from your own records (latest weigh-in, goals, days, equipment), side by side with what you use now. Nothing changes until you tap "Use"; both have Undo; the old workout plan is saved first; past days keep their old targets.
- **Adaptive Home, dashboard editor and fitness journey** (`src/core/personal/dashboard.ts`, `journey.ts`, `src/app/journey.tsx`).
- **Morning wake-up alarm** (More → Wake-up alarm): off until you turn it on; on Android it can also add a real alarm to the Clock app. iPhone app alerts can't ring on silent.
- **Meal plan PDF** (Weekly meal plan → Download): a table with days down the side and meal times across, 1 day to 4 weeks, English or Tamil.
- Gym machines and racks now count as available only if you train at a gym or list them in Equipment.

Not done or not verified:
- Nothing has been tested on a real phone. The APK was built and checked here; screens were checked in a browser preview.
- iOS needs a new Codemagic "iOS unsigned IPA" build, then Sideloadly. The camera libraries have not yet been built for iOS.
- No profile photo, no sign-in, no sync between phones.
- A new profile still sees the starter meal week until it generates and approves its own meals.
- Timer notifications of a profile are cancelled when switching away and are not restored when switching back.

Install over the old version (Android): open the new APK and choose Update. Don't uninstall first: uninstalling deletes the app's data on the phone unless you have a backup (More → Backup).

## Visual workout trainer (version 2.3.0, build 23)

Rollback: the 2.2.0 code is commit 5860285 on main.

What's in it:
- **Exercise library** (Workout tab → Exercise library): 74 exercises in 11 categories (bodyweight 21, dumbbell 11, barbell 5, gym machine 5, resistance band 7, kettlebell 4, cardio 5, mobility 4, warm-up 4, cool-down 2, stretching 6). Filter by muscle group, equipment, difficulty, place and goal. "For you" shows only exercises that suit your equipment, training place, level, limitations and dislikes (`src/core/media/select.ts`).
- **Demonstrations** (`src/ui/media/`): FitGain's own original animated diagrams (side view) with loop, play/pause, 0.5x to 1.5x speed, seeking, start, movement and end phases, and separate correct-form and common-mistake animations. These are diagrams, not filmed videos, and the app labels them that way. A native video player (expo-video: loop, speed, seek, mute, full screen, picture-in-picture) plays filmed clips once licensed ones are added.
- **Muscle maps**: front and back. Main muscles are green, secondary orange, the rest grey.
- **Active workout**: a follow-along panel shows the current demo, set x of y, target and actual reps, weight, last time, rest and the next exercise. It has one-tap logging, and the next exercise's demo appears on its own. Autoplay can be turned off.
- **Voice guidance** (off by default): uses the phone's own text-to-speech in English or Tamil. It speaks the exercise name, instructions, a 3-2-1 countdown, tempo, rest countdown, next exercise and completion. Voice mute is separate from video sound. Tamil needs a Tamil voice installed on the phone.
- **Downloads and import** (Workout tab → Download manager): you can import a licensed-clip manifest (file or URL; HTTPS only; licence required; you confirm your rights). You can download clips for one exercise, a workout day, the whole week or a category. The manager shows progress, lets you cancel, choose quality and limit downloads to Wi-Fi, and shows storage used, delete and offline status. New clips can be added without an app update.

Missing assets (honest status): **no filmed videos exist yet.** All 350 clip slots are empty: 74 exercises × (front, side and rear demo, plus correct-form and common-mistake clips). Front and rear views are missing completely, because the built-in animations are side view only. Download manager → Missing videos lists them all. Adaptive streaming works only for .m3u8 clips added through a manifest. No server is set up.

Not verified: nothing was tested on a real phone. Video playback, picture-in-picture, background behaviour, the text-to-speech voices (especially Tamil) and downloads on real networks still need a phone test. Screens and logic were checked in tests (376) and a browser preview. iOS needs a new Codemagic build, and expo-video, PiP and the audio background mode have not been built for iOS yet.

## 3D exercise figure and library sections (version 2.4.0, build 24)

- Every library exercise (all 74, including warm-ups, stretches and cool-downs) now plays on an original 3D muscular figure drawn in the app with three.js on expo-gl. It is a stylised mannequin built from the existing 2D poses, not a filmed video and not an anatomical model. Nothing is downloaded; it works offline.
- Front, side and rear buttons pick the view; drag sideways to turn the figure. Main muscles are green, helping muscles orange, the rest grey.
- Equipment is drawn with the figure: dumbbells, barbell with plates, kettlebell, resistance band, bench, pull-up bar, and a cable machine with seat and handle.
- Settings: "Show the line diagram instead" switches back to the 2D animation (saved in media settings as `figure3d`). If a phone cannot start 3D graphics, the 2D animation is shown automatically.
- Code: `src/core/three/rig.ts` (pure pose-to-3D rig, gear rules, tested in `tests/unit/rig3d.test.ts`), `src/ui/media/figureScene.ts`, `src/ui/media/Figure3D.tsx`.
- The exercise library list is grouped into sections: Warm-up, Strength (bodyweight, dumbbell, barbell, kettlebell, band, gym machine), Cardio, Mobility and stretching, Cool-down. 2.4.1: one row of section tabs plus quick chips; all other filters (type, level, muscle, equipment, place, goal) sit behind a Filters button; the offline-save card moved to the bottom.
- Checked in a desktop browser preview only. Not tested on a real phone; the iOS build needs a new Codemagic run because expo-gl is a new native module.

## Saitama 3D figure (version 2.5.0, build 26)

- Exercise demos now use "Saitama", FitGain's own muscular figure with gold skin, grey shorts, anime-style flat shading and ink outlines. He plays all 74 library exercises with the equipment, and the worked muscles glow green (main) and orange (helpers). The person chose this look from two previews.
- Built in Blender from the CC0 MakeHuman base body (MakeHuman/MPFB data files only; no MPFB code is shipped or run): `tools/blender/build_saitama.py`. Rebuild: `blender -b --factory-startup --python tools/blender/build_saitama.py -- <mpfb2>/src/mpfb/data assets/models/saitama.glb [preview_dir|-] gold`. `classic` gives peach skin with navy briefs.
- Model contract for any replacement .glb: bones hips, spine, chest, neck, head, upperarm/forearm/hand/thigh/shin/foot with _l/_r; materials `rg_<region>` for muscle regions, other materials keep their colour. The app (`src/ui/media/glbBody.ts`) points each bone along FitGain's pose joints, so no animation clips are needed. A person can edit the model in their own Blender and export glTF binary with the same names.
- If the model cannot load, the built-in capsule figure is used; if 3D cannot start, the line diagram.
- He is an original figure (the person's nickname for him is Saitama); he is not a copy of any anime or brand character. Browser preview only; not tested on a phone.

## Your own trainer model for the demos (version 2.6.0, build 27)

- The exercise demos now use the person's own rigged toon figure, `Fitness_Model_Rigged.blend` (bearded man, black shorts). It replaces the earlier MakeHuman-based Saitama (`tools/blender/build_saitama.py` is kept for reference).
- `tools/blender/build_trainer.py` converts the .blend (saved by Blender 5.0.3, so run it with Blender 5.1+) into `assets/models/trainer.glb` (2.8 MB): body reduced from 169k to 34k vertices, red vest, ink overlays, lashes and shape keys left out so the worked muscles show, bones renamed to FitGain's contract, body skin split into `rg_<region>` materials, toon shader nodes replaced with plain colours (the app re-applies 3-step toon shading and an ink outline).
- The app poses the model from the same pose data as before (`src/ui/media/glbBody.ts`), scaling it to the poses' leg length. No animation clips are stored. If it cannot load, the capsule figure is shown; if 3D cannot start, the line diagram.
- To change the figure: edit the .blend in Blender, rerun the script with `-- assets/models/trainer.glb`, rebuild. `keep_vest` as an extra argument keeps the vest.
- Source of the model is the person's file; its licence is theirs to confirm before any public release. Browser preview only; not tested on a phone.
