import { redirect } from "next/navigation";
import { LEGAL_LINKS } from "../lib/legalLinks";

export default function UploadAgreementPage() {
  redirect(LEGAL_LINKS.contentPolicy);
}
