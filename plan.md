# What If / Imagine If Shorts: Automation Plan

Handoff notes from a Claude chat, written 2026-12-14. Attach this to Claude Code to continue.
Prices and tool capabilities below come from memory, not live research. Verify before paying.

## Goal

- Faith-neutral "What If" and "Imagine If" AI storytelling shorts, about 1 minute each, with narration.
- 1 video per day, the same video posted to Instagram Reels, Facebook Reels, YouTube Shorts and TikTok.
- Budget: a low monthly subscription, but good quality.
- End state: I give Claude a 1-month content plan, and a scheduled Claude Code task generates the clips, assembles the videos and schedules the posts.

## Key decisions so far

1. **Format:** mostly AI stills with slow zoom or pan, plus a few animated shots. Not a full minute of generated video (too many credits).
2. **Shot math:** 60 seconds is about 12 to 15 shots of 4 to 5 seconds. Animate only the 3 or 4 key shots (hook, reveal, climax). Keep one style prefix in every image prompt so the whole video looks like one world.
3. **Script first:** about 150 words per 60 seconds of narration. The first 2 seconds must be a hook (example: "What if the Moon disappeared tonight?").
4. **Visual hub:** Higgsfield preferred over OpenArt for this niche (camera-move presets, cinematic look). OpenArt is better only if a recurring consistent character is needed. Do not pay for both.
5. **Subscribe monthly, not annual,** until credit usage per video is measured.
6. **Narration:** ElevenLabs (API or MCP).
7. **Assembly:** ffmpeg for stitching, 9:16 at 1080x1920, burned-in captions (Whisper for timing), background music.
8. **Cadence:** a weekly batch of 7 videos, not 30 separate daily runs. Cheaper, and allows a review step.
9. **Human review gate:** AI video often has defects (hands, physics, garbled text). Generated videos go to a review folder, and only approved ones get scheduled.

## Credit test (do this before committing to a plan)

1. Make 3 to 5 real videos.
2. Record credits used per video.
3. Multiply by 30 and compare to the plan allowance.
4. If one video uses more than 1/30 of the monthly credits: upgrade, move the video step to Kling directly, or use more stills and fewer animated shots.

Cheaper video models inside hubs (Kling standard, Hailuo, Seedance lite, Wan) can be used for most shots, with premium models reserved for the hook shot.

## Pipeline

| Stage | Tool | Notes |
|---|---|---|
| Plan, script, shot list, prompts | Claude | One row of the content plan per video |
| Images | Higgsfield (via MCP) or fal.ai / Replicate | Same style prefix every prompt |
| Animated clips | Higgsfield (via MCP), Kling, or fal.ai | 3 to 4 shots per video |
| Narration | ElevenLabs API or MCP | |
| Assembly | ffmpeg + Whisper | 9:16, captions, music |
| Scheduling and posting | Scheduler API (Ayrshare, Publora or Metricool) or each platform API | See risks |

Higgsfield note: I was told Higgsfield has a custom MCP for Claude. It was NOT visible in the chat that produced this file (connector directory search and tool search both found nothing). It needs to be added in claude.ai under Settings > Connectors > Add custom connector, using the URL from Higgsfield, then used in a new chat.

## Test plan once the Higgsfield MCP is connected

1. List its tools. Confirm it has real generation tools (text to image, image to video, status check, result download), not only account or gallery tools.
2. Check which models it can call, and whether calls draw from subscription credits or bill separately.
3. Run one image and one 5-second clip. Record credits used and what the output is (link or file).
4. If outputs are links, check whether the Claude Code environment can download them (needed for ffmpeg).

## Posting: platform constraints

- **YouTube:** official API supports scheduled publishing, but uploads from an unaudited Google Cloud project stay private until the project passes audit.
- **TikTok:** content posting API requires an app audit. Until approved, posts are limited to private.
- **Instagram and Facebook:** need a Business or Creator account linked to a Facebook Page, then the Graph API. Supported, but setup takes time.
- **Practical route:** a unified scheduler API (Ayrshare, Publora, Metricool). Connect the four accounts once, then one call schedules to all. Costs a monthly fee but avoids four separate approvals.
- Turn on the AI-generated content label on each platform.
- YouTube may demote mass-produced, repetitive content. Keep every script unique (different hook and story, not a template with nouns swapped).

## Risks and open problems

1. **Network limits:** the cloud workspace shell can usually reach only package registries and GitHub. Scheduled runs may be blocked from calling fal.ai, ElevenLabs, Higgsfield result URLs or a scheduler. Workarounds: use MCP connectors (their calls do not go through the shell), or run Claude Code on my own computer where network access is open. Test this first, because it decides the design.
2. **Approvals:** unattended scheduled runs may stop on actions that need approval. Check the permission mode of the scheduled task.
3. **Quality control:** keep the weekly review gate (see decision 9).
4. **Cost drift:** log credits spent per video so overspend is visible.

## Suggested build order

1. Content plan file (CSV or markdown): one row per day with topic, angle, hook, target length.
2. Manual one-video pipeline: script, images, a few animated clips, voiceover, ffmpeg assembly with captions. Run it once by hand and fix the weak spots.
3. Connect and test the Higgsfield MCP (and ElevenLabs MCP). Measure credits per video.
4. Choose the scheduler (Ayrshare, Publora, Metricool or platform APIs) and connect the four accounts.
5. Weekly scheduled task: generate the next 7 videos, save to a review folder, schedule approved ones.
6. Monitoring: failure log and credits per video.

## Open questions for Claude Code to settle with me

- Does the Higgsfield MCP expose real generation tools, and what does one video cost in credits?
- Run the pipeline on my computer or in the cloud (network limits above)?
- Which scheduler: Ayrshare, Publora, Metricool, or the platforms' own APIs?
- Style and niche for the first month (topics, visual look, narrator voice)?
- Is the review step a Drive folder, a chat message, or something else?

## Status (2026-12-14)

- **Higgsfield:** connected through the CLI (`@higgsfield/cli`), not an MCP. Skills are installed in `.agents/skills`. The account is on the free plan.
- **ElevenLabs:** use ElevenLabs v4 inside Higgsfield (`elevenlabs_v4`). No separate account needed.
- **CapCut:** not needed. ffmpeg handles assembly.
- **Whisper:** faster-whisper is installed. Pass it a 16 kHz WAV made with ffmpeg; its own audio decoding fails on this machine because of a PyAV version mismatch.
- **Measured credit prices** (from `higgsfield generate cost`):

| Model | Use | Credits |
|---|---|---|
| GPT Image 2.6, medium quality | image | 1 |
| Seedream 5.0 Lite | image | 1 |
| Nano Banana 2 | image | 2 |
| Kling 4.0 Flash | 5 s clip | 7.5 |
| Kling 3.0 | 5 s clip | 10 |
| Hailuo | 6 s clip | 6 |
| Veo 3.1 Lite | 4 s clip | 6 |
| Seedance 2.0 | 5 s clip | 22.5 |
| ElevenLabs v4 | about 175 words | 4.6 |

- **Estimate per video:** about 60 credits, or about 80 with retries. 30 videos a month is about 1,800 to 2,400 credits.
- **Content:** the style guide, the 30-day plan and the full package for video 1 are in `content/`.
- **Plan decision:** Higgsfield Plus, monthly ($49, 1,000 credits). Post 3 times a week (Mon, Wed, Fri), 13 videos in the month:

| Credits | Use |
|---|---|
| 100 | setup: the Professor Goat reference image and voice tests |
| 13 × about 70 = about 900 | videos |

- **Plus schedule** (day numbers from `content/month-01.csv`). The other 17 topics carry over to month 2:

| Post date (6 PM US Eastern) | Topic |
|---|---|
| Wed Dec 16 | 1 |
| Fri Dec 18 | 3 |
| Mon Dec 21 | 2 |
| Wed Dec 23 | 4 |
| Fri Dec 25 | 6 |
| Mon Dec 28 | skipped (video not made in time) |
| Wed Dec 30 | 5 |
| Fri Jan 1 | 7 |
| Mon Jan 4 | 8 |
| Wed Jan 6 | 13 |
| Fri Jan 8 | 19 |
| Mon Jan 11 | 21 |
| Wed Jan 13 | 24 |
| Fri Jan 15 | 30 (recap) |

- **Start moved (2026-12-14):** from Mon Dec 21 to Wed Dec 16. All 13 posts now fall inside the first Higgsfield credit cycle, which refills around Jan 13.

- **Credit check:** after video 3, if the average is under 55 credits a video, add a Sunday post. If credits run short, drop to 2 animated clips per video (saves about 15 credits a video).

- **Approval (decided 2026-12-14):** the content plan is approved topic by topic in the ShReels app (https://yt-educ.vercel.app). Videos are not approved. The pipeline only makes topics that are `approved` in `GET /api/approvals`, and rewrites topics marked `changes` using the note. This replaces the video review gate in decision 9.

- **Posting (decided 2026-12-14):**
  - **Audience:** United States. Posts go out Mon, Wed and Fri at 6:00 PM US Eastern, which is 7:00 AM the next day in Manila. Set in `data/schedule.json` (`timezone`, `postTime`).
  - **YouTube** (@TonyyDd), **Facebook** (Clippiex) and **Instagram** (@clippiexx): posted by a Claude Code scheduled task calling each platform's own API. No paid scheduler.
  - **TikTok:** scheduled by hand in TikTok Studio, because the TikTok API keeps posts from unapproved apps private. Revisit Zernio for TikTok only if this gets tedious.
  - **YouTube setup:** Google Cloud OAuth client (Desktop app) saved to `.secrets/google-client.json`, then `npm run youtube:auth`. The Google app must be "In production", or the sign-in expires after 7 days. The first upload is a private test, to check that API uploads aren't locked to private.
  - **YouTube test (2026-12-14):** an unlisted 5-second test uploaded through the API stayed unlisted, so uploads from the ShReels Google app are not locked to private. No API audit needed.
  - **Meta:** signed in through the "ShReels Publisher" app (App ID 1184276117391222, Development mode). The Page token never expires. Saved in `.secrets/meta.json`.
  - **TikTok:** the TikTok for Business connector covers ads only, not posting. Own-app posting stays private until a TikTok audit, and the audit requires a per-post consent screen, which a hands-off scheduler doesn't have. Schedule TikTok by hand in TikTok Studio, or use an already-approved scheduler for TikTok only.
  - **Secrets:** stay in `.secrets/` (git-ignored) locally, and in environment variables for scheduled runs. Never in the repo, which is public.

- **Video 1 made (2026-12-14):** toy-town style, Goat B, narrator Arthur (ElevenLabs v4, voice id 30fc8796-ceb6-4a66-b3a7-4a145ef7f346), 77.8 s, about 70 credits including the one-time music track. Scheduled on YouTube for Wed Dec 16, 6 PM ET.
- **Pipeline scripts:** `scripts/gen-shots.mjs` (stills), `scripts/gen-clips.mjs` (Kling 4.0 Flash clips), `scripts/assemble.py` (ffmpeg edit, captions, music, loudness). Word timings from faster-whisper.
- **Styles (decided 2026-12-14):** each video picks one of 5 looks from `Reference/` at random (`scripts/pick-style.mjs`). See the style guide.

## Next action

Write week 1 of the content plan: 7 What If topics ranked by hook strength, then the full script, shot list, image prompts, animation prompts and captions for video 1, as the test for credit cost.

## Video storage (decided 2026-12-14)
- Finished videos are uploaded with `npm run video:publish -- <day>` to the private Blob store, under `videos/<week Monday>/day-NN/`.
- Only this week's (and next week's, once ready) videos are kept. Each upload expires on its own a day after its week (Mon–Sun, US Eastern) ends; `npm run video:cleanup` deletes leftovers and clears old links in `data/videos.json`.
- The dashboard's Videos tab opens on "This week". Past weeks show "Preview removed" with a YouTube link. The local copy in `output/` is untouched.

## Videos 2, 3, 4, 6 (made 2026-12-16)
- Styles (random): #3 Moon = silhouette, #2 Money = toytown, #4 Pharaoh = cgi, #6 Internet = night. New goat references: `content/brand/goat-silhouette.png`, `goat-cgi.png`, `goat-night.png`.
- Topic 4 was rewritten per the owner's note: the life of the young pharaoh Tutankhamun (approval reset to pending for a re-check).
- All four scheduled on YouTube at 6 PM ET (Dec 18, 21, 23, 25), with the AI-content label set at upload. About 258 credits in total.
- Pipeline now: `gen-narration.mjs` (narration + word timings; stdin must stay closed for the Higgsfield CLI) → `fix-words.mjs` (misheard words, US spelling) → `time-shots.mjs` (shots.draft.json cues → shots.json) → `gen-shots.mjs` → `gen-clips.mjs` → `assemble.py` → `youtube-schedule.mjs` → `publish-video.mjs`.
- CGI style: keep child characters fully clothed (a shirtless boy tripped the image safety filter) and ask for "single full-frame image, no collage".

## Facebook and Instagram posting (built 2026-12-16)
- Facebook: `node scripts/meta-schedule.mjs <day>` uploads the Reel from the PC and Facebook publishes it itself at 6 PM ET (exact). Videos 1, 2, 3, 4, 6 are scheduled.
- Instagram: the API can't schedule, so the Vercel Schedule `instagram-post` (Mon/Wed/Fri 18:00 ET, Hobby lands within 15 min) runs `api/social-publish.js`, which posts the day's video from storage. `instagram-retry` (18:30 ET) finishes anything left processing or failed. Status: `/api/social`, shown on the dashboard.
- Instagram needs the video in storage that week (`publish-video.mjs`), so upload each week's videos before Monday.
- Vercel env: META_PAGE_TOKEN, META_IG_ID (production). The Page token never expires, but Meta's data access window ends around 2027-03-14: re-run `npm run meta:auth` before then and update META_PAGE_TOKEN.
- Test Instagram without posting: `node scripts/meta-schedule.mjs <day> --ig-test`.

## Production routine (owner's choice, 2026-12-16): weekly batch
- Once a week, on the PC, Claude Code makes the next week's videos (Mon/Wed/Fri), then for each: `youtube-schedule.mjs`, `meta-schedule.mjs`, `publish-video.mjs`. Do it by the weekend before, so storage holds the week before Monday.
- After that the PC can be off: YouTube and Facebook publish on their own schedules, Instagram via the Vercel job, TikTok manually from the dashboard.
- AI labels: YouTube is set at upload (check in Studio). Meta has no API for it, so label Facebook and Instagram posts by hand or with Cowork.
- Dates moved (2026-12-30): Dec 28 was missed, so every later topic moved back one slot. `skipDates` in `data/schedule.json` lists posting days with no video; add a date there to shift everything after it. All date code goes through `postDateOf` in `lib/meta.mjs` (the dashboard has its own copy).
- AI labels (2026-12-16): YouTube "AI use" = Yes on all five (Cowork checked). Meta's edit screen and API have no AI label, so the owner chose not to put an AI line in captions (removed again from the five Facebook Reels). TikTok: turn on "AI-generated content" when uploading.
- Made for kids: set to No (general audience: money, history, science explainers for teens and adults). Revisit only if the topics start aiming at under-13s.
- TikTok: the TikTok tab has a Cowork prompt box (videos ready within 10 days, with download link, local path, caption, AI toggle, local time); it skips anything already scheduled.
- Stored videos are named <post date>_<title>.mp4 (e.g. 2026-12-16_what-if-everyone-got-a-million-dollars.mp4) so TikTok downloads (?download=1) and the Cowork prompt always match the right caption. Re-running publish-video.mjs removes the older copy.
- TikTok via Cowork: its Chrome side panel only takes attached files up to 10 MB, so `node scripts/tiktok-copy.mjs <days>` makes 720x1280 copies (~9.5 MB, near-identical quality) in output/tiktok/ with the same names. Attach them to Cowork together with the TikTok tab prompt. Weekly batch order: assemble, youtube-schedule, publish-video, meta-schedule, tiktok-copy.
- Insights tab: api/stats-collect (Vercel Schedule, every 3 h) reads YouTube, Facebook and Instagram into the private blob social/stats.json (with a 90-day daily history); api/stats serves it, POST refresh (10 min limit) and POST tiktok (numbers Cowork reads from TikTok Studio, pasted in the dashboard, kept in social/tiktok-stats.json). Full numbers need: YouTube Analytics API enabled + youtube:auth again (yt-analytics.readonly), Meta read_insights + instagram_manage_insights (meta:auth again, then update META_PAGE_TOKEN on Vercel). Vercel also needs YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN.
- Insights also takes Facebook/Instagram numbers that Cowork reads from Meta Business Suite (audience for FB Reels, which the API does not give; views/reach until the insights permissions are added), kept in social/meta-suite.json. The Unlock card has a Cowork setup prompt (YouTube Analytics API in Google Cloud; Meta Graph API Explorer token with read_insights + instagram_manage_insights, left on the page for npm run meta:auth).
- TikTok automatic numbers: TikTok developer app (Login Kit + Display API, Sandbox, target user @nonameph45; scopes user.info.basic, user.info.profile, user.info.stats, video.list; redirect https://yt-educ.vercel.app/api/tiktok-auth). npm run tiktok:setup saves the Client key/secret to .secrets/tiktok.json and Vercel (TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET); then redeploy and click Connect TikTok on Insights. The sign-in is kept in the private blob social/tiktok-auth.json (TikTok replaces the refresh token on every refresh); sign in again within 180 days. Posts are matched to days by caption start, else by going live within 3 h of the slot. Ages, countries and watch time are not in the API (optional Cowork paste). privacy.html and terms.html exist for the app form.

## Videos 5, 7, 8, 13 (made 2026-12-30)
- Styles: #5 Fishermen = cgi, #7 Lazy farmer = night, #8 One coin = cgi, #13 Lottery = toytown. 283 credits for the four (about 71 each). Scheduled for Dec 30, Jan 1, 4, 6.
- Keep narration at 190 words or less: Facebook Reels uploads stop at 90 s.
- CGI close-ups add random people unless the prompt says "no people, no hands" or uses the character's image as a reference. In a shot with one of two characters, say who is not in the picture, and pass a reference image that shows the character as he looks at that point in the story.
- `assemble.py <dir> --captions` redoes only captions and sound. `check-scheduled.mjs <days>` asks YouTube and Facebook what is scheduled.
- Next batch: topics 19, 21, 24 and 30 (Jan 8, 11, 13, 15).
