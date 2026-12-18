/* Public client config. The publishable key is safe to expose:
   Row Level Security limits anon reads to published content only. */
window.SITE_CONFIG = {
  supabaseUrl: "https://oyqaczokmcryycxbwjia.supabase.co",
  supabaseAnonKey: "sb_publishable_al6WwRy2wRa0xSJlP_Sjuw_yCVrR4yd",
  // Public reads go through the API so Vercel's CDN cache absorbs repeat
  // traffic instead of every visitor hitting Supabase (egress).
  apiUrl: "https://rbu-nagpur-api.vercel.app",
};
