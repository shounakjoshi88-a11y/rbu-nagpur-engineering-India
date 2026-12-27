export const TABLE_BY_SUBJECT: Record<string, string> = {
  event: "events",
  post: "posts",
  team_member: "team_members",
  junior: "juniors",
};
export const TITLE_FIELD: Record<string, string> = {
  event: "title",
  post: "title",
  team_member: "name",
  junior: "full_name",
};
export const IMAGE_FIELDS: Record<string, string[]> = {
  event: ["title", "image_url", "image_thumb_url", "description"],
  post: ["title", "image_url", "image_thumb_url", "excerpt"],
  team_member: ["name", "photo_url", "photo_thumb_url"],
  junior: ["full_name"],
};
