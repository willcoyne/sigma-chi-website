import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { useDocumentMeta } from "./useDocumentMeta";
import { ROUTE_META, NOT_FOUND_META, canonicalUrl, documentTitle } from "../data/seo";
import type { RouteMeta, RoutePath } from "../data/seo";

function Page({ route }: { route: RoutePath | RouteMeta }) {
  useDocumentMeta(route);
  return null;
}

const head = (selector: string, attribute = "content") =>
  document.head.querySelector(selector)?.getAttribute(attribute);

describe("seo metadata", () => {
  it("gives every route a title that names the site and a description of search-result length", () => {
    for (const [path, meta] of Object.entries(ROUTE_META)) {
      expect(documentTitle(meta), path).toMatch(/Sigma Chi at WashU/);
      expect(meta.description.length, path).toBeGreaterThanOrEqual(70);
      expect(meta.description.length, path).toBeLessThanOrEqual(170);
    }
  });

  it("builds trailing-slash canonical URLs that match the sitemap", () => {
    expect(canonicalUrl("/")).toBe("https://washusigmachi.org/");
    expect(canonicalUrl("/history")).toBe("https://washusigmachi.org/history/");
    expect(canonicalUrl("/history/")).toBe("https://washusigmachi.org/history/");
  });

  it("writes the route's title, description, canonical and social tags", () => {
    render(<Page route="/history" />);
    expect(document.title).toBe("Our History | Sigma Chi at WashU");
    expect(head('meta[name="description"]')).toBe(ROUTE_META["/history"].description);
    expect(head('link[rel="canonical"]', "href")).toBe("https://washusigmachi.org/history/");
    expect(head('meta[property="og:url"]')).toBe("https://washusigmachi.org/history/");
    expect(head('meta[name="twitter:title"]')).toBe("Our History | Sigma Chi at WashU");
    expect(head('meta[name="robots"]')).toMatch(/^index/);
  });

  it("marks the not-found page noindex", () => {
    render(<Page route={NOT_FOUND_META} />);
    expect(document.title).toBe("Page Not Found | Sigma Chi at WashU");
    expect(head('meta[name="robots"]')).toBe("noindex");
  });
});
