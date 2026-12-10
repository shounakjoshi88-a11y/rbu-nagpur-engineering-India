# Web (public site)

Public static site, imported from the private `shounakjoshi88-a11y/web-demo-site` repo on 2026-12-10. The **white Tree theme is the default** at `/`; the original beige/classic theme remains at `/classic.html`.

## Files

- `index.html` — Tree theme home (was `theme-tree.html`)
- `classic.html` — original classic theme (was `index.html`)
- `about.html`, `events.html`, `team.html`, `contact.html`, `join.html` — Tree-theme subpages
- `public/theme-tree.css`, `public/tree-bg.js` — Tree theme styles and canvas animation
- `public/subpages.css` — shared layout for the subpages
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

The subpages use copy extracted from the v0 site at `engineering-india-website.rbu-2026.workers.dev` (About, Events and the team roster), expanded with public sources linked inline on each page: `engineeringindia.co.in` (Abhyudaya), `vidarbhavaibhav.org` (UPAY), and `rbunagpur.in/contact` (campus address and phone). The v0 Contact and Join pages were still placeholders, so those two remain intentionally light until the real content and backend arrive. Individual event links on the home page still point to the v0 event routes.

The existing `src/` folders are empty placeholders reserved for the planned React rewrite.
