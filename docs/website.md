# Public website

The public website lives in `frontend/web` and is deployed to
`https://rbu-nagpur-engineering-india.vercel.app`. It is a multi-page static site built by Vite
from plain HTML pages plus a small set of ES modules and classic scripts. There is no login, no
framework, and no server-side rendering. Published content is read live from Supabase with the
publishable key, and every page also has a static fallback so the site works without JavaScript
or without a network connection to the database.

## Pages

| File | URL | Purpose |
|---|---|---|
| `index.html` | `/` | Home: banyan hero, six-moment story from the chapter year, chapter section, Join closing |
| `about.html` | `/about.html` | About: what Engineering India is, the network, local partnerships, Vidarbha Vaibhav, Abhyudaya, chapter records |
| `events.html` | `/events.html` | Events archive with static stories and live published events |
| `team.html` | `/team.html` | Team roster with static members and live published team profiles |
| `contact.html` | `/contact.html` | Contact channels, a mailto-based contact form and campus address |
| `join.html` | `/join.html` | How to join and where to help, with mailto links per role |
| `public/butterfly/index.html` | `/butterfly/` | Original standalone butterfly experiment kept for reference |

Every page shares the same header and footer, rendered at build time (see below), plus the shared
`/site.css`, `/story.css`, `/js/site.js` and `/src/motion.js`. The Events and Team pages
additionally load `/site-config.js`, `/upscale.js` and `/dynamic.js`. Contact also loads
`/js/contact.js`.

### Home

The home page tells the chapter story through a large banyan illustration:

- Hero uses responsive WebP art: `/art/banyan-small.webp` (1688w), `/art/banyan-mid.webp`
  (2540w) and `/art/banyan.webp` (3680w) with alt text describing the banyan, two students, a
  bicycle and Deekshabhoomi on the horizon.
- The history section (`#banyan`) follows six moments from the chapter year, each linking to a
  specific event anchor in the Events archive. Keep those anchors in sync when changing featured
  events.
- `.chapter-track` is the timeline navigation built by `src/motion.js`. On Home and Events it
  stays above scrolling photos and spans full width edge to edge.
- The closing section invites visitors to Join.

### About

The About page uses an editorial hairline and ledger visual language rather than stacked cards.
It covers the wider Engineering India network, what the chapter does, the RBU chapter itself,
Vidarbha Vaibhav, Abhyudaya, chapter records and a closing quote. The network description in
`frontend/web/README.md` credits the wider organisation (`engineering-india-website` history:
founded 2010, eight colleges, 350+ coordinators); those numbers describe the network, not the
local RBU roster.

### Events

- Static event stories are hand-written in the HTML as a fallback directory
  (`#events-static`) with categories such as Technical, Culture, Outreach and Community.
- `dynamic.js` fetches published events from Supabase and replaces the visible list with live
  cards when the response is successful and non-empty. Otherwise the static stories remain.
- Controls: a search input, a category/style select, **Past events** / **Upcoming events**
  toggles, and **Timeline** / **Gallery** view toggles. The Past and Upcoming options and their
  layout and filter logic were contributed in PR #5 by Richa Chandak. Published events have no
  category column, so the category filter is applied to text values and static data.
- Events are classified dynamically: a row with `starts_at > now` appears under Upcoming, and
  anything else (including a missing date) appears under Past.
- Clicking an event opens a native `<dialog>` detail view with the full image and description.
  Opening uses a cloned copy of the card so the larger `upscale.js` pass gives the dialog image
  its own sharper rendition.
- Static event IDs remain addressable by hash, for example `/events.html#abhyudaya-25`, even when
  the live list replaces the visible fallback.

### Team

- Static team members are grouped in HTML as a fallback directory (`#team-static`). PR #6 by
  Trisha Thepale reorganized the page into this order: Faculty coordinator, Leading positions
  (3rd year), Coordinators (2nd year), Mentors (4th year) and Alumni. It also added domain labels
  from the domain allotment notice, moved Bhushan Madankar to Alumni, replaced "Get in touch"
  buttons with Instagram and LinkedIn icon links, added frosted-glass card and rounded dialog
  styling, and made search and filters work across the grouped sections while hiding empty groups.
- PR #7 by Trisha Thepale updated offices in `team.html`: Aliasgher Husain and Uday Kasare are
  shown as General Secretary, and Samiksha Shukla and Swanandi Kayarkar as Associate Secretary.
- `dynamic.js` fetches published team members from Supabase and replaces the list when non-empty.
  Live team cards show photo, name, role, year/branch and social links when the API data carries
  them (the `dynamic.js` row renders name, role title and year/branch meta; static cards carry
  the full social SVGs).
- Search and group filters work the same way as Events. The portfolio-style detail dialog shows
  the larger image and info copy.
- Known content gaps: several static social links are placeholders (`href="#"`) with aria labels
  noting the link is to be added, and Varad Aranke does not yet have a card or photo.

### Contact

- Displays `engineeringindia@rbu.ac.in` as the main channel, Instagram, LinkedIn, YouTube, campus
  address and reception information.
- `public/js/contact.js` handles the contact form client-side only. It validates that name, email
  and message are present and then opens the visitor's email app with a `mailto:` draft. Nothing
  is submitted to a server, so there is no spam or storage surface.
- The footer on Contact swaps the shared Connect column for in-page shortcuts (Ways to reach us,
  Write to us, campus address) instead of repeating the same social links.

### Join

- Explains how to get started and lists roles (Events and logistics, Content and documentation,
  Design and development, Outreach, Photography and video, Coordinator development) as email
  links with prefilled subject and body.
- Uses the existing chapter address; there is no recruitment form yet.
- Note: the prefilled mailto subjects in `join.html` contain percent-encoded dash characters in
  the source. Changing them to a plain hyphen is a harmless copy edit if a strict dash policy is
  desired.

## Build shell and Vite configuration

`frontend/web/vite.config.ts` runs a custom Vite plugin, `chapter-layout`, with
`transformIndexHtml` ordered `pre`:

- For each HTML file it takes the basename as the page name.
- It replaces `<!-- chapter-header -->` with `header(page)` and `<!-- chapter-footer -->` with
  `footer(page)` imported from `src/components/layout/shell.ts`.
- It sets `input` from `pages` exported by `shell.ts`: `index`, `about`, `events`, `team`,
  `contact`, `join`, so Vite emits all six pages as entry points.

`src/components/layout/shell.ts`:

- `routes` maps page keys to labels: Home, About, Events, Team, Contact, Join us.
- `header(active)` renders the skip link, the brand lockup (Engineering India mark plus
  Ramdeobaba University mark with a divider), the desktop navigation, a Join us button on every
  page except Join, and a `<details class="menu">` mobile menu with icons from
  `/assets/icons.svg`.
- `footer(active)` renders the footer columns. The Connect column links to Instagram, LinkedIn
  and YouTube using real brand icons from `/assets/icons.svg` with classes `brand-instagram`,
  `brand-linkedin` and `brand-youtube`. A chapter source link points to
  `https://engineering-india-website.rbu-2026.workers.dev/`. The footer includes the contact
  email and a back-to-top link.

Because the shell is rendered at build time, the navigation and footer are ordinary links even
when scripts fail.

`npm run build` writes static files to `frontend/web/dist`. `npm run preview` serves the build
locally. `npm run art` runs `node scripts/illustrate.mjs` to regenerate the seeded banyan
illustrations and the admin sign-in background from source using `@napi-rs/canvas`. The generated
WebP exports are committed, so serving the site needs no canvas library.

## Styles

- `public/site.css`: a small entry sheet that imports ordered modules from `public/styles/site/`
  (`01-fonts.css` to `10-utilities.css`). Together they hold the `@font-face` declarations,
  typography, layout primitives, forms, buttons, header, footer and shared components. They
  define Geist for UI text, Newsreader for display and italic headlines, and Noto Serif
  Devanagari for Devanagari copy.
- `public/story.css`: illustrated page openings, banyan timeline, root strands, gallery controls,
  motion and page-specific layout. It includes the `.chapter-track` styles and the `--rail`
  variable used to align mobile roots and medallions. Do not remove or force-relocate
  `.chapter-track`; it must stay above scrolling photos and full width edge to edge on Home and
  Events.
- `public/assets/site-chrome.css`: support stylesheet kept beside the icon sprite. Current HTML
  pages do not link it; they rely on `site.css` and `story.css`.
- CSS custom properties drive the palette (`--paper: #faf9f5` and related tokens). The risograph
  orange matches the homepage banyan shade, and the green variant is slightly darker for
  contrast. Root strand colors are dark (`#332319`, `#4a3121`, `#62432c`).

Design rules encoded in the CSS:

- No brown or blue fill for pressed/active states, and no tap highlight; pressed states are
  subtle.
- Buttons feel warm and springy on mobile, including the admin app, with one orchestrated motion
  moment per page and small hover lifts elsewhere.
- The lively and terracotta pack animations are disabled; only a slight hover lift remains.
- The team hero type is homogeneous with the SVG, the SVG is slightly bigger, and the lockup is
  exactly centred on mobile.
- On mobile, the roots and junctions align to the `--rail` centre line; on desktop the roots are
  undisturbed. Bud medallions mask roots and never overlap photos or text.
- At reduced motion (`prefers-reduced-motion: reduce`), JS motion and wind are skipped and CSS
  transitions are minimized.

## Scripts

### `public/js/site.js` (classic, deferred)

- Mobile menu: closes the `<details class="menu">` on outside click, Escape (returning focus to
  the summary) and focus moving outside.
- Back-to-top button `.to-top`: contributed in PR #4 by Trisha Thepale. The button is rendered by
  the shared footer in `shell.ts`, shown after 600 px of scroll, smooth-scrolls to the top (or
  instant under reduced motion), keeps a visible focus outline and focuses `#main`. The existing
  footer back-to-top link is kept.

### `public/js/contact.js` (classic, deferred)

Client-side contact form validation and mailto draft as described above.

### `public/js/index.js`

One-liner calling `window.mountBanyan(...)` if present. It is a leftover hook for the older banyan
canvas experiment; current pages do not load `tree-bg.js`.

### `public/site-config.js`

Defines `window.SITE_CONFIG` with the Supabase project URL
`https://oyqaczokmcryycxbwjia.supabase.co` and the publishable key. This key is safe to expose:
RLS limits anon reads to published content only.

### `public/dynamic.js` (classic, deferred, 11.1 KB)

Enhances the Events and Team directories. It reads `.directory[data-kind]` and expects the
static fallback, live container, tools (search input, select, status region, empty state) and a
`<dialog>`. Behaviour:

- Builds article cards from static DOM and marks each as `upcoming` or `past` for events using
  `starts_at > now`.
- Filters cards by search text, category/group select and the active timeframe.
- Switches between timeline and gallery views, rebuilding the timeline selector.
- Opens the detail `<dialog>` on card activation, clones info, loads the larger image, closes on
  the `.close` button, backdrop click and Escape, and removes a stale hash when closed.
- Fetches directly from PostgREST:
  - Events:
    `/rest/v1/events?select=id,title,slug,description,venue,starts_at,ends_at,image_url,image_thumb_url,published_at,created_at&status=eq.published&order=starts_at.desc.nullslast&limit=100`
  - Team:
    `/rest/v1/team_members?select=id,name,role_title,year,branch,photo_url,photo_thumb_url,sort_order,published_at&status=eq.published&order=sort_order.asc,created_at.asc&limit=200`
  - Headers: `apikey` and `Authorization: Bearer <publishable key>`.
- Only replaces the fallback when the response is OK, the payload is a non-empty array; failures
  leave the static directory in place.
- Events returned newest-first are re-sorted ascending by `starts_at` so the timeline reads from
  the top of the root down in event order.
- A hash like `#abhyudaya-25` opens that specific static article in the dialog if it still exists
  in the fallback.

### `public/upscale.js` (classic, deferred, 14.3 KB)

Client-side image enhancement for directory cards and detail dialogs. Published photos cap at
1600 px, which is slightly soft on high-DPI screens when an event opens in the detail dialog.
The pipeline is worker-free and CSP-safe:

1. Only touches images that need more pixels than the browser has, discovered lazily with
   `IntersectionObserver` (`article img, dialog .detail img`).
2. Re-fetches the source once with CORS and decodes it off the main layout path.
3. Enlarges with stepped bilinear scaling up to a safe pixel budget (`MAX_EDGE 2048`,
   `MAX_PIXELS 2,400,000`, `MAX_SCALE 2`, supersample 1.14, device pixel ratio capped at 2.5).
4. Applies a light unsharp mask so edges stay crisp without halos.
5. Swaps in a small WebP/JPEG blob URL cached in a 28-entry LRU, with one active job at a time
   (`MAX_ACTIVE = 1`).
6. Any failure (CORS, decode, memory, old browser) leaves the original `<img>` untouched.
7. Revokes blob URLs on `pagehide`.

### `src/motion.js` (ES module, about 360 lines)

Observes elements near the viewport and updates the root illustration and timeline navigation.

- Builds the `.chapter-track` navigation (`Previous event`, a jump `<select>` and `Next event`)
  and inserts it before `.canopy`.
- `updateIndex()` collects visible articles in `.timeline` or `.events`, hides the track when there
  are fewer than two, fills the select from dates and headings, updates the `--read` progress
  property and button disabled states.
- Generates the twisting roots SVG with five phase-shifted sine strands in the dark root colors,
  revealed from the top as the visitor scrolls (growth tip about 75% down the viewport) using a
  mask gradient. On mobile it aligns to the CSS `--rail` centre line and draws over the canopy
  whitespace; on desktop it sits behind content with `z-index: -1`.
- Respects `prefers-reduced-motion` by skipping animation and drawing final states.
- Loads `wind.js` lazily only when the hero is visible and animation is enabled.

### `src/wind.js` (ES module, lazy)

Imports `PerspectiveCamera`, `Vector3` and `Euler` from `three` (no WebGL renderer) and projects
nine paper leaves onto a transparent 2D canvas in the hero. The pixel budget matches the canvas
size capped by DPR 1.55 and about 1.9 million pixels. Pointer movement on desktop tilts the
camera slightly. The loop stops when paused, offscreen or in a background tab. Reduced motion
and data saver skip loading it entirely.

### Legacy public root scripts

`public/tree-bg.js` (49.7 KB, "the LED field" theme) and `public/theme-flag.js` (12.3 KB, the
dot-matrix "Vat Vriksha" timeline) remain in the repository as earlier banyan experiments. They
are not referenced by the current HTML pages. Remove them only after confirming no external page
or archive depends on them.

## Fonts

All fonts are self-hosted and subset, so the site needs no Google Fonts request at runtime. The
`@font-face` rules in `public/styles/site/01-fonts.css` (imported by `public/site.css`) map:

| File | Family in CSS | Weights / style | License file |
|---|---|---|---|
| `public/fonts/sans.woff2` | Geist | 100 to 900 | `geist-LICENSE.txt` |
| `public/fonts/display.woff2` | Newsreader | 100 to 900, normal | `newsreader-LICENSE.txt` |
| `public/fonts/italic.woff2` | Newsreader | 420, italic | `newsreader-LICENSE.txt` |
| `public/fonts/devanagari.woff2` | Noto Serif Devanagari | 500 | `noto-serif-devanagari-LICENSE.txt` |

Additional license files (`fraunces-LICENSE.txt`, `dm-sans-LICENSE.txt`) are kept in the folder
for fonts that were evaluated or used by earlier designs. The Devanagari subset covers the banyan
caption and festival motto. Extend it when adding new Devanagari copy.

Every page preloads `display.woff2`; Home also preloads `italic.woff2`.

## Artwork and media

- `public/art/`:
  - Seeded banyan plates as WebP (`banyan.webp`, `banyan-mid.webp`, `banyan-small.webp`,
    `bough.webp`, `bough-small.webp`, `paper.webp`), regenerated by `npm run art`.
  - Hand-coded SVGs: `root.svg`, `roots-timeline.svg`, `sapling.svg`, `sprig-bottom.svg`,
    `sprig-right.svg`, `petal.svg`, `circle.svg`, `chai-break.svg`, `chai-chat.svg`,
    `friend-group.svg`, `handprints.svg`, `hands-on-engineering.svg`, `letterbox.svg`,
    `message-bird.svg`, `open-stage.svg`, `planning-table.svg`, `rotary-phone.svg`,
    `contact-poster.svg`, `nagpur.svg`.
  - `events-festival.svg`: local festival illustration (`viewBox 0 0 1100 690`) that replaced
    the old events mandala (`chakra.svg` was removed). The festival SVG and its CSS are kept as
    local changes until reviewed.
- `public/media/`: chapter photography in optimized WebP (`abhyudaya-25`, `airport-event`,
  `bhajan-clubbing`, `central-orientation`, `chatbot`, `engineers-day`, `friendship-day`,
  `independence-day`, `infocepts`, `neurosync`, `republic-day`, `seva-sankalp2`, `youth-day`,
  `vidarbha`, plus `small/` thumbnails), team portraits under `media/team/`, logos
  (`chapter.webp`, `university.webp`, `ei-logo.png`, `vidarbha-vaibhav-logo.png`,
  `ganesha.png`), and cover images.
- `public/assets/icons.svg`: sprite of UI and brand icons (Lucide-based plus Instagram, LinkedIn,
  YouTube marks). `lucide-LICENSE.txt` is in the same folder.
- `public/favicon.png`.

The banyan plate is drawn in charcoal on ivory with a terracotta sun and includes two students, a
road bicycle and Deekshabhoomi. The braided root, rosette, floral wheel, Warli-inspired dancers
and Deekshabhoomi line drawing are hand-coded SVGs. Anthropicons-style ledger marks are used on
editorial pages. Social and app links use actual brand icons, and SVGs are placed purposefully
rather than as decoration.

## Content and editing rules

- **Featured events:** home page story anchors must match event anchors on `events.html`. When
  live events replace the static list, the hash handler still opens matching static articles.
- **No invented facts:** the network-wide figures (2010 founding, eight colleges, 350+
  coordinators) belong to Engineering India as a whole. Do not invent a roster of eight EI
  colleges or local numbers.
- **Event years:** events are classified by `starts_at` versus now. Past events are shown under
  Past. In the admin app, past dates require an explicit past-event toggle so wrong-year events
  do not slip in. The backend accepts dates from 2020-01-01 through now plus five years.
- **Team cards:** social links should be real profile URLs. Placeholder `href="#"` links carry
  aria labels noting the link is to be added; replace them as real URLs arrive.
- **Dead external links:** `www.vidarbhavaibhav.org` and `www.engineeringindia.co.in` currently
  do not resolve (`ERR_NAME_NOT_RESOLVED`). They are kept as plain links without claiming uptime.
- **Join and Contact:** both use mailto to the chapter address. If a real form backend is added
  later, update `contact.js` or `join.html` and this document.
- **Photography:** add images under `public/media/` as WebP plus a `small/` variant, keep
  dimensions reasonable and update the HTML references.

## Accessibility

- Skip link to `#main` on every page.
- Semantic landmarks (`header`, `nav`, `main`, `footer`), `aria-current="page"` on the active
  nav item and labeled navigation regions.
- Mobile menu is a native `<details>` element that closes on Escape, outside click and focus loss.
- Event and team cards use real `<button>` headings with `aria-haspopup="dialog"`; the detail
  dialog is a native `<dialog>` shown with `showModal()`.
- Filter controls use `aria-pressed` and a `role="status"` live region for result counts.
- Decorative art has `aria-hidden="true"` or empty alt, and meaningful images have descriptive
  alt text.
- Reduced motion is respected across CSS and JS.
- Focus styles are visible; color contrast of text, buttons, chips and the darker green variant
  is checked for WCAG AA at normal text sizes.
- `to-top` moves focus to `#main` without scrolling, so keyboard users continue from the top.

## SEO and metadata

Each page has a unique `<title>`, `meta description`, Open Graph and Twitter description, a shared
`og:image` (`/media/cover.jpg`), favicon and responsive viewport. Open Graph and Twitter preview
tags were added across all six pages in PR #3 by Trisha Thepale. The pages are static HTML, so
crawlers see full content without executing JavaScript.

`public/robots.txt` allows crawling and points to
`https://rbu-nagpur-engineering-india.vercel.app/sitemap.xml`. `public/sitemap.xml` lists all six
canonical pages. The `chapter-seo` Vite plugin in `vite.config.ts` injects a canonical link,
`robots` index/follow meta, sitemap link, image dimensions and alt text, `twitter:url`, and a
shared Organization and WebSite JSON-LD block into every page's `<head>`. The JSON-LD script is
allowed by its SHA-256 hash in the public CSP; update the hash in `frontend/web/vercel.json` if the
structured-data object changes.

After a deploy, request indexing of the sitemap in Google Search Console for the production
property. Search Console verification is managed outside the repository.

## Contributor changes

Five merged pull requests from chapter members are part of the public website. This table records
what each PR changed and which files it touched.

| PR | Contributor | GitHub account | Merged | Summary | Files touched |
|---|---|---|---|---|---|
| #3 | Trisha Thepale | `@trisha10-ui` | 2026-12-14 | Added Open Graph and Twitter link-preview metadata to every public page | `index.html`, `about.html`, `events.html`, `team.html`, `contact.html`, `join.html` |
| #4 | Trisha Thepale | `@trisha10-ui` | 2026-12-15 | Added a floating back-to-top button with scroll reveal, smooth scroll, reduced-motion handling and visible focus styles; kept the footer text link | `src/components/layout/shell.ts`, `public/js/site.js`, `public/site.css` |
| #5 | Richa Chandak | `@Richa220106` | 2026-12-15 | Added Past events and Upcoming events options to the Events archive and updated layout, filtering and styles | `events.html`, `public/dynamic.js`, `public/story.css` |
| #6 | Trisha Thepale | `@trisha10-ui` | 2026-12-16 | Regrouped the Team page by year and role, added domain labels and role updates, added Instagram and LinkedIn card links, moved Bhushan Madankar to Alumni, removed "Get in touch" buttons in favour of social icons, added frosted-glass card and rounded dialog styling, and made search/filter work across groups | `team.html`, `public/dynamic.js`, `public/site.css` |
| #7 | Trisha Thepale | `@trisha10-ui` | 2026-12-17 | Updated team positions: Aliasgher Husain and Uday Kasare as General Secretary, Samiksha Shukla and Swanandi Kayarkar as Associate Secretary | `team.html` |

The PR #6 grouping and social links remain in `team.html`; later changes added `upscale.js` for
team photos and adjusted the Team hero artwork. Social profile URLs from PR #6 are still
placeholders awaiting real account links.

## Security headers and CSP

`frontend/web/vercel.json` applies headers to `/(.*)`:

```text
Content-Security-Policy:
  default-src 'self';
  script-src 'self' 'sha256-/kv3L1JWR4X67/mx4raURiSNDaWvx94Jj9rP2KU8mzg=';
  script-src-attr 'none';
  style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
  font-src 'self' https://fonts.gstatic.com;
  img-src 'self' data: blob: https://oyqaczokmcryycxbwjia.supabase.co;
  connect-src 'self' https://oyqaczokmcryycxbwjia.supabase.co;
  frame-ancestors 'none';
  base-uri 'self';
  form-action 'self';
  object-src 'none';
  worker-src 'none'
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=()
```

Notes:

- `script-src 'self'` forbids inline executable scripts. The single SHA-256 hash allows the
  non-executable JSON-LD structured-data block injected by the `chapter-seo` Vite plugin. A new
  schema should be added to `connect-src` if another origin is needed; if the Supabase project ref
  changes, update CSP, `site-config.js`, `dynamic.js` URLs and the database URL constraints
  together.
- `img-src blob:` is needed for `upscale.js` blob outputs.
- `style-src` permits inline styles because motion script sets custom properties and generated
  roots apply inline positioning. Fonts are self-hosted, although `fonts.googleapis.com` and
  `fonts.gstatic.com` remain allowed in the policy.
- `worker-src 'none'` matches the worker-free upscale and wind scripts.

## Performance

- Fonts are subset and preloaded; the hero image has a three-step srcset.
- Only the home page loads Three.js, and only lazily when the hero is visible and motion is
  allowed. `wind.js` projects a few quads on a 2D canvas instead of using a WebGL renderer.
- `dynamic.js` and `upscale.js` are deferred; `upscale.js` processes one image at a time on idle
  callbacks and only when the displayed size needs more pixels.
- The live feed is limited to 100 events and 200 team members.
- `Cache-Control` for `/public/*` API responses is 60 seconds; the website itself is static and
  cached by Vercel.

## Editorial sources and credits

See `frontend/web/README.md` for the artwork and editorial source list:

- Chapter history and network figures: `engineering-india-website` About page.
- Event dates, venues and activities: `engineering-india-website` Events archive and the
  Abhyudaya '25 festival announcement.
- Motto: `instagram.com/engineeringindia_rbu`.
- Campus address and reception: `rbunagpur.in/contact`.

Header logos are optimized copies of the Engineering India mark and Ramdeobaba University logo.
Font and icon licenses live under `public/fonts/` and `public/assets/`.

## Local verification

```powershell
cd frontend/web
npm ci
npm run dev -- --host 127.0.0.1 --port 5173
```

Check:

1. All six pages load and the shared header/footer appear (the Vite plugin must run; raw file open
   shows comment placeholders).
2. Events and Team show static content with JavaScript disabled.
3. With network access, published rows replace the static directories; emptying the tables keeps
   the static fallback.
4. Filters, past/upcoming toggle, timeline/gallery toggle, dialog open/close and hash deep links
   work after live content replaces the list.
5. The chapter track stays above scrolling photos and full width on mobile and desktop.
6. Reduced motion preference stops leaf wind and root animation.
7. Lighthouse and manual checks on a narrow viewport: no horizontal scroll, readable type,
   tappable controls.
