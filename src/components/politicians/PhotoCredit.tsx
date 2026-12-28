import type { PhotoCredit as PhotoCreditData } from "@/lib/photos/commons-credit";

/**
 * Credit under a portrait (#1671): author and licence, linked to the file page where the full
 * terms are. Required by the CC BY, CC BY-SA and Art Libre licences of the Commons portraits.
 */
export function PhotoCredit({ credit }: { credit: PhotoCreditData }) {
  const text = credit.author ? `${credit.author}, ${credit.license}` : credit.license;
  return (
    <figcaption className="mt-1 max-w-48 text-xs text-muted-foreground sm:max-w-28">
      <a
        href={credit.pageUrl}
        target="_blank"
        rel="noopener noreferrer license"
        title={`Photo : ${text} (Wikimedia Commons, nouvel onglet)`}
        className="inline-flex min-h-11 items-center underline decoration-dotted underline-offset-2 hover:text-foreground"
      >
        <span className="line-clamp-2 break-words">Photo : {text}</span>
        <span className="sr-only"> (Wikimedia Commons, nouvel onglet)</span>
      </a>
    </figcaption>
  );
}
