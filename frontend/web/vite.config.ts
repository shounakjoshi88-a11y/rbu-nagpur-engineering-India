import { basename, resolve } from "node:path";
import { defineConfig } from "vite";

import { pages, header, footer } from "./src/components/layout/shell.ts";

const SITE_URL = "https://rbu-nagpur-engineering-india.vercel.app";

const PAGE_PATHS: Record<string, string> = {
  index: "/",
  about: "/about.html",
  events: "/events.html",
  team: "/team.html",
  join: "/join.html",
  contact: "/contact.html",
};

const STRUCTURED_DATA = JSON.stringify({
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: "Engineering India RBU Nagpur",
      alternateName: "Engineering India RBU",
      url: `${SITE_URL}/`,
      logo: `${SITE_URL}/favicon.png`,
      description:
        "Student-driven engineering and community service chapter at Ramdeobaba University, Nagpur.",
      email: "engineeringindia@rbu.ac.in",
      address: {
        "@type": "PostalAddress",
        addressLocality: "Nagpur",
        addressRegion: "Maharashtra",
        addressCountry: "IN",
      },
      sameAs: [
        "https://www.instagram.com/engineeringindia_rbu/",
        "https://www.linkedin.com/company/engineeringindia-2047/",
        "https://www.youtube.com/@EngineeringIndia_RBU",
      ],
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: `${SITE_URL}/`,
      name: "Engineering India RBU Nagpur",
      publisher: { "@id": `${SITE_URL}/#organization` },
      inLanguage: "en-IN",
    },
  ],
});

export default defineConfig({
  plugins: [
    {
      name: "chapter-layout",
      transformIndexHtml: {
        order: "pre",
        handler(html, context) {
          const page = basename(context.filename, ".html");
          return html
            .replace("<!-- chapter-header -->", header(page))
            .replace("<!-- chapter-footer -->", footer(page));
        },
      },
    },
    {
      name: "chapter-seo",
      transformIndexHtml: {
        order: "post",
        handler(html, context) {
          const page = basename(context.filename, ".html");
          const path = PAGE_PATHS[page];
          if (!path) return html;
          const canonical = `${SITE_URL}${path}`;
          const tags = [
            `<link rel="canonical" href="${canonical}" />`,
            `<link rel="sitemap" type="application/xml" title="Sitemap" href="/sitemap.xml" />`,
            `<meta name="robots" content="index, follow, max-image-preview:large" />`,
            `<meta property="og:image:width" content="2200" />`,
            `<meta property="og:image:height" content="1467" />`,
            `<meta property="og:image:alt" content="Engineering India RBU Nagpur" />`,
            `<meta name="twitter:url" content="${canonical}" />`,
            `<script type="application/ld+json">${STRUCTURED_DATA}</script>`,
          ].join("\n    ");
          return html.replace("</head>", `    ${tags}\n  </head>`);
        },
      },
    },
  ],
  input: Object.fromEntries(pages.map((name) => [name, resolve(import.meta.dirname, `${name}.html`)])),
});
