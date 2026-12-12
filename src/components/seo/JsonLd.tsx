/**
 * JSON-LD structured data components for SEO
 * @see https://schema.org
 */

import { buildFactCheckJsonLd, type FactCheckJsonLdInput } from "@/lib/seo/factcheck-jsonld";
import { DATA_REUSE_TERMS_PATH, SITE_URL } from "@/config/site";

/** Safely serialize JSON-LD, escaping </script> to prevent injection. */
const safeJsonLd = (data: object): string =>
  JSON.stringify(data).replace(/<\/script/gi, "<\\/script");

interface PersonJsonLdProps {
  name: string;
  givenName?: string;
  familyName?: string;
  jobTitle?: string;
  affiliation?: string;
  image?: string;
  birthDate?: string;
  deathDate?: string;
  birthPlace?: string;
  url: string;
  sameAs?: string[];
  memberOf?: Array<{ name: string }>;
}

export function PersonJsonLd({
  name,
  givenName,
  familyName,
  jobTitle,
  affiliation,
  image,
  birthDate,
  deathDate,
  birthPlace,
  url,
  sameAs,
  memberOf,
}: PersonJsonLdProps) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Person",
    name,
    ...(givenName && { givenName }),
    ...(familyName && { familyName }),
    ...(jobTitle && { jobTitle }),
    ...(affiliation && {
      affiliation: {
        "@type": "PoliticalParty",
        name: affiliation,
      },
    }),
    ...(image && { image }),
    ...(birthDate && { birthDate }),
    ...(deathDate && { deathDate }),
    ...(birthPlace && {
      birthPlace: {
        "@type": "Place",
        name: birthPlace,
      },
    }),
    url,
    ...(sameAs && sameAs.length > 0 && { sameAs }),
    ...(memberOf &&
      memberOf.length > 0 && {
        memberOf: memberOf.map((org) => ({
          "@type": "Organization",
          name: org.name,
        })),
      }),
  };

  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
  );
}

interface OrganizationJsonLdProps {
  name: string;
  alternateName?: string;
  description?: string;
  logo?: string;
  url: string;
  foundingDate?: string;
  dissolutionDate?: string;
  sameAs?: string[];
}

export function OrganizationJsonLd({
  name,
  alternateName,
  description,
  logo,
  url,
  foundingDate,
  dissolutionDate,
  sameAs,
}: OrganizationJsonLdProps) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "PoliticalParty",
    name,
    ...(alternateName && { alternateName }),
    ...(description && { description }),
    ...(logo && { logo }),
    url,
    ...(foundingDate && { foundingDate }),
    ...(dissolutionDate && { dissolutionDate }),
    ...(sameAs && sameAs.length > 0 && { sameAs }),
  };

  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
  );
}

interface ParliamentaryGroupJsonLdProps {
  name: string;
  alternateName?: string;
  description?: string;
  url: string;
  foundingDate?: string;
  dissolutionDate?: string;
  memberOf?: { name: string; url: string };
}

export function ParliamentaryGroupJsonLd({
  name,
  alternateName,
  description,
  url,
  foundingDate,
  dissolutionDate,
  memberOf,
}: ParliamentaryGroupJsonLdProps) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name,
    ...(alternateName && { alternateName }),
    ...(description && { description }),
    url,
    ...(foundingDate && { foundingDate }),
    ...(dissolutionDate && { dissolutionDate }),
    ...(memberOf && {
      memberOf: {
        "@type": "GovernmentOrganization",
        name: memberOf.name,
        url: memberOf.url,
      },
    }),
  };

  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
  );
}

interface WebSiteJsonLdProps {
  name: string;
  description: string;
  url: string;
}

export function WebSiteJsonLd({ name, description, url }: WebSiteJsonLdProps) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name,
    description,
    url,
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${url}/recherche?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };

  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
  );
}

interface BreadcrumbJsonLdProps {
  items: Array<{
    name: string;
    url?: string;
  }>;
}

export function BreadcrumbJsonLd({ items }: BreadcrumbJsonLdProps) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      // Google uses the containing page URL when the last step omits item.
      ...(item.url && { item: item.url }),
    })),
  };

  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
  );
}

interface DefinedTermJsonLdProps {
  name: string;
  description: string;
  url: string;
  alternateNames?: string[];
  sourceUrl: string;
  termSetUrl: string;
}

/** A reviewed civic definition attached to its source and to the presidential glossary. */
export function DefinedTermJsonLd({
  name,
  description,
  url,
  alternateNames = [],
  sourceUrl,
  termSetUrl,
}: DefinedTermJsonLdProps) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "DefinedTerm",
    name,
    description,
    url,
    ...(alternateNames.length > 0 && { alternateName: alternateNames }),
    sameAs: sourceUrl,
    inDefinedTermSet: {
      "@type": "DefinedTermSet",
      name: "Repères pour comprendre les programmes de la présidentielle 2027",
      url: termSetUrl,
    },
  };

  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
  );
}

interface DefinedTermSetJsonLdProps {
  name: string;
  description: string;
  url: string;
  terms: Array<{ name: string; url: string }>;
}

export function DefinedTermSetJsonLd({ name, description, url, terms }: DefinedTermSetJsonLdProps) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "DefinedTermSet",
    name,
    description,
    url,
    hasDefinedTerm: terms.map((term) => ({
      "@type": "DefinedTerm",
      name: term.name,
      url: term.url,
    })),
  };

  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
  );
}

interface VideoObjectJsonLdProps {
  videos: ReadonlyArray<{
    name: string;
    description: string;
    /** AAAA-MM-JJ */
    uploadDate: string;
    /** Absolute URLs of the poster images. */
    thumbnailUrls: string[];
    /** Public page of the video on its host. */
    url: string;
    embedUrl: string;
  }>;
}

/** Videos shown on a page, one VideoObject each, so search and answer engines can cite them. */
export function VideoObjectJsonLd({ videos }: VideoObjectJsonLdProps) {
  if (videos.length === 0) return null;
  const jsonLd = videos.map((video) => ({
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: video.name,
    description: video.description,
    uploadDate: video.uploadDate,
    thumbnailUrl: video.thumbnailUrls,
    url: video.url,
    embedUrl: video.embedUrl,
    inLanguage: "fr-FR",
  }));

  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
  );
}

interface FAQJsonLdProps {
  questions: Array<{
    question: string;
    answer: string;
  }>;
}

export function FAQJsonLd({ questions }: FAQJsonLdProps) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: questions.map((q) => ({
      "@type": "Question",
      name: q.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: q.answer,
      },
    })),
  };

  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
  );
}

interface ItemListJsonLdProps {
  name: string;
  description?: string;
  items: Array<{
    name: string;
    url: string;
    image?: string;
    position?: number;
  }>;
  url: string;
  /**
   * `person` (default, every list before this prop) wraps each entry in a Person. `page` writes the
   * plain ListItem form, name and url, for a list of pages that are not people (scrutins).
   */
  itemKind?: "person" | "page";
}

export function ItemListJsonLd({
  name,
  description,
  items,
  url,
  itemKind = "person",
}: ItemListJsonLdProps) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    ...(description && { description }),
    url,
    numberOfItems: items.length,
    itemListElement: items.map((item, index) => {
      const position = item.position || index + 1;
      if (itemKind === "page") {
        return { "@type": "ListItem", position, name: item.name, url: item.url };
      }
      return {
        "@type": "ListItem",
        position,
        item: {
          "@type": "Person",
          name: item.name,
          url: item.url,
          ...(item.image && { image: item.image }),
        },
      };
    }),
  };

  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
  );
}

interface EventJsonLdProps {
  name: string;
  description?: string;
  startDate: string;
  location?: string;
  url: string;
  organizer?: string;
}

export function EventJsonLd({
  name,
  description,
  startDate,
  location,
  url,
  organizer,
}: EventJsonLdProps) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Event",
    name,
    ...(description && { description }),
    startDate,
    eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
    ...(location && {
      location: {
        "@type": "Place",
        name: location,
      },
    }),
    url,
    ...(organizer && {
      organizer: {
        "@type": "Organization",
        name: organizer,
      },
    }),
  };

  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
  );
}

interface LegislationJsonLdProps {
  name: string;
  alternateName?: string | string[];
  description?: string;
  datePublished?: string;
  legislationIdentifier?: string;
  url: string;
}

export function LegislationJsonLd({
  name,
  alternateName,
  description,
  datePublished,
  legislationIdentifier,
  url,
}: LegislationJsonLdProps) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Legislation",
    name,
    ...(alternateName && { alternateName }),
    ...(description && { description }),
    ...(datePublished && { datePublished }),
    ...(legislationIdentifier && { legislationIdentifier }),
    url,
  };

  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
  );
}

interface ArticleJsonLdProps {
  headline: string;
  description?: string;
  datePublished?: string;
  dateModified?: string;
  url: string;
  image?: string;
  author?: {
    name: string;
    url?: string;
  };
  about?: {
    name: string;
    url: string;
  };
}

export function ArticleJsonLd({
  headline,
  description,
  datePublished,
  dateModified,
  url,
  image,
  author,
  about,
}: ArticleJsonLdProps) {
  const resolvedAuthor = author ?? { name: "Poligraph", url: "https://poligraph.fr" };
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline,
    ...(description && { description }),
    ...(datePublished && { datePublished }),
    ...(dateModified && { dateModified }),
    url,
    ...(image && { image }),
    author: {
      "@type": "Organization",
      name: resolvedAuthor.name,
      ...(resolvedAuthor.url && { url: resolvedAuthor.url }),
    },
    ...(about && {
      about: {
        "@type": "Person",
        name: about.name,
        url: about.url,
      },
    }),
    publisher: {
      "@type": "Organization",
      name: "Poligraph",
    },
  };

  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
  );
}

// ─── Fact-check page ──────────────────────────────────────────

/** A WebPage citing the newsroom's article, never a ClaimReview: see buildFactCheckJsonLd. */
export function FactCheckJsonLd(props: FactCheckJsonLdInput) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: safeJsonLd(buildFactCheckJsonLd(props)) }}
    />
  );
}

interface GovernmentOrganizationJsonLdProps {
  name: string;
  alternateName?: string;
  description?: string;
  url: string;
  logo?: string;
  address?: string;
}

export function GovernmentOrganizationJsonLd({
  name,
  alternateName,
  description,
  url,
  logo,
  address,
}: GovernmentOrganizationJsonLdProps) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "GovernmentOrganization",
    name,
    ...(alternateName && { alternateName }),
    ...(description && { description }),
    url,
    ...(logo && { logo }),
    ...(address && {
      address: {
        "@type": "PostalAddress",
        addressCountry: "FR",
        addressLocality: address,
      },
    }),
  };

  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
  );
}

interface AdministrativeAreaJsonLdProps {
  name: string;
  url: string;
  /** Official code, e.g. the INSEE code of a commune. */
  identifier?: { propertyID: string; value: string };
  containedInPlace?: { name: string; url?: string };
}

/** A territory (commune, department, region). Only facts the page itself displays. */
export function AdministrativeAreaJsonLd({
  name,
  url,
  identifier,
  containedInPlace,
}: AdministrativeAreaJsonLdProps) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "AdministrativeArea",
    name,
    url,
    ...(identifier && { identifier: { "@type": "PropertyValue", ...identifier } }),
    ...(containedInPlace && {
      containedInPlace: { "@type": "AdministrativeArea", ...containedInPlace },
    }),
  };

  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
  );
}

interface CollectionPageJsonLdProps {
  name: string;
  description: string;
  url: string;
  numberOfItems?: number;
  /** ISO date of the last change of the content, never the render date. */
  dateModified?: string;
  about?: {
    name: string;
    url: string;
  };
  /** Schema type of `about`: an organization (default) or a person. */
  aboutType?: "Organization" | "Person";
}

export function DatasetJsonLd({
  name,
  description,
  url,
  dateModified,
  source,
}: {
  name: string;
  description: string;
  url: string;
  dateModified?: string;
  /**
   * The public dataset this one is built from, when there is a single one. Google validates a
   * nested Dataset as a Dataset rich result of its own, so it carries the same required fields.
   */
  source?: {
    name: string;
    description: string;
    url: string;
    creator: { name: string; url: string };
    license: string;
  };
}) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name,
    description,
    url,
    ...(dateModified ? { dateModified } : {}),
    ...(source
      ? {
          isBasedOn: {
            "@type": "Dataset",
            name: source.name,
            description: source.description,
            url: source.url,
            creator: { "@type": "Organization", ...source.creator },
            license: source.license,
          },
        }
      : {}),
    creator: { "@type": "Organization", name: "Poligraph", url: "https://poligraph.fr" },
    license: `${SITE_URL}${DATA_REUSE_TERMS_PATH}`,
    distribution: [{ "@type": "DataDownload", encodingFormat: "text/html", contentUrl: url }],
  };
  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
  );
}

export function AffairItemListJsonLd({
  name,
  items,
}: {
  name: string;
  items: Array<{ url: string; name: string }>;
}) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    numberOfItems: items.length,
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: it.url,
      name: it.name,
    })),
  };
  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
  );
}

export function CollectionPageJsonLd({
  name,
  description,
  url,
  numberOfItems,
  dateModified,
  about,
  aboutType = "Organization",
}: CollectionPageJsonLdProps) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name,
    description,
    url,
    ...(dateModified && { dateModified }),
    ...(numberOfItems !== undefined && {
      mainEntity: {
        "@type": "ItemList",
        numberOfItems,
      },
    }),
    ...(about && {
      about: {
        "@type": aboutType,
        name: about.name,
        url: about.url,
      },
    }),
    publisher: {
      "@type": "Organization",
      name: "Poligraph",
    },
  };

  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
  );
}
