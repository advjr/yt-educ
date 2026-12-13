# ShReels dashboard

The page is `index.html` in the project root, next to `plan.md`. This folder holds its server (`server.mjs`) and app files (`public/`: manifest, service worker, icons).

A local web app that shows the content plan, your Higgsfield credits, video previews and posting status. You can install it as an app on your PC or phone.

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

Vercel serves the same `index.html` as static files. There is no server there, so the page reads `content/month-01.csv` and `data/*.json` directly. It is view-only: Approve, Fix and changing the start date only work in the local app.

- **Credits:** run `npm run sync:push` on the PC. It saves the balance to `data/credits.json` (no email) and pushes, so Vercel redeploys with the new number.
- **Status:** the same push updates `data/videos.json`.
- **Public files:** the GitHub repo is public, so everything deployed (plan, data, `reference.mp4`) can be opened by anyone with the URL.

## Where the data comes from

| Shown | Source |
|---|---|
| Content plan | `content/month-01.csv` |
| Post dates and platforms | `data/schedule.json` (posting days, start date, the 13 scheduled topics) |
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

- **Video status** values, in order: `planned`, `in_production`, `review`, `needs_fix`, `approved`, `scheduled`, `posted`.
- **Platform status** values: `pending`, `scheduled`, `posted`, `failed`.
- **Review state:** when an `.mp4` appears in `output/day-NN/`, the video shows as **Needs review** until you approve it or send it back from the Videos screen. The Approve and Fix buttons write `approved` or `needs_fix` (with your note) to `data/videos.json`. Only approved videos should be scheduled.
- **Connected platforms:** once a posting tool is set up, set `connected: true` (and `via`, such as "Ayrshare") for each platform in `data/schedule.json`.
