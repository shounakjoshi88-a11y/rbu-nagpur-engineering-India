# Engineering India RBU public site

Run `npm ci` and `npm run dev` from this directory. `npm run build` produces static files under `dist/` for hosting at the domain root. Use `npm run preview` to check that build. The admin app builds separately in `../admin`.

## How the story works

Home follows six moments from the RBU chapter’s year. Each links to a specific event ID in the full chronological archive. Keep those anchors in sync when changing the featured events. About covers the wider network and local partnerships. Events, Team, Contact and Join let visitors explore the work, find a coordinator or start an email. The original standalone butterfly experiment is available at `/butterfly/`.

- The Vite transforms in `vite.config.ts` render the shared navigation, logo lockup and footer from `src/components/layout/shell.ts` into every page, and inject canonical, robots, Open Graph image metadata and Organization/WebSite JSON-LD into every page head. `public/robots.txt` and `public/sitemap.xml` provide crawl and sitemap discovery for the production origin. Use the dev server or built output to see these components.
- `public/site.css` is an entry sheet that imports the ordered modules in `public/styles/site/` (`01-fonts.css` to `10-utilities.css`), which together define type, layout, forms and shared components. `public/story.css` adds the illustrated openings, timeline, gallery controls and motion. `public/js/site.js` handles mobile navigation.
- `public/dynamic.js` enhances the archive and roster with search, filters and detail dialogs. A successful, nonempty response from the existing Supabase feed replaces that directory. Published events have no category field, so their filter is text-only. Static event IDs remain available to direct links. With JavaScript disabled the static stories are expanded.
- `src/motion.js` observes nearby articles and updates the root illustration and date selector. Filters and layout changes rebuild the selector. Try the keyboard controls, previous/next buttons and gallery switch with a filtered list.
- `src/wind.js` loads only when the hero is visible and animation is enabled. Three.js provides perspective projection and rotation for leaves drawn on a transparent 2D canvas. The pixel budget is capped and the loop stops when paused, offscreen or in a background tab. Reduced motion and browser data saver skip the effect.
- Contact opens a draft in the visitor’s email app. Join also uses email until a recruitment form is available. These actions keep the repository’s existing chapter address.

## Artwork and credits

Run `npm run art` in this directory to regenerate the seeded banyan illustrations and the admin sign-in background from `scripts/illustrate.mjs`. The plate is drawn in charcoal on ivory, with a terracotta sun. It includes two students, a road bicycle and Deekshabhoomi. The WebP exports are committed so serving the site requires no canvas library. The braided root, rosette, floral wheel, Warli-inspired dancers and Deekshabhoomi line drawing are hand-coded SVGs in `public/art/`.

The chapter photography and Vidarbha Vaibhav logo come from the project. The header uses optimized copies of the [Engineering India mark](https://engineering-india-website.rbu-2026.workers.dev/homepage/Engineering%20India%20logo.png) and [Ramdeobaba University logo](https://rbunagpur.in/wp-content/uploads/2025/03/finallogo.png). The favicon is from the chapter site. The self-hosted [Newsreader](https://github.com/google/fonts/tree/main/ofl/newsreader), [Geist](https://github.com/google/fonts/tree/main/ofl/geist) and [Noto Serif Devanagari](https://github.com/google/fonts/tree/main/ofl/notoserifdevanagari) fonts are subset for the site. The Devanagari subset covers the banyan caption and festival motto. Extend it when adding new Devanagari copy. Font and Lucide icon licenses live in `public/fonts/` and `public/assets/`.

## Contributors

Chapter members contributed five merged website PRs. Full details are in the repository README
and `docs/website.md`.

- **Trisha Thepale (`@trisha10-ui`):** PR #3 Open Graph preview tags, PR #4 floating back-to-top
  button, PR #6 team page year groups, social icon links and card styling, PR #7 General Secretary
  and Associate Secretary position updates.
- **Richa Chandak (`@Richa220106`):** PR #5 Past and Upcoming event options on the Events page.

## Editorial sources

- The [chapter history](https://engineering-india-website.rbu-2026.workers.dev/about) describes the network’s founding in 2010, eight colleges and 350+ coordinators. Those figures describe the wider organisation. The Team page lists RBU members.
- The [chapter archive](https://engineering-india-website.rbu-2026.workers.dev/events) supplies the event dates, venues and activities. The [festival announcement](https://www.instagram.com/reel/DUIzqfJDOVm/) also dates Abhyudaya ’25 to 8 February 2026 at Smruti Mandir Parisar in Reshimbagh.
- The [RBU chapter profile](https://www.instagram.com/engineeringindia_rbu/) supplies the motto. [Ramdeobaba University](https://rbunagpur.in/contact/) lists the campus address and reception number.
