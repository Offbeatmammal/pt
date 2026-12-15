# Privacy

pt is built so that we never have your health information, and can't.

**What pt stores.** Everything you log, your routines and your settings are kept in your browser's storage (IndexedDB) on your device. There is no account and no copy on any server.

**What pt sends.** Nothing. The app's files are downloaded from pt.obm.one when you first open it, and again when there's an update. Those requests contain no diary data. The app has no analytics, advertising, tracking pixels, third-party scripts or fonts, and its Content Security Policy blocks connections to anywhere else.

**Server logs.** The web server keeps an error log. It doesn't keep an access log for pt, so visits aren't recorded.

**Leaving your device.** Data only leaves your device when you choose to:

- *Reports* (PDF, Excel, CSV) are created on your device and shared however you decide.
- *Backups* are encrypted with a passphrase before they're saved. Without the passphrase nobody can read them, including us. If you lose the passphrase the backup can't be recovered.
- *Routine share links* contain the exercise steps only, in the part of the link after `#`, which browsers don't send to servers.
- *Calendar reminders* are a file you add to your own calendar. They contain the reminder times and a link to pt, nothing else.

**Removing your data.** Settings → Erase all data removes everything from the device. Uninstalling the app or clearing the site's data in your browser does the same. Backups and exports you've saved elsewhere are yours to delete.

**Your device.** Anyone who can unlock your phone can open pt. Use a screen lock.

Questions: open an issue at <https://github.com/offbeatmammal/pt/issues>.
