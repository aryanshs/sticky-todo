# Sticky Todo

A sticky note for your desktop that you can't lose: a to-do list by day, a notes pad, reminders,
and a Pomodoro study timer with a log of everything you've studied.

Works on **Windows** and **Linux**.

## Download

Go to the **[latest release](../../releases/latest)** and download the file for your computer.

### Windows

1. Download **`Sticky-Todo-Setup-x.y.z.exe`** and run it.
2. Windows may show *"Windows protected your PC"*. This happens because the app isn't signed with a paid
   certificate. Click **More info → Run anyway**.
3. Sticky Todo starts, and from then on it opens automatically when you log in.

Don't want to install anything? Download **`Sticky-Todo-Portable-x.y.z.exe`** instead and double-click it.

### Linux

**Ubuntu / Debian / Mint and other apt-based distros:** download the **`.deb`** file, then run:

```bash
sudo apt install ./Sticky-Todo-*.deb
```

**Any other distro:** download the **`.AppImage`** and make it executable. Either right-click it,
choose Properties → Permissions → *Allow executing as program*, or run:

```bash
chmod +x Sticky-Todo-*.AppImage
./Sticky-Todo-*.AppImage
```

If the AppImage won't start on Ubuntu 22.04 or newer, install FUSE: `sudo apt install libfuse2`
(on 24.04 the package is `libfuse2t64`).

**Tray icon on GNOME (Ubuntu's default desktop):** GNOME hides tray icons unless the
*AppIndicator* extension is on. Ubuntu enables it by default; on other distros you can install
"AppIndicator and KStatusNotifierItem Support". Without it the app still works, and the hide
button minimises the sticky to your taskbar.

## How to use it

- **Tasks:** type a task and press Enter. Click the circle to cross it off, double-click to edit,
  and right-click for more options (move to tomorrow, set a reminder, delete…). Use the arrows to
  switch days, or click the date to pick one. Unfinished tasks from earlier days show up on Today
  under "From earlier".
- **Reminders:** click the bell next to the task box (or on a task) and pick a time. You'll get a
  notification and a chime at that time.
- **Notes:** free text, saved as you type.
- **Study:** a Pomodoro timer. Pick a subject, optionally link a task, then press Start. Finished focus
  sessions are logged automatically, and you can jot down what you got done. The slider icon
  changes the session lengths and your daily goal.
- **Study log:** a calendar shaded by how much you studied each day, your sessions per day,
  a 7-day chart by subject, your streak, and a way to log study time without the timer.
- **Pin icon:** keeps the sticky above other windows (click again to turn off).
- **– button:** hides the sticky. Bring it back from the tray icon (bottom-right on Windows,
  top bar on Linux).

Your data is stored only on your computer by default:
- Windows: `%APPDATA%\Sticky Todo\data.json`
- Linux: `~/.config/Sticky Todo/data.json`

### Sync study logs to the Study Tracker heatmap (optional)

Sticky Todo can act as a front end for the self-hosted **Study Tracker** (`~/study-tracker`, port 8099):

1. In Sticky Todo, open the **Study** tab → gear icon → **Study Tracker (heatmap)**.
2. Set the server URL (e.g. `http://datascience-box.taild8e2dd.ts.net:8099`) and your personal API key (your own key, or the bootstrap `STUDY_KEY` from `~/study-tracker/.env`). Each key has its own private heatmap.
3. Click **Connect**. Finished focus sessions, manual logs, note edits, and deletions now sync to the server and appear on the GitHub-style activity heatmap.
4. Use **Heatmap ↗** in the same panel (or Study Log) to open the dashboard.

Sync is idempotent (client-generated session IDs) and also pulls sessions logged on the website/CLI/Wear OS into the desktop Study Log. Tasks and notes stay local.

---

## Attribution

Portions of the Study Tracker sync and Wear OS companion were implemented with assistance from [OpenCode](https://opencode.ai) (AI coding agent, Big Pickle model), directed and reviewed by the contributor. Generated/assisted commits should include a `Co-authored-by: OpenCode <opencode@opencode.ai>` trailer.

---

## For developers

```bash
npm install
npm start           # run from source
npm run dist:win    # build Windows installer + portable exe into dist/
npm run dist:linux  # build AppImage + .deb into dist/
```

**Publishing a release:** bump `"version"` in `package.json`, commit, then push a tag:

```bash
git tag v1.0.1
git push origin v1.0.1
```

GitHub Actions ([.github/workflows/release.yml](.github/workflows/release.yml)) builds the app on
Windows and Linux machines and attaches the files to a new release.
