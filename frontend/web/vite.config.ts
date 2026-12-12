import { basename, resolve } from "node:path";
import { defineConfig } from "vite";

import { pages, header, footer } from "./src/components/layout/shell.ts";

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
  ],
  input: Object.fromEntries(pages.map((name) => [name, resolve(import.meta.dirname, `${name}.html`)])),
});
