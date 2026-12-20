import { notFound } from "next/navigation";
import { SeasonSixGalaPreview } from "@/components/game/season-six-gala-preview";

export default function GalaSeasonSixInvitationPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <main className="min-h-screen bg-[#f4f6f3] px-3 py-5 sm:p-8">
      <SeasonSixGalaPreview />
    </main>
  );
}
