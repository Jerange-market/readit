import { redirect } from "next/navigation";
import { LEGAL_LINKS } from "../lib/legalLinks";

export default function TermsPage() {
  redirect(LEGAL_LINKS.terms);
}
