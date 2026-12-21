import { redirect } from "next/navigation";
import { LEGAL_LINKS } from "../lib/legalLinks";

export default function PrivacyPage() {
  redirect(LEGAL_LINKS.privacy);
}
