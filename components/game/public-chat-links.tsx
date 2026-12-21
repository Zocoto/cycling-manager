import Link from "@/components/ui/app-link";
import { splitPublicChatLinks } from "@/lib/game/global-chat";

export function PublicChatLinks({
  text, authorDirectorId, inverted, original,
}: {
  text: string;
  authorDirectorId: string;
  inverted: boolean;
  original?: string;
}) {
  const className = "underline decoration-2 underline-offset-2 [overflow-wrap:anywhere] " +
    (inverted
      ? "decoration-[#F2C94C]/60 hover:text-[#F2C94C]"
      : "text-[#176951] decoration-[#42B99A]/55 hover:text-[#0B302B]");

  return splitPublicChatLinks(text, authorDirectorId, original).map((part, index) => {
    if (!part.href) return part.text;
    if (part.external) {
      return (
        <a key={index} href={part.href} target="_blank" rel="noopener noreferrer nofollow ugc" className={className}>
          {part.text}<span aria-hidden="true"> ↗</span>
        </a>
      );
    }
    return <Link key={index} href={part.href} className={className}>{part.text}</Link>;
  });
}
