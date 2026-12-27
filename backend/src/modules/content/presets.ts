import type { FastifyInstance } from "fastify";
import { registerContent } from "./register.js";

/** Registers the three content collections backed by the generic content flow. */
export function contentRoutes(app: FastifyInstance) {
  registerContent(app, {
    path: "events",
    table: "events",
    subjectType: "event",
    titleField: "title",
    fields: ["title", "slug", "description", "venue", "starts_at", "ends_at", "image_url", "image_thumb_url"],
    requiredFields: ["starts_at"],
    orderBy: "starts_at",
    orderAsc: false,
  });
  registerContent(app, {
    path: "posts",
    table: "posts",
    subjectType: "post",
    titleField: "title",
    fields: ["title", "slug", "excerpt", "body", "image_url", "image_thumb_url"],
    orderBy: "created_at",
    orderAsc: false,
  });
  registerContent(app, {
    path: "team-members",
    table: "team_members",
    subjectType: "team_member",
    titleField: "name",
    fields: ["name", "role_title", "year", "branch", "photo_url", "photo_thumb_url", "email", "linkedin_url", "instagram_url", "sort_order"],
    requiredFields: ["role_title"],
    orderBy: "sort_order",
    orderAsc: true,
  });
}
