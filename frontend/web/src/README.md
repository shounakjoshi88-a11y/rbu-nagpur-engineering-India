# Web source

The public website keeps most of its pages as hand-written HTML files at the root of
`frontend/web` (`index.html`, `about.html`, `events.html`, `team.html`, `contact.html`,
`join.html`). This `src/` folder holds the TypeScript shell renderer and the two ES modules that
Vite bundles into `dist/`.

## What lives here

- `components/layout/shell.ts` - exports `pages`, `header(active)` and `footer(active)`. The
  `chapter-layout` plugin in `vite.config.ts` injects the header and footer into every page by
  replacing `<!-- chapter-header -->` and `<!-- chapter-footer -->` at build time. It also defines
  the six page entry points for `npm run build`.
- `motion.js` - viewport-driven motion: the `.chapter-track` timeline navigation, generated root
  strands aligned to the `--rail` variable, growth reveal on scroll, reduced-motion handling and
  lazy loading of the hero leaf wind.
- `wind.js` - projects nine paper leaves onto the hero canvas with Three.js camera math (no WebGL
  renderer). Loads only when the hero is visible, motion is allowed and data saver is off.
- The remaining folders (`.gitkeep` placeholders) are reserved for future structure:
  - `components/ui/` - small reusable UI pieces
  - `features/auth/`, `features/content/`, `features/events/` - feature-specific code
  - `hooks/`, `lib/`, `styles/`, `types/` - cross-cutting helpers

## What does not live here

Classic deferred scripts and styles are served straight from `frontend/web/public/`:

- `public/js/site.js` - mobile menu and back-to-top button
- `public/js/contact.js` - mailto contact form
- `public/dynamic.js` - live Events and Team directories, filters, timeline/gallery controls and
  detail dialog
- `public/upscale.js` - client-side image enhancement capped by pixel budget and LRU cache
- `public/site-config.js` - Supabase project URL and publishable key
- `public/site.css` - entry sheet that imports the ordered stylesheet modules in
  `public/styles/site/`

See [../../../docs/website.md](../../../docs/website.md) for the full page, script, artwork and CSP
reference.
