# Nordciel website

Landing page for Nordciel: a static site using three.js (loaded from a CDN), hosted on GitHub Pages.

Run it locally: `npx serve .` or `python -m http.server`, then open http://localhost:8000.
After changing a file, reload with Ctrl+F5: these servers let the browser keep old copies of the scripts.

## Deploying

Pushing to `main` runs `.github/workflows/deploy.yml`, which publishes the site to GitHub Pages.

**Cache busting:** files are referenced with a `?v=__BUILD__` suffix (for example `main.js?v=__BUILD__`).
The deploy workflow replaces `__BUILD__` with the commit id, so every update gets new URLs and
visitors' browsers download the fresh files automatically. When you add a new JS, CSS or JSON file,
reference it with `?v=__BUILD__` too. (Locally the placeholder stays as-is, which works fine.)

## Getting around

All in `main.js`. Every way of moving ends in `go(sectionIndex)`:

- **Menu** at the top (a drop-down on phones and tablets).
- **Waypoint rail** on the right of wide screens: one numbered node per section, click to fly there. A marker
  travels along it with the camera (and part of the way to the next node as you scroll a long section), and the
  name of the section you are in, or are pointing at, shows beside its number.
- **Bottom prompt**: says what comes next and does it when clicked or tapped: *More below* (scrolls a screenful),
  *Next · Work* (flies on), or *Back to start* on the last section (`nextState` / `onNext`).
- **Keys**: `1`–`5` jump to a section, arrows and Page Up/Down step through, Home/End go to the ends.
- **Wheel and swipe** scroll a section, then move on at its end.
- **Back and Forward** in the browser: each section visited is a history entry (`#work`, `#services`, ...).
- **Work filters**: chips beside the Work title show everything or one category (`setWorkFilter`). One category
  usually fits on a screen without scrolling.

## Motion

All in `main.js`:

- **Flights** between sections follow a curved Bezier path (`go()`), with look-ahead, banking into turns
  and a slightly wider field of view mid-flight. They take 1.1 to 1.7 seconds depending on the distance.
  Layout always uses `BASE_FOV`, so the FOV change never moves content; the HUD is rescaled each frame to
  stay the same size. Dust motes fixed in the world give the flight something to pass.
- **Choreography**: the section you arrive at assembles from depth, top to bottom, with a scan line over
  each panel; the one you leave peels off towards the camera (`choreograph`). Clicks on a section wait
  until it has mostly settled. Changing the Work filter deals the cards in again, more briefly.
- **Hover**: cards and buttons tilt towards the cursor with a glare (`tilt` on hit entries). Card text
  and miniatures sit on layers above the glass.
- **Card miniatures** are small low-poly models (`mini` / `MINIS`), one per project and service, each with a
  short loop that shows what the thing does: blocks of a city turning one by one, a hopper crossing an obby,
  a truck on the road, coins stacking, piano keys playing, words flashing over a book, a compass needle settling
  on north. Hovering a card speeds
  its miniature up. To add one, add an entry to `MINIS` and use its name as `icon` in `projects.js`.
- **Camera**: orbit parallax around the content centre, pitch with scroll speed, gentle idle drift.
- **Loading bar**: fills as the scene's text becomes ready, rather than looping.

Visitors with *reduce motion* turned on get plain transitions and still miniatures.

- **Comet cursor** (`cursor.js`): on mouse/trackpad devices the pointer is a comet with a spark tail; it
  shows an orbit ring over clickable things and bursts on click. On touch screens it appears only while a
  finger is down: a burst where you tap and a comet following your swipe. *Reduce motion* turns it off.

## Work section (projects and categories)

Projects are listed by category in `projects.js`. To add one:

1. Add an entry to its category in `projects.js` (`id`, `kind`, `icon`, and optionally `url` or `email`, plus `link`).
2. Add `work.projects.<id>` (`title`, `body`, optional `status`; `mailSubject` + `mailBody` for `email`)
   to every `locales/<lang>.json`.
   A new `kind`, `link` label or category needs its label under `work.kinds`, `work.links` or `work.categories`.
3. Add a matching `<article>` to the Work section in `index.html` (the no-WebGL fallback).

The 3D layout (rows, centring, scrolling, filter chips) adapts to any number of categories and projects.

## News section

News items are listed, newest first, in `news.js`. Each is a card as wide as the content: its picture, the date
(written in the visitor's language), a headline, a few short paragraphs and a link. To add one:

1. Put its picture in `news/`: 16:9, 1280 × 720, as a JPEG (the two there are about 140 KB each).
2. Add an entry at the top of `news.js` (`id`, `date`, `image`, and optionally `url` plus `link`).
3. Add `news.items.<id>` (`title`, `body` as a list of paragraphs, `alt` for the picture) to every
   `locales/<lang>.json`. A new `link` label goes under `work.links`.
4. Add a matching `<article>` to the News section in `index.html` (the no-WebGL fallback), and put the new
   item's title key in the teaser line of its hero.

The section scrolls when the items are taller than the screen. On wide screens the picture sits beside the
words; on phones and upright tablets it sits above them (`NewsCard`, `buildNews` in `main.js`).

**Home teaser:** the newest item shows as a small pill under the buttons on the home screen (`Teaser`), which
flies to the News section. It is labelled *New* for 60 days after the item's date (`NEW_FOR_DAYS`), then *News*.

## Services section

The services are the list `services.items` in the locale files (`title`, `body`), in the same order in every
language. To add one: add it to each `locales/<lang>.json`, add its miniature's name to `SERVICE_ICONS` in
`main.js` (same position in the list), and add an `<article>` to the Services section in `index.html`.
On wide screens the services are two columns of wide cards (`WideCard`), so four fit on one screen.

To add a whole section, add its name to `SECTIONS`, a pose to `POSES` and a builder to `BUILDERS` in `main.js`,
`nav.<name>` to the locales, and a link and a `<section>` to `index.html`. The menu, the waypoint rail, the number
keys and the section numbers follow from `SECTIONS`.

## Languages

Text lives in `locales/<lang>.json`. To add a language, copy `en.json`, translate it and add the
code to `LANGUAGES` in `i18n.js`.

## Contact details

The email address is assembled at runtime in `contact.js` and never written in plain text,
to keep it away from spam crawlers. Use `{email}` in locale strings and `data-email` on links.
