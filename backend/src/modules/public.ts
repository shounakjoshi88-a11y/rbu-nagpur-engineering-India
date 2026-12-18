import type { FastifyInstance } from "fastify";
import { anonClient } from "../services/supabase.js";
import { fail, dbMsg } from "../utils/http.js";

const CACHE = "public, max-age=60, s-maxage=300, stale-while-revalidate=600";

/** Public read endpoints: published content only, explicit column lists, cached. */
export async function publicRoutes(app: FastifyInstance) {
  app.get("/public/events", async (_req, reply) => {
    const db = anonClient();
    const { data, error } = await db
      .from("events")
      .select("id,title,slug,description,venue,starts_at,ends_at,image_url,image_thumb_url,published_at,created_at")
      .eq("status", "published")
      .order("starts_at", { ascending: false, nullsFirst: false })
      .limit(100);
    if (error) return fail(reply, 400, dbMsg(error));
    reply.header("Cache-Control", CACHE);
    return { data };
  });

  app.get("/public/posts", async (_req, reply) => {
    const db = anonClient();
    const { data, error } = await db
      .from("posts")
      .select("id,title,slug,excerpt,image_url,image_thumb_url,published_at,created_at")
      .eq("status", "published")
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(100);
    if (error) return fail(reply, 400, dbMsg(error));
    reply.header("Cache-Control", CACHE);
    return { data };
  });

  app.get("/public/team", async (_req, reply) => {
    const db = anonClient();
    const { data, error } = await db
      .from("team_members")
      .select("id,name,role_title,year,branch,photo_url,photo_thumb_url,sort_order,published_at")
      .eq("status", "published")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true })
      .limit(200);
    if (error) return fail(reply, 400, dbMsg(error));
    reply.header("Cache-Control", CACHE);
    return { data };
  });
}
