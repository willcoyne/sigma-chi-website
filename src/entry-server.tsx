/* eslint-disable react/only-export-components -- build-time Node entry, never hot-reloaded */
// Build-time renderer. `vite build --ssr src/entry-server.tsx` bundles this
// for Node, and scripts/prerender-routes.mjs calls render() once per route to
// fill each route's index.html with real markup and its own <head> tags.
// The browser still mounts with createRoot (src/main.tsx), which replaces this
// markup on load, so it never has to match the client render exactly.
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import { MotionConfig } from "motion/react";
import { SiteLayout } from "./App";

export { ROUTE_META, NOT_FOUND_META, SITE_NAME, SITE_URL, documentTitle, canonicalUrl } from "./data/seo";

export function render(path: string): string {
  return renderToString(
    <MotionConfig reducedMotion="user">
      <StaticRouter location={path}>
        <SiteLayout />
      </StaticRouter>
    </MotionConfig>,
  );
}
