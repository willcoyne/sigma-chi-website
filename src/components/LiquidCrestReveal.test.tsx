import { describe, expect, it, vi } from "vitest";
import { useRef } from "react";
import { render } from "@testing-library/react";
import LiquidCrestReveal from "./LiquidCrestReveal";

const reducedMotion = vi.hoisted(() => ({ value: false }));
vi.mock("motion/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("motion/react")>()),
  useReducedMotion: () => reducedMotion.value,
}));

function Hero() {
  const ref = useRef<HTMLElement>(null);
  return (
    <section ref={ref} data-testid="hero">
      <LiquidCrestReveal hostRef={ref} />
      <h1>Headline</h1>
    </section>
  );
}

describe("LiquidCrestReveal", () => {
  it("adds a decorative canvas layer and leaves the hero intact without WebGL", () => {
    reducedMotion.value = false;
    const { container, getByRole } = render(<Hero />);
    const layer = container.querySelector(".hero__liquid");
    expect(layer).toHaveAttribute("aria-hidden", "true");
    expect(layer?.querySelector("canvas")).not.toBeNull();
    expect(getByRole("heading", { name: "Headline" })).toBeInTheDocument();
  });

  it("removes its canvas on unmount", () => {
    reducedMotion.value = false;
    const { container, unmount } = render(<Hero />);
    const canvas = container.querySelector("canvas");
    unmount();
    expect(canvas?.isConnected).toBe(false);
  });

  it("renders nothing under reduced motion", () => {
    reducedMotion.value = true;
    const { container } = render(<Hero />);
    expect(container.querySelector(".hero__liquid")).toBeNull();
    expect(container.querySelector("canvas")).toBeNull();
  });
});
