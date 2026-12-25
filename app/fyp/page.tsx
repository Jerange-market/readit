import type { Metadata } from "next";
import FypDashboard from "../components/FypDashboard";

export const metadata: Metadata = {
  title: "Discover | ReadIt",
  description:
    "Browse community-published books on ReadIt, ranked by reader likes and ratings.",
};

export default function FypPage() {
  return <FypDashboard />;
}
