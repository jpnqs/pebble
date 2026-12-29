"use client";

import { useEffect } from "react";

/**
 * While `on`, the element (styled `fixed inset-0`) stands in for the page: the page behind doesn't
 * scroll and everything around it is inert, so Tab stays inside. The element isn't moved in the DOM,
 * so scroll position, selection and open editors survive. Dialogs and popovers live outside the page
 * content and keep working on top.
 */
export function useFullWindow(ref: React.RefObject<HTMLElement | null>, on: boolean) {
  useEffect(() => {
    const el = ref.current;
    if (!on || !el) return;
    const root = el.closest("main")?.parentElement?.parentElement ?? null;
    const silenced: Element[] = [];
    const silence = (node: Element) => {
      if (node.hasAttribute("inert")) return;
      node.setAttribute("inert", "");
      silenced.push(node);
    };
    for (let node: Element | null = el; node && node !== root && node.parentElement; node = node.parentElement) {
      for (const sibling of node.parentElement.children) if (sibling !== node) silence(sibling);
      if (!root) break;
    }
    document.querySelectorAll("[data-tab-bar]").forEach(silence);
    const html = document.documentElement;
    const overflow = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      silenced.forEach((node) => node.removeAttribute("inert"));
      html.style.overflow = overflow;
    };
  }, [ref, on]);
}
