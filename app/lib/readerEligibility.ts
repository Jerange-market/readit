import { supabase } from "../supabase";

export async function isActiveReaderAccount(): Promise<{ active: boolean; error: string | null }> {
  const { data, error } = await supabase.rpc("is_active_readit_user");
  if (error) return { active: false, error: error.message };
  return { active: Boolean(data), error: null };
}
