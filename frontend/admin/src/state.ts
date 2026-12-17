

import type { Session } from "@supabase/supabase-js";
import type { Flash, Profile, Tab } from "./types";

/** App-wide mutable state shared by pages and feature modules. */
export const state = {
  session: null as Session | null,
  profile: null as Profile | null,
  tab: "submit" as Tab,
  submissionType: "event",
  flash: null as Flash | null,
  lastRenderedTab: null as Tab | null,
  tabRender: 0,
  inviteFlow: false,
  pendingInviteToken: null as string | null,
};