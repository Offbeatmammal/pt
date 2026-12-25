# pt

A private diary for recovery after prostate surgery. Log drinks, wees, leaks and bowel movements in a tap or two, follow a pelvic floor routine with a guided timer, and print or export a diary for your care team.

pt is a web app that installs to the home screen and works offline. There are no accounts, no analytics and no server-side storage: everything is kept in the browser on the device, and only leaves it when the user exports or backs it up.

Live at <https://pt.obm.one>.

## Installing on your phone

Open <https://pt.obm.one> in your phone's browser, then:

- **iPhone or iPad** (Safari, Chrome, Edge or Firefox): tap **Share** (in Safari on iOS 26 it's inside the **•••** menu next to the address bar), scroll down and tap **Add to Home Screen**, leave **Open as Web App** switched on, and tap **Add**.
- **Android, Chrome or Edge**: tap the **⋮** menu, then **Add to Home screen**, then **Install**. Chrome may also offer an install button at the bottom of the screen.
- **Samsung Internet**: tap the install icon in the address bar, or the **☰** menu, then **Add page to**, then **Home screen**.
- **Firefox on Android**: tap the **⋮** menu, then **Install** (or **Add to Home screen**).

pt then opens from its own icon, works offline, and is less likely to have its storage cleared by the browser. If pt opened inside another app (a messaging app or a QR scanner's preview), those menu items may be missing: open the page in the browser first. The same steps are in the app under Settings → Install pt on this phone, with the ones for your browser already open.

## Screenshots

<table>
<tr><td align="center" valign="top"><img src="screenshots/today.png" width="240" alt="Today"><br><sub>Today</sub></td><td align="center" valign="top"><img src="screenshots/log-wee.png" width="240" alt="Logging a wee"><br><sub>Logging a wee</sub></td><td align="center" valign="top"><img src="screenshots/log-bowel.png" width="240" alt="Bowel movements"><br><sub>Bowel movements</sub></td></tr>
<tr><td align="center" valign="top"><img src="screenshots/log-pad.png" width="240" alt="Pad changes"><br><sub>Pad changes</sub></td><td align="center" valign="top"><img src="screenshots/progress-pads.png" width="240" alt="Leakage by pad weight"><br><sub>Leakage by pad weight</sub></td><td align="center" valign="top"><img src="screenshots/settings-pads.png" width="240" alt="Your pads"><br><sub>Your pads</sub></td></tr>
<tr><td align="center" valign="top"><img src="screenshots/exercises.png" width="240" alt="Exercises"><br><sub>Exercises</sub></td><td align="center" valign="top"><img src="screenshots/player-next.png" width="240" alt="Next exercise"><br><sub>Next exercise</sub></td><td align="center" valign="top"><img src="screenshots/player.png" width="240" alt="Guided player"><br><sub>Guided player</sub></td></tr>
<tr><td align="center" valign="top"><img src="screenshots/progress.png" width="240" alt="How things are changing"><br><sub>How things are changing</sub></td><td align="center" valign="top"><img src="screenshots/history.png" width="240" alt="History"><br><sub>History</sub></td><td align="center" valign="top"><img src="screenshots/history-day.png" width="240" alt="A day in detail"><br><sub>A day in detail</sub></td></tr>
<tr><td align="center" valign="top"><img src="screenshots/install.png" width="240" alt="Installing on a phone"><br><sub>Installing on a phone</sub></td><td align="center" valign="top"><img src="screenshots/night.png" width="240" alt="Night display"><br><sub>Night display</sub></td><td align="center" valign="top"><img src="screenshots/night-wee.png" width="240" alt="Logging at night"><br><sub>Logging at night</sub></td></tr>
<tr><td align="center" valign="top"><img src="screenshots/clinician.png" width="240" alt="For clinicians"><br><sub>For clinicians</sub></td><td align="center" valign="top"><img src="screenshots/clinician-share.png" width="240" alt="Sharing a plan"><br><sub>Sharing a plan</sub></td><td align="center" valign="top"><img src="screenshots/import.png" width="240" alt="Patient adds the plan"><br><sub>Patient adds the plan</sub></td></tr>
<tr><td align="center" valign="top"><img src="screenshots/player-done.png" width="240" alt="Session notes"><br><sub>Session notes</sub></td><td align="center" valign="top"><img src="screenshots/welcome.png" width="240" alt="First visit"><br><sub>First visit</sub></td><td align="center" valign="top"><img src="screenshots/settings.png" width="240" alt="Reminders and backup"><br><sub>Reminders and backup</sub></td></tr>
</table>

Turned sideways, for a phone on a stand during exercises:

<img src="screenshots/player-landscape.png" width="520" alt="The exercise player in landscape">

The printable diary for the care team (also exports to Excel and CSV):

<img src="screenshots/report.png" width="520" alt="Printable bladder and bowel diary">

The data shown is made up. `tools/screenshots.mjs` regenerates every picture from the current code (see the comment at the top of the script for how to run it).

## Why it's built this way

**Privacy first.** Health data like this (how often you wee, whether you leak, whether there's blood) is exactly the kind of information that ends up sold, leaked or used against people by insurers, employers and advertisers. pt avoids that by never having it: there are no accounts, no analytics and no server-side storage, and the app can't send your entries anywhere.

**No app store.** Publishing through the Apple App Store or Google Play would mean developer accounts, store analytics and the platforms knowing that you installed a prostate-recovery app, which is itself sensitive health information. Store apps are also pushed towards in-app purchases and subscriptions. pt is a web app instead: you open it in the browser and add it to your home screen, nobody is told, and nothing is sold inside it.

**Free, for good.** People recovering from prostate cancer treatment have enough to deal with, and they're already paying for surgery, physio and pads. pt has no paid tier, no in-app purchases and no ads, and it never will.

## Supporting pt

If pt has helped you and you'd like to help keep it going, donations are welcome but never expected. pt is made by someone on that same journey.

Bitcoin: `bc1qeurlc5eqmv7997ce9uep7dxsk4w2rya8v88gzyv24r297qs2wrmqfp8kfq`

Sharing pt with a physio, a continence nurse or a support group helps just as much.

## Features

- **Today**: progress towards a daily fluid goal, counts for the day, one-tap "same again" for the last drink.
- **Logging**: drinks (type and size, with metric or US presets), wees (volume if measured, urge, leaking, discomfort, blood), leaks (amount, trigger), bowel movements (Bristol stool scale, strain, discomfort, blood) and pad changes (the new pad from a list the user builds, with its dry weight, and the weight of the old one as it comes off).
- **Exercises**: routines made of steps (reps × seconds on / seconds rest, effort, note). A full-screen player gives squeeze/relax cues with sound and vibration and keeps the screen awake. It works upright or sideways, so the phone can sit on a stand. Routines can be shared as a link; the routine travels in the URL fragment, which browsers never send to a server.
- **Reminders** (optional): an `.ics` file of daily reminders for the phone's own calendar. No push service is involved.
- **Progress**: how the daytime gap between wees, the amount per wee, leaks and the weight pads gain are changing, as daily values with a 7-day average and this week compared with the last.
- **Reports**: a printable diary (save as PDF from the print dialog), an Excel workbook and a CSV file, all generated on the device.
- **Backups**: encrypted with a passphrase (AES-256-GCM, PBKDF2-SHA-256, 600,000 iterations) and saved wherever the user chooses: iCloud Drive, OneDrive, Dropbox, Google Drive through the share sheet, or a linked file on desktop Chrome/Edge that updates in one tap. The device can remember the key (as a non-extractable WebCrypto key, never the passphrase itself) so later backups don't ask for it; restoring on another device still needs the passphrase.
- **Local defaults**: units follow the device's region (US customary in the US, metric elsewhere) and can be changed. All text is in translation files.

## For physios and clinicians

<https://pt.obm.one/provider/> (linked from Settings → About) lets a clinician keep a library of exercise plans in their own browser, adjust one during a consult (from a saved plan, or built on the spot from saved steps), add a note and a suggested number of sessions a day, and give it to the patient as a QR code, a link or a printed handout. The patient scans it, pt shows the plan and note, and one tap adds it to their own copy.

The plan travels inside the link, after the `#`, which browsers never send to a server. Nothing is uploaded, there are no accounts, and no patient details are involved. Plans can be exported to a file to move them between devices or share them with colleagues.

## Running it

There is no build step and there are no dependencies. Serve the folder over HTTPS, or over `http://localhost` for development:

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

Service workers need a secure context, so use `localhost` rather than a LAN address when testing offline behaviour.

## Project layout

```
index.html              app shell
manifest.webmanifest    install metadata
sw.js                   offline cache (bump VERSION on each release)
css/app.css
js/app.js               start-up, routing, banners
js/db.js                IndexedDB storage
js/entries.js           what can be logged and the log forms
js/player.js            exercise player
js/routine.js           routines and share links
provider/index.html     clinician page
js/routine-editor.js    routine editor, shared by the app and the clinician page
js/provider.js          clinician page script
js/qr.js                QR code generator (no dependencies)
js/backup.js            encrypted backup and restore
js/export.js            CSV, XLSX and printable report
js/zip.js               minimal ZIP writer used for XLSX
js/ics.js               calendar reminders
js/i18n.js              translations and number/date formatting
js/views/               Today, Exercises, History, Settings
locales/                translation files
tools/check-locales.mjs checks translations
tools/screenshots.mjs   regenerates screenshots/ (development only; needs Playwright)
```

## Privacy and security

- No third-party code, fonts, analytics or requests. The Content Security Policy only allows the app's own origin.
- Entries never leave IndexedDB unless the user exports or backs up.
- Text the user enters is only ever set as text, never parsed as HTML. Routines from share links are validated and clamped before use.
- CSV and XLSX exports neutralise cells that spreadsheet apps would read as formulas.

See [PRIVACY.md](PRIVACY.md).

## Translating

See [CONTRIBUTING.md](CONTRIBUTING.md). In short: copy `locales/en.json`, translate the values, add the language to `js/languages.js` and `sw.js`, then run `node tools/check-locales.mjs`.

## Not medical advice

pt is a diary. It doesn't diagnose or recommend treatment. The starter exercise routine is an editable example; people should follow the routine their physiotherapist or care team gives them.

## Licence

MIT. See [LICENSE](LICENSE).
