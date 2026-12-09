# Upload-Post — reference used by TICK (checked 2026-12-08 against docs.upload-post.com)

Publishing provider chosen by the owner (Step 0). All calls go through `src/lib/publish/` so we can switch later.

## Auth and hosts
- API: `https://api.upload-post.com`, header `Authorization: Apikey <UPLOAD_POST_API_KEY>`.
- Hosted connect page and notification settings: `https://app.upload-post.com`.

## Endpoints we use
| What | Call |
|---|---|
| Test key / plan | `GET /api/uploadposts/me` → `email, plan, api_usage{used,limit,remaining,unlimited}` |
| Create profile | `POST /api/uploadposts/users` `{username, display_name?}` (username can't change; 409 if taken) |
| List profiles | `GET /api/uploadposts/users` → `profiles[].social_accounts.{platform}` = `{display_name, username, social_images, reauth_required?}` |
| One profile | `GET /api/uploadposts/users/{username}` |
| Connect link | `POST /api/uploadposts/users/generate-jwt` `{username, redirect_url?, logo_image?, platforms?, connect_title?, connect_description?, language?, connect_theme?, preserve_settings?}` → `{access_url, duration:"48h"}` (single-use). **Settings not sent are cleared unless `preserve_settings: true`.** |
| Disconnect | `DELETE /api/uploadposts/users/social` `{profile_username, social_platform}` |
| Facebook pages | `GET /api/uploadposts/facebook/pages?profile=` → `pages[]{page_id, page_name}` |
| LinkedIn pages | `GET /api/uploadposts/linkedin/pages?profile=` → `pages[]{id (urn:li:organization:…), name, vanityName}` |
| Photos / carousel / photo story | `POST /api/upload_photos` multipart: `user`, `platform[]`, `photos[]` (files or public HTTPS URLs) |
| Video / reel / short / video story | `POST /api/upload` multipart: `user`, `platform[]`, `video` |
| Text | `POST /api/upload_text` · Document (LinkedIn PDF) `POST /api/upload_document` |
| Status | `GET /api/uploadposts/status?request_id=` or `?job_id=` |
| Analytics | `GET /api/uploadposts/post-analytics/{request_id}` (100 req / 5 min) |

Per-platform fields: `instagram_title`, `facebook_title`, `facebook_page_id` (required), `facebook_media_type` (POSTS/REELS/STORIES/VIDEO),
`media_type` (IG: IMAGE/STORIES for photos, REELS/STORIES for video), `linkedin_title`, `target_linkedin_page_id`, `visibility`,
`tiktok_title`, `privacy_level`, `post_mode` (DIRECT_POST / MEDIA_UPLOAD = drafts), `youtube_title`, `youtube_description`, `tags[]`,
`privacyStatus`. Options: `scheduled_date` (ISO), `timezone`, `async_upload`, `Idempotency-Key` header (24 h).
Response (sync): `results.{platform}.{success,url,post_id,error}`; unconnected platforms come back `skipped`.

## Format support (all YES unless noted)
- Instagram: photo, carousel (photos + videos mixed; max count not documented), story (photo, video), reel.
- Facebook Page: photo, multi-photo (caption on first photo only), video, reel (3–90 s), story (photo, video ≤ 60 s).
- LinkedIn company page: text, photo, video, document/PDF. Multi-photo: not documented. No stories (LinkedIn has none).
  Connected LinkedIn member must be page admin / content admin.
- YouTube: video; a Short = ≤ 3 min and 9:16 or 1:1 (YouTube decides). Privacy public/unlisted/private.
- TikTok: video direct post or drafts, photo carousel up to 35. Privacy per account (`privacy_level`).

## Limits (Basic plan)
- Unlimited uploads; 60 requests/min, 300 / 10 min. Per account per 24 h: Instagram 50, TikTok 15, LinkedIn 150, YouTube 30, Facebook 25.
- Price: Basic $24/month or $16/month billed yearly ($192). Free: 10 uploads/month, 2 profiles, no TikTok.

## Media requirements (copied from Upload-Post's requirements pages)
| Format | Rules |
|---|---|
| IG feed photo | PNG/JPEG/GIF, ≤ 8 MB, aspect 2:3 to 1.91:1, width 320–1440 px |
| IG story photo | PNG/JPEG/GIF, ≤ 8 MB, any aspect |
| IG reel | MOV/MP4 (H264/HEVC, AAC), ≤ 300 MB, 3 s–15 min, 9:16 recommended |
| IG story video | ≤ 100 MB (duration not documented) |
| FB photo | JPEG/PNG/GIF/BMP/TIFF/WEBP, ≤ 4 MB · story photo ≤ 10 MB |
| FB reel | MP4, 3–90 s, 9:16, ≥ 540×960 (1080×1920 recommended) |
| FB video | ≤ 10 GB, ≤ 4 h · FB story video ≤ 60 s |
| LinkedIn video | ≤ 500 MB (≥ 75 KB), 3 s–30 min, aspect 1:2.4 to 2.4:1 |
| LinkedIn photo | JPEG/PNG/GIF, ≤ 36,152,320 px |
| YouTube | video/*, ≤ 256 GB; Short ≤ 3 min, 9:16 or 1:1 |
| TikTok video | MP4/WebM/MOV, ≤ 3 GB (Upload-Post), 3 s–10 min, 360–4096 px |
| TikTok photo | JPG/WebP, ≤ 20 MB, short side ≤ 1080, long side ≤ 1920, up to 35 |
