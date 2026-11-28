# Videos on the website

Two video features are built and waiting for their files:

| Video | Where it appears |
| --- | --- |
| **Official Screening announcement** | Schedule page, inside Screening Day. Its caption takes the date and time from the edition record, and the venue once it is recorded in the desk. |
| **“Queen of Quiapo” lyric video** (Pageant OST, written by FMB) | Homepage, between the pageant’s story and the application section. |

Until a video has an address in `config/videos.json`, nothing about it appears on the site.

## Why the videos are hosted elsewhere

Every file of this website is packed into one bundle (about 1.3 MB today). A 90-second vertical video is usually 15–40 MB, which would break deployment and slow every page. Each video is therefore uploaded to a video host and linked by its `https://` address. The poster image (the still shown before playing) and optional captions stay in the site, in `public/assets/video/`.

Suitable hosts that serve a plain video file over HTTPS:

- **Cloudflare R2, public bucket** — no charge for viewers’ downloads, which matters if the videos are shared widely around coronation night. Recommended.
- **Supabase Storage, a separate public bucket** (never the private application bucket). Simple if you already use Supabase, but its free plan includes about 5 GB of downloads a month: roughly 250 full plays of a 20 MB video.

A YouTube or Facebook embed is possible, but it loads those companies’ tracking, and the Privacy Notice would then have to say so. Posting the same videos natively on Facebook, TikTok and Instagram is still the best way to reach people; the website is the official home.

## Preparing the files

- **Video:** MP4 (H.264 video, AAC audio), 720 × 1280 (vertical), about 1.5–2 Mbit/s, “fast start” enabled. A 90-second video is then about 15–20 MB.
- **Poster:** JPG or WebP, 540 × 960, under 400 KB. Choose a frame with no text cut off at the edges.
- **Captions (recommended):** a `.vtt` file of the spoken words or lyrics, for viewers who are deaf or watching muted.

Send the original files and they can be compressed and posters cut for you.

## Switching a video on

Edit `config/videos.json`:

```json
{
  "instagram": "https://www.instagram.com/<confirmed account>",
  "videos": {
    "screening": {"src": "https://<host>/qoq-2027-screening.mp4", "poster": "screening-poster.jpg", "captions": "screening.vtt", "duration": "0:45", "label": "Queen of Quiapo 2027 screening announcement video"},
    "anthem": {"src": "https://<host>/queen-of-quiapo-lyric-video.mp4", "poster": "anthem-poster.jpg", "duration": "1:30", "label": "Queen of Quiapo lyric video, the pageant OST",
               "eyebrow": "Pageant OST", "title": "Queen of Quiapo", "credit": "FMB", "line": "One night. One crown.", "subtitle": "Lyric video featuring the queens of Quiapo."}
  }
}
```

- `instagram` stays `null` until the account is confirmed as the pageant’s own; then a “Follow” link appears with both videos.
- `duration` must match the real length of the file.
- `subtitle` is left empty for now. The supplied text said “2011–2026”, while the About page says the community traces the pageant to 2012 and the first coronation year is unknown. Confirm the years before adding them. If the video shows past queens, their permission should be on record, as for the past queens gallery.

The build refuses: a video file placed inside the site, a non-`https` address, a missing or oversized poster, a missing captions file, or an Instagram address that is not instagram.com.

## How the players behave

- Nothing downloads until the visitor presses **Watch with sound** (important on mobile data). The poster shows meanwhile.
- The video plays with sound and normal controls; only one video plays at a time; it pauses when scrolled out of view.
- Without JavaScript, the video still plays with standard controls.
- Fonts, colours and code are the site’s own: no Google Fonts and no inline scripts, so the security policy and Privacy Notice stay accurate.
