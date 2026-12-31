# Sticky Todo Wear OS

Wear OS companion for the **Study Tracker** backend (`~/study-tracker`, port 8099). Study sessions logged here appear in the GitHub-style activity heatmap on the Study Tracker dashboard.

## What it does
- Set the Study Tracker server URL and API key (`STUDY_KEY` from `~/study-tracker/.env`)
- Quick-log a study session (subject + minutes)
- Queues sessions locally when offline and syncs them idempotently on the next sync

## Configure
Default server URL is prefilled to:

`http://datascience-box.taild8e2dd.ts.net:8099`

Enter your personal Study Tracker API key under **Server / API key**, then tap **Connect & test**. (For the primary account that's `STUDY_KEY` in `~/study-tracker/.env`; additional users get their own key from `/api/users`.)

## Build
Open `wearos/` in Android Studio (with Wear OS SDK installed) and build/run on a watch or Wear OS emulator. The watch must be able to reach the server over Tailscale.

## Backend API used
- `GET /api/config` (connection check with `X-Study-Key` header)
- `POST /api/sessions/sync` (idempotent upsert keyed on client-generated `id`)
