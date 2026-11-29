// Search and sharing metadata for every route, in one place. The pages read
// it at runtime (useDocumentMeta) and the build reads it to write each route's
// static <head> (scripts/prerender-routes.mjs via src/entry-server.tsx), so a
// crawler that never runs JavaScript sees the same title and description.
//
// Titles lead with "Sigma Chi at WashU" phrasing because that is how people
// search for the colony ("washu sigma chi", "sigma chi washu"); the full
// university name sits beside it for searches that spell it out.

export const SITE_URL = "https://washusigmachi.org";
export const SITE_NAME = "Sigma Chi at WashU";

export interface RouteMeta {
  /** Page name. The site name is appended unless `fullTitle` is set. */
  title: string;
  description: string;
  /** Use `title` verbatim as the document title. */
  fullTitle?: boolean;
}

export const ROUTE_META = {
  "/": {
    title: "Sigma Chi at WashU | Washington University in St. Louis",
    fullTitle: true,
    description:
      "Sigma Chi at WashU: the Sigma Chi colony at Washington University in St. Louis, now recruiting its founding class. Friendship, Justice and Learning since 1855.",
  },
  "/history": {
    title: "Our History",
    description:
      "Sigma Chi began with seven students at Miami University in 1855. Follow that story through to the founding class now building a colony at WashU.",
  },
  "/values": {
    title: "Values & Creed",
    description:
      "Friendship, Justice and Learning — the Three Great Aims behind the motto In Hoc Signo Vinces, plus the shield, the white cross and the Sweetheart song.",
  },
  "/colony": {
    title: "The Colony Today",
    description:
      "What being a colony means, and where ours stands: a founding class recruiting at WashU, in Good Standing with the Interfraternity Council.",
  },
  "/philanthropy": {
    title: "Philanthropy",
    description:
      "The Huntsman Cancer Foundation has been Sigma Chi's sole national philanthropic partner since December 2012. The WashU colony is joining that work.",
  },
  "/contact": {
    title: "Join Us",
    description:
      "Interested in Sigma Chi's founding class at Washington University in St. Louis? Send the colony a message, or follow the build on Instagram.",
  },
  "/privacy": {
    title: "Privacy Policy",
    description:
      "The Sigma Chi at WashU site collects one thing: what you type into the contact form. Here is exactly what happens to it.",
  },
  "/terms": {
    title: "Terms of Use",
    description:
      "The ground rules for the Sigma Chi at WashU website: what it is, what it isn't, and what belongs to whom.",
  },
  "/accessibility": {
    title: "Accessibility Statement",
    description:
      "What the Sigma Chi at WashU site does for accessibility so far, what is still missing, and how to tell the colony when something doesn't work.",
  },
} satisfies Record<string, RouteMeta>;

export type RoutePath = keyof typeof ROUTE_META;

export const NOT_FOUND_META: RouteMeta = {
  title: "Page Not Found",
  description: "That page doesn't exist on the Sigma Chi at WashU site.",
};

export function documentTitle(meta: RouteMeta): string {
  return meta.fullTitle ? meta.title : `${meta.title} | ${SITE_NAME}`;
}

/** Absolute canonical URL. Non-root routes end in "/", matching the sitemap
 *  and GitHub Pages, which 301s "/history" to "/history/". */
export function canonicalUrl(path: string): string {
  return path === "/" ? `${SITE_URL}/` : `${SITE_URL}${path.replace(/\/+$/, "")}/`;
}
