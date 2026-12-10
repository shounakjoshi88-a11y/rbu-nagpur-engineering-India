# Web (public site)

Public static site, imported from the private `shounakjoshi88-a11y/web-demo-site` repo on 2026-12-10. The **white Tree theme is the default** at `/`; the original beige/classic theme remains at `/classic.html`.

## Files

- `index.html` — Tree theme (was `theme-tree.html`)
- `classic.html` — original classic theme (was `index.html`)
- `public/theme-tree.css`, `public/tree-bg.js` — Tree theme styles and canvas animation
- `public/media/` — photography and logos
- `public/assets/site-chrome.css`, `public/butterfly/` — the butterfly piece and its back-link styling

Static assets live in `public/` so Vite copies them verbatim into `dist/`. HTML references them with root-absolute paths (`/media/...`).

## Commands

```bash
npm install
npm run dev      # local dev server
npm run build    # emits dist/
npm run preview  # preview the build locally
```

The existing `src/` folders are empty placeholders reserved for the planned React rewrite. External links still point at the old `engineering-india-website.rbu-2026.workers.dev` routes; they will be replaced when the backend and dynamic content are wired in.
