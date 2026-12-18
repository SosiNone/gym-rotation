# Gym Rotation

A phone app that cycles through the muscles you train. It is a web app you
install to your home screen (a PWA). It works offline and keeps its data on
the phone.

## Using it

- The queue is a tower. The muscle *Up next* stands on the floor at the
  bottom; the back of the queue is at the top.
- **+** adds a muscle. New muscles go on top of the tower (the back of the queue).
- **Hold a block** until it pops to mark that muscle done and move it to the
  top. Let go early to cancel. You can work off any block, not only the one
  marked *Up next*.
- **Tap a block** to pick it for today: it turns violet. Tap it again to
  drop it. Picks are only a reminder for you; they clear when you mark the
  muscle done and when a new day starts.
- **⋯ on a block** opens its options: mark it done, vault it, rename it or
  delete it. In the vault, tap the block itself.
- **Marked it a day late?** Tap the block’s ⋯, choose *Change the day it was done*
  and pick *Yesterday* (or another day in the last week). Its place in the
  queue stays the same.
- **Vault** takes a muscle out of the queue without deleting it. **Unvault**
  puts it back, at the back of the queue.
- **History** (the clock at the top) lists recent changes. Pick one to undo
  it and everything after it.
- **⋯ menu** (top right): back up your data, restore a backup, check for updates.

## Install on your phone

Open the app's web address on the phone, then:

- **iPhone (Safari):** Share → *Add to Home Screen*.
- **Android (Chrome):** tap *Install* in the app's banner, or ⋮ → *Install app*.

Open it from the home-screen icon from then on. On iPhone, Safari can clear
data for sites that are not on the home screen, so install it rather than using
it in a browser tab.

## Your data

Everything is stored in the browser storage on the phone (`localStorage`).
Nothing is sent anywhere. Updates do not touch it, but deleting the app or
clearing the browser's site data does. Use **⋯ → Back up data** now and then,
and **Restore from backup** to bring it back (also works to move to a new phone).

## Releasing an update

1. Change the code.
2. `npm test`
3. `npm run bump` (or `npm run bump minor`, or `npm run bump 2.0.0`). This
   changes the version in `js/version.js` and `sw.js`. Without it, installed
   phones keep the old version.
4. Commit and push. GitHub Pages publishes it within a minute or two.

Next time the app comes to the front on the phone, it shows
**"A new version is ready"**. Tap **Update**. You can also use
**⋯ → Check for updates**.

If you add a new file under `css/`, `js/` or `icons/`, add it to `ASSETS` in
`sw.js` too (`npm test` will tell you if you forget).

## Local development

```
task run      # http://localhost:8080 (or: npm start)
task test     # or: npm test
```

`task` is [Task](https://taskfile.dev); the tasks are in `Taskfile.yml`.
If port 8080 is already in use, the server takes the next free port and prints
the address. `task run PORT=9000` uses exactly that port.

No dependencies and no build step: plain HTML, CSS and JavaScript modules.

| File | What it does |
| --- | --- |
| `js/store.js` | Queue logic (pure functions, unit tested) |
| `js/app.js` | Screen, storage, backups, update prompt |
| `sw.js` | Offline cache and updates |
| `manifest.webmanifest` | Name, icon and colours for the installed app |
| `scripts/bump.mjs` | Version bump for releases |
| `scripts/serve.mjs` | Local web server |
