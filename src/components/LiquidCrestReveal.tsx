import { useEffect, useRef } from "react";
import type { RefObject } from "react";
import { useReducedMotion } from "motion/react";
import { createLiquidReveal } from "../lib/liquidReveal";
import type { RevealLayout } from "../lib/liquidReveal";
import coatOfArms from "../assets/sigma-chi-coat-of-arms.svg";

interface LiquidCrestRevealProps {
  /** The element whose pointer and touch movement drives the liquid. */
  hostRef: RefObject<HTMLElement | null>;
}

/** Intrinsic aspect of the coat-of-arms artwork (viewBox 0 0 153 207). */
const ARMS_ASPECT = 153 / 207;

/**
 * Places the coat of arms where the hero's colony-shield watermark sits, so
 * the liquid seems to wash the colony mark back to the official one. The
 * numbers mirror .hero__shield-wrap / .hero__shield in HeroBanner.css.
 */
function heroCrestLayout(W: number, H: number): RevealLayout {
  if (W <= 700) {
    const h = Math.min(H * 0.42, W * 0.82, 340);
    const w = h * ARMS_ASPECT;
    return { cx: W - w * 0.36, cy: H * 0.42, w, h };
  }
  const shieldW = Math.min(Math.max(W * 0.26, 180), 340);
  const shieldRight = Math.min(Math.max(-W * 0.02, -60), 0);
  const shieldCx = W - shieldRight - shieldW / 2;
  const h = Math.min(Math.max(H * 0.68, 260), 540);
  const w = h * ARMS_ASPECT;
  return { cx: Math.min(shieldCx, W - w / 2 - W * 0.03), cy: H * 0.5, w, h };
}

/**
 * A drop of liquid follows the cursor (or a finger) across the hero and shows
 * the official Sigma Chi coat of arms through it. Decorative only: hidden
 * from assistive tech, never intercepts input, and absent entirely under
 * reduced motion or without WebGL, where the hero is unchanged.
 */
export default function LiquidCrestReveal({ hostRef }: LiquidCrestRevealProps) {
  const slotRef = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    const host = hostRef.current;
    const slot = slotRef.current;
    if (prefersReducedMotion || !host || !slot) return;

    // A fresh canvas per mount: destroy() releases the WebGL context, and a
    // canvas whose context was lost can't hand out a working one again
    // (StrictMode mounts effects twice in development).
    const canvas = document.createElement("canvas");
    canvas.className = "hero__liquid-canvas";
    slot.appendChild(canvas);

    let reveal: ReturnType<typeof createLiquidReveal> = null;
    try {
      reveal = createLiquidReveal({ host, canvas, logoSrc: coatOfArms, layout: heroCrestLayout });
    } catch {
      reveal = null;
    }

    return () => {
      reveal?.destroy();
      canvas.remove();
    };
  }, [hostRef, prefersReducedMotion]);

  if (prefersReducedMotion) return null;
  return <div ref={slotRef} className="hero__liquid" aria-hidden="true" />;
}
