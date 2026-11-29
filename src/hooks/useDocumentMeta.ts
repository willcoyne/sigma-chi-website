import { useEffect } from "react";
import { ROUTE_META, documentTitle, canonicalUrl } from "../data/seo";
import type { RouteMeta, RoutePath } from "../data/seo";

// Per-route <title>/<meta> management without a dependency (no react-helmet).
// The build already writes each route's head into its static HTML (see
// scripts/prerender-routes.mjs); this hook keeps the head right as the visitor
// navigates client-side — for screen readers announcing the document title
// (WCAG SC 2.4.2), for browser history and bookmarks, and for crawlers that
// render JavaScript. Existing elements are reused so navigation never appends
// duplicates, and nothing is removed on cleanup: the next route overwrites
// the tags instead of blanking the title for a frame.

function upsertMeta(attribute: "name" | "property", key: string, content: string): void {
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);

  if (!tag) {
    tag = document.createElement("meta");
    tag.setAttribute(attribute, key);
    document.head.appendChild(tag);
  }

  tag.setAttribute("content", content);
}

function upsertCanonical(href: string): void {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');

  if (!link) {
    link = document.createElement("link");
    link.setAttribute("rel", "canonical");
    document.head.appendChild(link);
  }

  link.setAttribute("href", href);
}

/**
 * Sets the document title, description, canonical URL and social tags for a
 * page. Pass the route's path, whose metadata lives in src/data/seo.ts, or a
 * RouteMeta for a page with no fixed path (the 404 page). A 404 gets no
 * canonical and is marked noindex.
 */
export function useDocumentMeta(route: RoutePath | RouteMeta): void {
  const meta = typeof route === "string" ? ROUTE_META[route] : route;
  const path = typeof route === "string" ? route : null;

  useEffect(() => {
    const title = documentTitle(meta);
    document.title = title;
    upsertMeta("property", "og:title", title);
    upsertMeta("name", "twitter:title", title);
    upsertMeta("name", "description", meta.description);
    upsertMeta("property", "og:description", meta.description);
    upsertMeta("name", "twitter:description", meta.description);
    upsertMeta("name", "robots", path ? "index, follow, max-image-preview:large" : "noindex");

    if (path) {
      const url = canonicalUrl(path);
      upsertCanonical(url);
      upsertMeta("property", "og:url", url);
    }
  }, [meta, path]);
}
