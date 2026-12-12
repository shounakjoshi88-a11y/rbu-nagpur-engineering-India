# Engineering India RBU public site

Run `npm ci` and `npm run dev` for development. `npm run build` produces a static `dist/` directory for hosting at the domain root. Use `npm run preview` to check that build.

- The six HTML entries are Home, About, Events, Team, Contact and Join. The standalone butterfly experiment lives at `/butterfly/`.
- `public/site.css` defines the palette, typography and responsive layouts. `public/js/site.js` handles mobile navigation. The homepage keeps the canvas banyan from `public/theme-flag.js`.
- `public/dynamic.js` adds search, filters and detail dialogs to the event and team archives. Approved Supabase rows replace the corresponding archive only when the feed returns data. The static event IDs are also used for homepage links. Published events have no category field, so only text search is available for that feed.
- Contact opens a draft in the visitor’s email app. Join provides a prefilled email while recruitment details are being finalised.
- Chapter photography and the original logo are in `public/media/`. The illustrated Nagpur skyline was created for this redesign. The self-hosted DM Sans and Fraunces fonts and the Lucide icons have licenses in `public/fonts/` and `public/assets/`.
