import type { FastifyInstance } from "fastify";
import { anonClient } from "../services/supabase.js";
import { fail } from "../utils/http.js";

/** Public read endpoints: published content only, no auth required. */
export async function publicRoutes(app: FastifyInstance) {
  app.get("/public/events", async (_req, reply) => {
    const db = anonClient();
    const { data, error } = await db
      .from("events")
      .select("*")
      .eq("status", "published")
      .order("starts_at", { ascending: false, nullsFirst: false })
      .limit(100);
    if (error) return fail(reply, 400, error.message);
    return { data };
  });

  app.get("/public/posts", async (_req, reply) => {
    const db = anonClient();
    const { data, error } = await db
      .from("posts")
      .select("*")
      .eq("status", "published")
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(100);
    if (error) return fail(reply, 400, error.message);
    return { data };
  });

  app.get("/public/team", async (_req, reply) => {
    const db = anonClient();
    const { data, error } = await db
      .from("team_members")
      .select("*")
      .eq("status", "published")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true })
      .limit(200);
    if (error) return fail(reply, 400, error.message);
    return { data };
  });
}
