# Analytics events

Cookieless, first-party usage counts for read.quran.in.th, quran.in.th and quran.in.th/learn.
Every site writes to one Cloudflare Workers Analytics Engine dataset, **`quran_events`**, through a binding named **`EVENTS`**.
This file is the contract. Copies live in quran-landing and quran-learn: change all three together.

The canonical copy lives in quran-web (`docs/analytics-events.md`). Edit it there first, then copy it here.

## Privacy rules

These are not optional. Thai PDPA treats religious belief as sensitive data, and reading history can reveal it.

- Never write an identifier: no IP, no user-agent string, no hash of either, no Ray ID, no account or learner id, nothing that lasts beyond one visit. The only exception is the random per-visit key on `session` events.
- Never link an event to a signed-in account.
- Paths are route templates with query string and fragment removed. No surah, ayah, page, book or lesson number is recorded anywhere.
- Drop the event when the browser sends `DNT: 1` or `Sec-GPC: 1`, or when `navigator.webdriver` is true. Check on both client and server.
- Drop known bots at ingest with a user-agent regex. The UA string is used for that and for device and browser class, then thrown away.
- Write nothing in dev: no binding, or the host is localhost.
- Unique visitors are counted with on-device flags only (`localStorage`). The flag never leaves the device. Only a 0/1 bit does.
- Analytics Engine keeps data for 3 months. Long-term numbers come from the monthly rollup in contribute, not from raw events.

## Data point layout

Slots are positional. **Never reorder or reuse a slot**: old rows keep their meaning and queries would silently break. Add new fields only at the end.

| Slot | Name | Values |
| --- | --- | --- |
| index1 | site | `read` \| `home` \| `learn` |
| blob1 | event | see the event list |
| blob2 | path | route template, e.g. `/`, `/:surah`, `/:surah/:ayah`, `/page/:page`, `/learn/qiraati/:book/:lesson`. Never the real numbers |
| blob3 | d1 | event detail 1, see the event list |
| blob4 | d2 | event detail 2, see the event list |
| blob5 | ref | external referrer host (`google.com`, `line.me`, `facebook.com`...). `''` for direct or same-site |
| blob6 | utm | `utm_source` value, lowercased and capped at 32 chars. `share` for shared ayah links |
| blob7 | country | `request.cf.country` |
| blob8 | device | `mobile` \| `tablet` \| `desktop` |
| blob9 | display | `standalone` (installed app) \| `browser` |
| blob10 | lang | UI language: `th` \| `en` |
| blob11 | gap | pageview only, days since the last visit: `new` \| `0` \| `1` \| `2-7` \| `8-30` \| `30+` |
| blob12 | browser | `chrome` \| `safari` \| `firefox` \| `edge` \| `samsung` \| `line` (LINE in-app) \| `facebook` (FB/IG in-app) \| `other` |
| double1 | n | always 1 |
| double2 | newDay | 1 on the first pageview of the day on this site |
| double3 | newWeek | 1 on the first pageview of a reading route in the ISO week (read), or the first `lesson_complete` of the week (learn) |
| double4 | newMonth | 1 on the first pageview of the calendar month on this site |
| double5 | v | event value, see the event list |
| double6 | v2 | event value 2 |
| double7 | v3 | event value 3 |
| blob13 | visit | `session` only: random key made at the start of a visit, kept in `sessionStorage` and never anywhere else |
| blob14 | features | `session` only: the features used in this visit, sorted, comma-separated (`audio,bookmark,mode_mushaf`) |
| blob15 | journey | `session` only: screens in order, at most 12, `>`-separated, repeats collapsed (`home>surah>ayah>page>library`) |
| double8 | engaged | `session` only: seconds actively engaged in the visit |
| double9 | screens | `session` only: number of screen changes in the visit |
| double10 | rev | `session` only: update number. The visit's latest row has the highest value |

Flags use the device's local date. Every flag key is per site (`qa:<site>:day`...).

## Events

Counts only. Nothing records **what** is read, listened to or learned:

- no surah, ayah, page, reciter, book or lesson number
- no per-ayah reading
- the path is a route template only

That way each event is an anonymous tally, which needs no tracking consent. `d1`/`d2` carry only the coarse values listed below. The server rejects event names that are not listed.

### Visits, features and journeys (all sites)

This is how people move through the app: how long they stay, which features they use, and which ones go together. It never records what they read.

**`feature` event.** Sent each time a feature from the site's list below is used, with d1 = feature name. It counts how often each feature is used.

**`session` event.** One summary of a visit, built on the device.

- **A visit** starts on the first load, or when someone comes back after 30 minutes of inactivity. It ends after 30 minutes of inactivity.
- **The visit key** is a random value made at the start of the visit. It is held in `sessionStorage` together with `lastActive`. It is not persistent, not derived from the device, and never linked to an account. It only lets the dashboard merge the updates one visit sends.
- **When it is sent:** each time the tab goes hidden (`visibilitychange` hidden / `pagehide`), with the totals so far and `rev` + 1. The dashboard keeps the row with the highest `rev` per visit key.
- **`engaged`** counts seconds while the tab is visible and one of these holds:
  - there was input (scroll, pointer, key, touch) in the last 60s
  - recitation is playing
- **`journey`** uses screen names, not paths:
  - read: `home` `surah` `ayah` `page` `library` `settings` `other`
  - home: `home`
  - learn: `learn` `course` `lesson` `drill` `account` `other`

  Overlays such as the library or settings count as screens when they are opened.
- **`features`** is the set of feature names used in the visit.
- **Fields:** d1 = entry screen, d2 = exit screen.

**Queries.** Time in app is the median and average `engaged` per visit. Feature use is the share of visits whose `features` contains X. How activities relate comes from two views:

- co-use, how often X and Y appear in the same visit
- screen-to-screen transitions, taken from `journey`

Pull the latest `rev` per visit, then aggregate in the dashboard worker.

**Feature names**

- **read:**
  - `mode_verse`, `mode_mushaf`, `mode_book`, `page_translation` (translation sheet beside a Mushaf page)
  - `audio` (recitation started), `reciter_change`
  - `translation_change`, `settings` (settings opened), `font_change`, `theme_change`
  - `share`, `bookmark`, `memorise`, `library` (library panel opened)
  - `hifz` (memorisation guide or sheet)
  - `search` (surah search used), `surah_picker`, `juz_list`
  - `footnote`, `report` (error report sent), `tour`, `install`, `sign_in`, `update` (app update applied)
- **home:** `cta_continue`, `cta_read`, `cta_learn`, `cta_listen`, plus a `cta_<name>` for any other main link.
- **learn:** `lesson`, `drill`, `profile_switch`, `sign_in`, `placement` (placement test finished), plus other main features named the same way. Add them to this list.

### read (read.quran.in.th)

| event | when | d1 | v |
| --- | --- | --- | --- |
| `pageview` | every route change, including the first load | | |
| `audio` | recitation stops (pause, end, route change or hide) after at least 5s | | v = seconds listened |
| `share` | an ayah is shared or its link copied | `image` \| `link` \| `text` | |
| `list_add` | an item is added to a reader list | `bookmark` \| `memorise` | |
| `pwa_install` | `appinstalled` fires | | |
| `vitals` | once per load, on hide | | v = LCP ms, v2 = INP ms, v3 = CLS × 1000 |

**Weekly active readers** come from `newWeek` (double3). It is set on the first pageview of the ISO week on a reading route: `/:surah`, `/:surah/:ayah` or `/page/:page`. The count is `SUM(_sample_interval * double3)`.

### home (quran.in.th)

| event | when |
| --- | --- |
| `pageview` | page load |

Main-link clicks are `feature` events (`cta_*`).

### learn (quran.in.th/learn)

| event | when |
| --- | --- |
| `pageview` | every route change |
| `lesson_complete` | a lesson is finished |

`newWeek` here is set on the first `lesson_complete` of the ISO week.

## Transport

- **Endpoint:** same-origin `POST`.
  - read: `/api/e`
  - home: `/e` (quran.in.th sends every `/api/*` request to listen.quran.in.th)
  - learn: `/learn/api/e`
- **Sending:** `navigator.sendBeacon(url, JSON.stringify(batch))`. The body is `text/plain`, so there is no CORS preflight. Fall back to `fetch(..., { keepalive: true })`.
- **Batch:** an array of at most 20 events.
- **Event shape:** `{ e, p, d1?, d2?, ref?, utm?, lang?, gap?, display?, nd?, nw?, nm?, v?, v2?, v3? }`. A `session` event instead carries `{ e: 'session', p, d1, d2, k, f, j, en, sc, rev, ... }`: `k` visit key, `f` features, `j` journey, `en` engaged seconds, `sc` screens, `rev` update number.
- **Derived on the server:** country, device and browser. The client never sends them.
- **Response:** always `204`, valid or not, so the beacon never reveals why something was dropped.
- **Server checks:**
  - Body capped at 8 KB.
  - Strings capped at 64 chars.
  - At most 20 events per request.
  - Unknown events are dropped.

## Querying

Always weight by the sample interval, because Analytics Engine samples at high volume:

```sql
SELECT blob1 AS event, SUM(_sample_interval) AS n, SUM(_sample_interval * double5) AS v
FROM quran_events
WHERE index1 = 'read' AND timestamp > NOW() - INTERVAL '28' DAY
GROUP BY event
```

The SQL API takes a token with *Account Analytics: Read*:
`POST https://api.cloudflare.com/client/v4/accounts/<account>/analytics_engine/sql`.
