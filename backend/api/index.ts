// Vercel serverless entrypoint. The handler itself lives in src/app.ts so
// both possible entrypoints (this file, or src/app.ts resolved by the
// Fastify framework preset) export the same working default handler.
export { default } from "../src/app.js";
