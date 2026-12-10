import { resolve } from "node:path";
import { defineConfig } from "vite";

const pages = ["index", "classic", "about", "events", "team", "contact", "join"];

export default defineConfig({
  input: Object.fromEntries(
    pages.map((name) => [name, resolve(import.meta.dirname, `${name}.html`)])
  ),
});
