# Cut

**Every release deserves a premiere.** Press Release in Jira, and seconds later the version's film is playing on a Confluence page: narrated, scored, and credited to the people who built it. Ask Rovo to retell it for your customers or your board.

Cut is a Forge app for Jira and Confluence, built for Codegeist 2026. It runs entirely on Atlassian: no servers of its own, no outside calls, no Forge LLMs. It is eligible for **Runs on Atlassian**.

- **Install:** [Add Cut to your Atlassian site](https://developer.atlassian.com/console/install/cd14c92e-3d9d-4dce-9e8b-6f204821e254?signature=AYABePKebecOO79bPYZBWY915n8AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBrZaiqkKOjWLWTIrVYHyYxAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDDZIBhZuQ%2B1brDBYywIBEIA7orgF1bvyDRpiQJcfhZg%2Fy3O3JYnpVQ00Yoz6FxsRC8LxvrytwhJix7sqW7v%2FNNm0NzyjJ7z6kqbNbScAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHIfsLqRF%2Bag%2ByJTVTOK3B5AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMoQC%2FFizQvUgC4yPkAgEQgDsLXIL6Qo76PkFG17HJWj31AAns0z%2BSnMmeUtSSlyNIy%2F0rn2vsVo2HJYnfWW0RGvwKEXlQRudsQyHzvQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAZq%2FGw7DUqIhkeuRI%2BVawYsAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzTLbDI3MjwJNIP5TsCARCAO8BXK7B09i3MHtKS%2FMmMkWX688MRqlKAbGayp3YlBEHxRihczu8kDaXTkeK2%2FqlxYpji8BUYNF9tBHHMAgAAAAAMAAAQAAAAAAAAAAAAAAAAAIpn%2BGI3M9iYzRHRjANPUub%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLBNkruMRF4mD6EpKk02ov4L5hS5N6zHvxQk0CQ0x69h9C33HWnzMEktHUGJ0bkADJBfdPvHEocrbuIbRvGoOLvMEc%3D&product=jira&product=confluence) (Jira, plus Confluence for premieres)
- **Site:** https://cut-premiere.vercel.app (it plays the real film engine from this repo)
- **Support:** [open an issue](https://github.com/0xdopewilly/cut/issues)

## What it does

**A film for every version.** Cut reads a Jira version (its work items, who did them, how long it took, what was big) and writes a short film from it. There are seven scenes: title, what shipped, highlights, the big one, the numbers, the credits, and out now. Each scene is one line of narration, and the scene holds until its line is spoken. The film is drawn live on a canvas, never recorded, so it always matches Jira.

**Premieres in Confluence.** When a version is released, the release trigger makes the film and publishes a premiere page in the space you chose. The page holds the playable film, the credits, and every shipped work item linked back to Jira. You can also premiere any version by hand from its screening room.

**Cut Director, a Rovo agent.** Ask it to "rewrite our latest release film for customers" or "make a board version". It reads the release facts through Cut's actions, writes seven new lines, and saves them to the film only after you confirm. It can premiere the film too.

**Everything else:**
- **Showtimes**, a project page in Jira with the latest premiere, upcoming versions as rough cuts with their progress, and a back catalogue.
- **The screening room**, with sound. Switch the audience (team, customers, board), the narrator (Wren, Ellis, Juno) and the look (Premiere, Daylight, Noir).
- **Download MP4**: 1080p H.264 with AAC, the score and burned-in captions, rendered in the browser.
- **Project settings**: the premiere space, the audience, auto-premiere on release, and the narrator, score and look.
- **Honest numbers.** When a version is too big to read in full, Cut samples it and says so, and drops head counts it can't stand behind. A rough cut counts open and fixed bugs separately.

## Try it (for judges)

1. Open the install link above, press **Get app**, and choose your site. Jira is included; also tick **Confluence** on that screen, so Cut can premiere.
2. Open any Jira project that has versions, then open the **Cut** tab in the project's navigation. Released versions get a film straight away; unreleased ones show as rough cuts.
   A fresh site with no versions: create one (Releases → Create version), give a few work items that **Fix version**, and press **Release**.
3. Press **Watch with sound** on the latest premiere, with sound on.
4. To premiere: open **Settings** in the Cut tab (or Project settings → Cut), choose a Confluence space, and turn on **Auto-premiere**. Release a version in Jira, and its page appears in that space within a few seconds. Or open a released version's screening room and press **Premiere in Confluence**.
5. Rovo: press **Ask Cut Director** in the Cut tab (or open Rovo chat and choose **Cut Director**), and try "Rewrite our latest release film for customers".

The narration uses your browser's built-in English voices. Chrome and Edge sound best.

## How it's built

```
app/                     the Forge app
  manifest.yml           jira:projectPage, jira:projectSettingsPage, macro, trigger (version released),
                         rovo:agent + 4 actions
  src/index.js           resolvers, the release trigger, the Rovo actions
  src/jira.js            versions, work items, counts (sampled when a version is huge)
  src/facts.js           Jira data → film facts: highlights, the big one, stats, credits
  src/writer.js          facts → seven narration lines for team, customers or board
  src/confluence.js      the premiere page (ADF with the film macro, credits, linked items)
  ui/src/film-engine.js  the film: seven scenes drawn on canvas, three looks, posters
  ui/src/player.js       narration-led playback: scenes wait for their line
  ui/src/narrator.js     Web Speech voices, picked and timed per narrator
  ui/src/audio.js        the score, made live with Web Audio (and offline for export)
  ui/src/export.js       MP4: WebCodecs + mp4-muxer, in the browser
site/                    the marketing site (static, built with esbuild from the app's own modules)
docs/forge-notes.md      platform research notes, with sources
```

Data stays in the app's Forge storage on your site. The [privacy policy](https://cut-premiere.vercel.app/privacy) lists exactly what is read and kept.

## Develop

```sh
cd app
npm install
npm test            # facts + writer tests
npm run build       # bundles the Custom UI
forge deploy
forge install       # Jira first, then: forge install -p confluence
```
