# ShReels dashboard

The page is `index.html` in the project root, next to `plan.md`. This folder holds its server (`server.mjs`) and app files (`public/`: manifest, service worker, icons).

A web app that shows the content plan, your Higgsfield credits, video previews and posting status. You can install it as an app on your PC or phone.

The only thing you change from the app is **plan approval**: approve each topic, or request changes with a note, before it gets made. Videos are never approved in the app.

## Plan approvals

| Where | Stored in | Who can change it |
|---|---|---|
| Online (Vercel) | `approvals.json` in a private Vercel Blob store, through `api/approvals.js` | Anyone with the PIN in the `APPROVAL_PIN` environment variable. Each device asks for the PIN once. |
| Local app | `data/approvals.json` (not committed) | This PC, or a phone that has the LAN key |

To read the approvals from a script or a scheduled Claude Code task:

```
GET https://yt-educ.vercel.app/api/approvals
→ { "approvals": { "1": { "status": "approved", "note": "", "at": "…" },
                   "3": { "status": "changes", "note": "Make the ending less scary", "at": "…" } } }
```

- **Status values:** a topic with no entry is still awaiting approval. `changes` means the script should be rewritten using the note.
- **Rule for the pipeline:** only make videos for topics with `approved` status.
- **Setup on Vercel:** create a **private** Blob store and connect it to the project, then add an `APPROVAL_PIN` environment variable (Production) and redeploy. Until both exist, the online app hides the approval buttons.

## Start it

```
npm run dashboard        # this PC only: http://localhost:4870
npm run dashboard:lan    # also phones on the same Wi-Fi (prints a link with an access key)
```

To install it, open the page in Chrome or Edge and choose **Install app** from the browser menu.

- **Android:** use **Add to Home screen**.
- **iPhone:** in Safari, tap **Share**, then **Add to Home Screen**.

The app only works while the server is running on the PC.

## Online version (Vercel)

Vercel serves the same `index.html` as static files. There is no server there, so the page reads `content/month-01.csv` and `data/*.json` directly.

- **Credits:** run `npm run sync:push` on the PC. It saves the balance to `data/credits.json` (no email) and pushes, so Vercel redeploys with the new number.
- **Status:** the same push updates `data/videos.json`.
- **Public files:** the GitHub repo is public, so everything deployed (plan, data, `reference.mp4`) can be opened by anyone with the URL.

## Where the data comes from

| Shown | Source |
|---|---|
| Content plan | `content/month-01.csv` |
| Post dates and platforms | `data/schedule.json` (posting days, start date, post time and time zone, the 13 scheduled topics) |
| Post captions and hashtags | `content/posts.json`, keyed by topic day. Shown on the TikTok screen with copy buttons. |
| Credits | `higgsfield account status` / `transactions`, cached for 60 s |
| Video previews | `output/day-01/final.mp4` (plus an optional `thumb.jpg`). The folder number is the topic's `day` in the CSV. |
| Status, credits used, posting | `data/videos.json` |

## How the pipeline updates the dashboard

The pipeline (or a scheduled Claude Code task) writes entries to `data/videos.json`, using the topic `day` as the key:

```json
{
  "1": {
    "status": "posted",
    "credits": 64,
    "note": "",
    "platforms": {
      "youtube":   { "status": "posted",    "url": "https://youtube.com/shorts/…" },
      "tiktok":    { "status": "scheduled", "at": "2026-12-21T18:00:00+08:00" },
      "instagram": { "status": "failed" },
      "facebook":  { "status": "pending" }
    }
  }
}
```

- **Video status** values, in order:

  | Value | Shown as |
  |---|---|
  | `planned` | To make |
  | `in_production` | Making |
  | `review` | Ready |
  | `scheduled` | Scheduled |
  | `posted` | Posted |

  When a video has a file but no status, it shows as **Ready**.
- **Platform status** values: `pending`, `scheduled`, `posted`, `failed`.
- **Changing the schedule:** edit `startDate` or `postDays` in `data/schedule.json`, then push.
- **Connected platforms:** once a posting tool is set up, set `connected: true` (and `via`, such as "Ayrshare") for each platform in `data/schedule.json`.
