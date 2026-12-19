import type { Metadata } from "next";
import FypDashboard from "../components/FypDashboard";

export const metadata: Metadata = {
  title: "For You | ReadIt",
  description:
    "Discover trending books written and published by the ReadIt community, ranked by real reader likes and ratings.",
};

export default function FypPage() {
  return <FypDashboard />;
}
