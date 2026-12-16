import { useEffect, useState } from "react";

const listeners = new Set<() => void>();

export function navigate(href: string) {
  const url = new URL(href, window.location.origin);
  const next = `${url.pathname}${url.search}`;
  if (next !== `${window.location.pathname}${window.location.search}`) {
    window.history.pushState(null, "", next);
  }
  listeners.forEach((listener) => listener());
}

export function usePath() {
  const [path, setPath] = useState(() => `${window.location.pathname}${window.location.search}`);
  useEffect(() => {
    const sync = () => setPath(`${window.location.pathname}${window.location.search}`);
    listeners.add(sync);
    window.addEventListener("popstate", sync);
    document.addEventListener("click", onClick);
    return () => {
      listeners.delete(sync);
      window.removeEventListener("popstate", sync);
      document.removeEventListener("click", onClick);
    };
  }, []);
  return path;
}

function onClick(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const anchor = (event.target as Element | null)?.closest?.("a");
  if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
  const href = anchor.getAttribute("href");
  if (!href || href.startsWith("#") || href.startsWith("mailto:")) return;
  const url = new URL(href, window.location.origin);
  if (url.origin !== window.location.origin || !isStudioPath(url.pathname)) return;
  event.preventDefault();
  navigate(`${url.pathname}${url.search}`);
}

function isStudioPath(pathname: string) {
  return pathname === "/"
    || pathname === "/recherche"
    || pathname === "/abonnements"
    || pathname === "/concerts"
    || pathname === "/compte"
    || pathname === "/listes"
    || pathname.startsWith("/titre/")
    || pathname.startsWith("/listes/");
}
