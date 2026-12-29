// News shown in the News section, newest first.
//
// To add a news item: add an entry at the top of the list below, put its picture
// in news/, then add its words under news.items.<id> in every
// locales/<lang>.json (title, body: a list of paragraphs, alt: what the picture
// shows) and a matching <article> in the index.html fallback.
// The first item is also the teaser on the home screen (in index.html's hero,
// change the teaser line to the new item's title key).
//
//   id     key under news.items in the locale files
//   date   the day it was published, as YYYY-MM-DD (shown in the visitor's language)
//   image  the picture, 16:9 (1280 × 720 is plenty); a JPEG keeps it light
//   url    optional: makes the item clickable (opens in a new tab)
//   link   label for the url, from work.links in the locale files

export const NEWS = [
  {
    id: 'reblossomComing',
    date: '2026-12-29',
    image: 'news/reblossom-coming-soon.jpg',
  },
  {
    id: 'rainbowDreamObbyBeta',
    date: '2026-12-02',
    image: 'news/rainbow-dream-obby-beta.jpg',
    url: 'https://www.roblox.com/games/140676649673223',
    link: 'playRoblox',
  },
  {
    id: 'riotCityBeta',
    date: '2026-11-16',
    image: 'news/riot-city-beta.jpg',
    url: 'https://www.roblox.com/games/93571531588378',
    link: 'playRoblox',
  },
];
