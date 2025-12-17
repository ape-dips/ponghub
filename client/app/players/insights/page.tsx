import { redirect } from "next/navigation";

export default function PlayerInsightsRedirectPage() {
  redirect("/players/stats");
}
