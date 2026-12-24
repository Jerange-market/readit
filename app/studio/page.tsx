import type { Metadata } from "next";
import WritingStudio from "../components/WritingStudio";

export const metadata: Metadata = {
  title: "Writing Studio | ReadIt",
  description: "Write, autosave, and publish your book inside ReadIt.",
};

export default function StudioPage() {
  return <WritingStudio />;
}
