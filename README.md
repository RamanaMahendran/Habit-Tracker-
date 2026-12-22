# Steps

Steps (formerly Habit Grove) is an installable personal habit tracker. **Today** shows your reminders (answer Done or Skip; several doses a day are grouped), goals with progress toward a target, learning, and follow-ups to chase. **Calendar** shows the schedule, **Follow-ups** tracks things waiting on other people, and **Goal Map** tracks the year. Add things with **+** as a Reminder, Goal, Learning or Follow-up. Tap any item for its own page: a reminder shows this week and a report for the month or 12 months (print it or download Excel); a goal shows progress, quick logging and the week against its target; learning has Learn and Practise targets, a session log with notes and the next step; a follow-up can repeat every few days, weeks or months counted from the last time, like a hospital visit, with days since the last visit, the next date and its history. On a phone these sections sit in the bar along the bottom. Analytics exports Excel activity reports. The live app uses a private, authenticated Cloudflare D1 database. GitHub contains application source only.

## Use the app

Open [Habit Grove](https://habit-grove-planner.ramanan-portfolio93.chatgpt.site) to start immediately. The app creates a private journal key on your device. Use **Journal access → Save recovery code** to keep access across devices or browser resets. Existing users can import earlier habits under **Journal access**. On Android, use Chrome’s **Install app** or **Add to Home screen**. The home-screen app opens the same production deployment on every launch. Use **App updates** in the sidebar to check for a new release while the app is open. The sun and moon button in the sidebar switches between the green and red Oat theme (the default) and the navy and yellow Midnight theme.

Add a habit manually or describe it to the planning assistant. Supported schedules include one-time, daily, weekdays and weekly. Enable **Repeat within the day** to set an hourly interval, a first check-in, and an end time or number of check-ins. Each time has its own status and calendar reminder. For example, say “Drink water every two hours from 8 am to 6 pm.” Review the parsed details before saving. Dictation uses browser speech recognition when available, or the microphone on the device keyboard. Check-in times use Asia/Kolkata. For a schedule based on what happened, choose **From last actual check-in** with a daily count. Mark the next entry done and confirm the actual time (IST). Later estimates move, while only the next pending entry is eligible to ring. The first reminder restarts the following day subject to the interval since the preceding day’s last completion.

Under the **bell** on Today, **Enable in-app chime** unlocks the in-app chime and registers this device for optional Web Push. Background delivery checks the private journal on the server every five minutes, using a Cloudflare cron trigger. The phone can delay delivery. Browser and Android notification settings control background sound. Notification text is generic. In-app prompts appear while the tracker is active. For fixed-time calendar alerts, open a saved habit, download its calendar reminder, and import it into the device calendar. Reimport after a schedule edit and remove obsolete events from the calendar.

The Planner’s check-in panel asks for a status only after the scheduled time passes. Forecasts for later rolling check-ins remain in Planner. The planning assistant answers schedule and progress questions inline and can propose a routine or reschedule a named habit. Use the review button to apply a suggested change.

The Knowledge Book lists categories, subcategories, examples and active habits. New habits use the task name first and the first reminder time as a fallback. You can select a category manually. Analytics includes a daily timeline, Monday–Sunday weeks, calendar months, and twelve-month trends ending in the chosen month. Current periods run through today in IST. Select a trend row to open that month or day. The activity log follows the dashboard dates by default. Select Work, Personal, or Wellbeing to focus the dashboard and activity log. Work uses the Work category. Wellbeing includes Health, Wellness, and Mindfulness. Personal includes Personal, Learning, and Routines.

The journal records plan versions and check-ins without automatic expiry. Analytics can export all scheduled dates, habit definitions and changes in a three-sheet XLSX workbook. Archived habits retain earlier history.

Choose **Custom days** or **Every N days** in a habit’s Repeat menu for flexible schedules. Enable **Track a numeric goal** to record amounts with their unit. In Analytics, select the habit and the matching goal period to see its progress.

After an initial sync, check-in changes can be saved on this device while offline. They are retried when the app reconnects. **Journal access → Encrypted backup** downloads a passphrase-protected copy of your habits, check-ins and queued changes. Restoring needs an internet connection. It opens the original journal and restores backed-up history if that journal is empty.

In supported browsers with phone notifications enabled, opt in to **Done / Snooze** under **Reminder sound**. The habit name is shown when one eligible check-in is due. Snooze makes it eligible again after 15 minutes, subject to the next server reminder check. Android’s installed app uses its own local notification channel.

## Android and walking performance

In **Analytics**, select a habit and select **Day**, **1 month**, or another period. The progress dashboard and matching activity log show check-ins for that habit.

Download **Steps for Android** (formerly Habit Grove Health) from **App updates** on Android 14 or newer. It installs alongside Habit Grove 1.1. Use **Journal access** with the recovery code from your existing app to open the same journal. In **Analytics**, select **Walking** and tap **Connect Health Connect**. Synced walking workouts show duration, distance and active calories for the selected period. Health Connect minutes count toward walking goals, with manually logged minutes used on dates without a synced walking duration. Each time the Android app opens or returns to the front, daily totals for the last 30 days (steps, walking minutes, distance and calories) are saved to your private journal, so the website and backups match the phone.

The **Steps · target vs achieved** panel appears in Analytics when you have a walking habit and the filter is All activity, Wellbeing or that habit. The target is 10,000 steps a day, or the habit's own steps goal if it has one. Steps for Android 1.3 and newer reads daily step counts from Health Connect after you tap **Allow step count**. On other devices, add a steps goal to the walking habit and log the steps when you check in. Days with no step data are left out of the target.

In **Check-ins → Reminder sound**, enable Android alerts and allow **Alarms & reminders** for on-time delivery. Android uses the last synced schedule, updates it after habit changes while the app is open, and plays the bundled retro tone with vibration. The app stores up to 30 days of upcoming times on the phone. Reopen the Android app to sync changes made on another device.

## Development and releases

### Daily backups

`.github/workflows/backup.yml` runs every night at about 02:15 IST. It exports the `habit-grove` database, compresses it and encrypts it with `backup/public-key.pem`, and packs the code as a zip. A daily scheduled task copies both into the **Habit Grove backups** folder in Google Drive. The matching private key is in that folder too. To restore a day's data:

```bash
openssl cms -decrypt -binary -inform DER -in habit-grove-data-DATE.sql.gz.enc \
  -inkey habit-grove-backup-private-key.pem | gunzip > journal.sql
npx wrangler d1 execute habit-grove --remote --file journal.sql   # into an empty database
```

### Hosting on Cloudflare

Every merge to main deploys to Cloudflare Workers through `.github/workflows/deploy.yml`, once the repository has two Actions secrets: `CLOUDFLARE_API_TOKEN` (an API token with **Workers Scripts: Edit** and **D1: Edit**) and `CLOUDFLARE_ACCOUNT_ID`. The first run creates the `habit-grove` D1 database, applies the migrations in `drizzle/`, creates the reminder signing key and schedule token, and turns on a five-minute reminder check. The address appears in the workflow summary. Later runs apply new migrations and deploy. To move a journal from the ChatGPT-hosted site, use **Journal access → Encrypted backup** there and restore the file on the new site. Build the Android app for the new address with `GROVE_SITE_HOST=<host> bash android/build-apk.sh …`.


Install the dependencies with Node 22 and the checked-in lockfile. Use the scripts in package.json to generate migrations and build the app. Run `npm run lint`, `npm run typecheck` and `npm test` before pushing. The CI workflow runs these checks and a build on every push to main and on every pull request. Hosting configuration lives in .openai/hosting.json. Journal requests use a random 256-bit device-held key. Only its digest identifies records in the database. Legacy import also requires the original platform identity. Apply the committed migrations to the local D1 binding for development.

Keep future changes in this repository. Update public/version.json for releases, verify the app, and publish the corresponding source to the existing Habit Grove site. The hosting deployment is a separate step. Never commit database exports or credentials.

The reminder worker uses a secret P-256 private JWK in REMINDER_VAPID_JWK. The scheduled check authenticates with REMINDER_SCHEDULER_TOKEN. The scheduler receives no journal contents. Keep the application-server key stable for existing subscriptions.

Rebuild the Android APK only when native code changes. With JDK 17 or newer, Node.js, Android SDK Platform 35, and Build Tools 35.0.0, set `ANDROID_HOME`, `GROVE_ANDROID_KEYSTORE` and `GROVE_ANDROID_KEY_PASSWORD` locally. Run `bash android/build-apk.sh public/android/habit-grove-health.apk` with the Habit Grove Health release key. Keep the application ID stable, increment the manifest version code for native updates, and keep the signing key outside Git. The Android app loads the live website and receives web updates when it opens.
