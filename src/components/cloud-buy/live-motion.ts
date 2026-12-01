import { useEffect, useState, type RefObject } from "react";
import { usePrefersReducedMotion } from "@/lib/reduced-motion";

export function useLiveMotion(target: RefObject<HTMLElement | null>): boolean {
  const [inView, setInView] = useState(true);
  useEffect(() => {
    const node = target.current;
    if (!node || typeof IntersectionObserver !== "function") return;
    const watch = new IntersectionObserver(entries => setInView(entries.at(-1)?.isIntersecting ?? true));
    watch.observe(node);
    return () => watch.disconnect();
  }, [target]);
  return !usePrefersReducedMotion() && inView;
}
