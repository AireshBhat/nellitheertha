# Sri Kshetra Nellitheertha website

The website of Sri Somanatheshwara Guhalaya (Sri Somanatheshwara Cave Temple), Sri Kshetra Nellitheertha, Kompadavu Village, Mangaluru Taluk, Karnataka. It is live at https://nellitheertha.in.

It is built with [Astro](https://astro.build) as a static site. Vercel builds and deploys every push to `main`, and every other branch gets a preview.

## What is here

- `src/pages/`: one file per page. The home page is `index.astro`; `brahmakalasha/` has the programme, the invitation, and the committees and supporters.
- `src/content/`: the Brahmakalasha data.
  - `programme.json` is the day-by-day programme; `invitation.json` holds the instructions, bank details, letter, Mahadanis and supporters; `committees.json` holds the committees.
  - The English comes from the English invitation. The `kn` fields hold the Kannada from the printed patrike, shown when ಕನ್ನಡ is chosen.
  - `kn-site.json` holds the Kannada for the rest of the site's English. It is Sarvam AI's machine translation, given the temple's own spellings, and is being checked by a Kannada reader; each entry says where it came from. `src/middleware.ts` (with `src/lib/kn.ts`) puts it beside the English on every page.
  - `updates.json` holds the updates: short notices the editors post during the festival (a delay, where to park, where prasada is served), in English and Kannada. The update bot writes it (below); `src/lib/updates.ts` checks it when the site builds and draws it on the home page's panel, the Brahmakalasha page and `/updates/`. `src/scripts/updates.ts` checks `/updates.json` every three minutes on an open page, so a phone left open at the temple shows a new update without a reload. An update can carry one video or one photo, its words then being the caption: a video shows as its still, a play mark and what a tap costs ("0:35 · 3 MB"), downloads nothing until tapped, and plays in place; on data saver or a 2G or 3G connection the lighter version plays. The files live in the site's Vercel Blob store, never in this repository.
  - `src/content.config.ts` checks this data when the site builds, and `src/lib/brahmakalasha.ts` checks the programme as a whole. A bad edit stops the build, so the live site stays on its last good version.
- `src/components/`, `src/layouts/`: the shared header, footer and page layout.
- `src/scripts/home.ts`: the home page's live panel (a countdown to the Brahmakalasha whose number rolls in with [NumberFlow](https://github.com/barvian/number-flow), then today's programme with now and next, in Indian time) and the forest walk. `src/scripts/site.ts`: the language switch and the arrow back to the top.
- `public/`: files served as they are, at fixed addresses. These are the pictures, the posters, the PDFs, the share image, the UPI code, the icons and the forest-walk frames. The pictures and the walk frames are the approved files, byte for byte; `tests/walk-parity.mjs` compares them with the earlier site.
- `scripts/updates-tool.ts`: the update bot's tool, the only thing that changes `src/content/updates.json`. It checks an update, gets its Kannada from Sarvam AI (keeping every number, time and link as written), and commits the one file through the GitHub API; Vercel builds in about a minute. Given a video (`--video`, or `--video-en` and `--video-kn`) or a photo (`--photo`), it makes a 540p and a 360p version and a still with ffmpeg, uploads them to Vercel Blob (`BLOB_READ_WRITE_TOKEN`), and deletes them again when the update is removed. `scripts/updates-mcp.ts` offers it to the agent in the editors' Telegram group as two MCP servers: `read` (check an update, list them) and `publish` (publish, correct, remove, pin), which is set to ask a person before every call. See the top of each file for its settings.
- `scripts/`: the tools that made some files.
  - `fonts.py` cuts the fonts.
  - `merge-kannada.py` brings the verified Kannada into `src/content/`.
  - `merge-names.py` brings the patrike's Kannada committees, Mahadanis and supporters into `committees.json`.
  - `kn-missing.ts` lists the English with no Kannada after a build; `kn-translate.ts` translates it with Sarvam AI (`SARVAM_API_KEY` from the environment).
- `tests/`: checks run in Chrome against a built copy.

## Changing the site

```sh
pnpm install
pnpm dev        # a local copy at http://localhost:4321
pnpm build      # the site, in dist/
pnpm preview    # serve dist/ at http://localhost:4321
```

To change the programme, edit `src/content/programme.json` and run `pnpm build`. If the build fails, the message names the entry and the field.

After changing any English text, run `node scripts/kn-missing.ts out.json` on the build: the changed text has no Kannada until it is translated or written in `src/content/kn-site.json`. Until then it shows in English on the Kannada pages.

To see the home page's live panel as it will be at a given moment in Indian time, add `?now=2026-12-25T09:00` to the address. The updates follow the same `?now=`.

To post an update by hand: `node scripts/updates-tool.ts publish "The Brahmakalashabhisheka will now begin at 10:40 AM."` (with `GITHUB_TOKEN` and `SARVAM_API_KEY` set), or edit `src/content/updates.json` in GitHub's editor. To take one down: `node scripts/updates-tool.ts list`, then `remove <id>`.

## Checks

Build, run `pnpm preview`, then run the checks you need. Most compare against the earlier site (BASE_OLD) or need only the new one (BASE).

| Check | What it covers |
|---|---|
| `tests/build.sh`, `tests/schema.sh` | The site builds, and bad programme data or a bad update stops the build |
| `tests/parity.mjs BASE_OLD BASE` | Same words, no overflow, no broken pictures or errors on every page |
| `tests/head.mjs BASE --compare tests/head.live.json` | Titles, descriptions, share tags and event data |
| `tests/live.mjs BASE --compare tests/live.live.json` | The live panel at 13 moments, including a phone set to another timezone |
| `tests/countdown.mjs BASE` | The countdown's number rolls down once, when it comes into view, never with reduced motion; screen readers read the true number |
| `tests/urls.mjs BASE_OLD BASE` | Every earlier address still answers |
| `tests/nojs.mjs BASE`, `tests/failed-script.mjs BASE` | Every page reads without JavaScript, or when a script fails to arrive |
| `tests/kannada.mjs BASE`, `tests/kannada-site.mjs BASE`, `tests/glyphs.mjs BASE_OLD BASE` | The Kannada versions: every page in ಕನ್ನಡ with no English left, and no stray Kannada in English; Kannada renders the same as before |
| `tests/weight.mjs BASE`, `tests/slow.mjs BASE`, `tests/anchor.mjs BASE`, `tests/frames.mjs BASE_OLD BASE` | What a phone downloads, the forest walk on a slow link, and cached frames |
| `tests/walk-parity.mjs BASE_OLD BASE` | The forest walk and every home-page picture look as on the earlier site |
| `tests/hero.mjs BASE` | The Brahmakalasha picture at the top of the home page shows whole, with nothing over it, on phones, tablets and desktops; its living light moves on the background only, deepens after sunset, rests off screen and is absent with reduced motion; on desktops the picture, the temple's name and today's panel are one dark scene with no hard edge |
| `tests/header.mjs BASE` | On the home page the header floats transparent over the dark picture and turns solid once you scroll; it is clear again over the forest walk, whose words dissolve under it; elsewhere, and without the script, it is solid |
| `tests/mark.mjs BASE` | The header mark's drop: it forms at the top of the arch, falls onto the Linga, runs down it as a glint cut out of the stone and drips off the spout, every 3.6 s; the glint shows on the light page and over the home picture; one mask per page; still with reduced motion |
| `tests/smooth.mjs BASE` | The forest walk on a phone with a slowed CPU: a slow scroll plays its frames in order and nothing holds up the screen |
| `tests/copy.mjs BASE` | Copy account number puts the number on the clipboard and draws a check; where copying is refused, the number is shown |
| `tests/updates-media.mjs MEDIA` | Updates with a video or a photo: the still and its size, nothing downloaded before the tap, the right version for the language and for data saver, playing in place and not redrawn away, Close, a file that won't load, the photo, and without JavaScript. MEDIA is a build made with `UPDATES_FILE=tests/fixtures/updates-media.json` |
| `tests/updates.mjs SAMPLE [EMPTY]`, `tests/updates-tool.mjs` | The updates: on the home page's panel at several moments (today's newest, a pinned one, none before), the Brahmakalasha page, `/updates/`, Kannada, without JavaScript, and a new update reaching an open page; and the tool: what it writes, what it refuses, its two MCP servers. SAMPLE is a build made with `UPDATES_FILE=tests/fixtures/updates-sample.json`, EMPTY one with `updates-empty.json` |
| `tests/axe.mjs BASE [kn]`, `tests/upi.mjs BASE_OLD BASE`, `tests/public.sh` | Accessibility (every page on a phone, the home page also on a desktop), the UPI link, and no internal notes in this public repository |

## Sources and credits

- **Text:** the temple's earlier website, the 2024 renovation appeal, and the 2026 Brahmakalasha invitation and patrike.
- **Photographs:** the temple's own, from 2023, plus photographs from the first nellitheertha.com website, some marked © K.B. Mallya.
- **Pictures made with AI:** the forest, the forest walk, the kere and the cave were made with AI from photographs and footage of Nellitheertha. The sanctum picture on the home page is a real video frame restored with AI. In the Brahmakalasha picture at the top of the home page, the Linga, the idol and the ನೆಲ್ಲಿತೀರ್ಥ lettering are from the temple's 2026 Brahmakalasha poster, unchanged; the light around them was made with AI.
- **Fonts:** Tiro Kannada and Anek Kannada, under the SIL Open Font License (`src/fonts/*-OFL.txt`).
