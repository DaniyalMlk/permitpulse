import { useEffect, useState } from "react";

/* A handful of pages, so a few lines of history API instead of a routing library */
export const PAGES = ["/", "/check", "/sign-in", "/projects", "/reset-password", "/verify-email"];

export function navigate(to) {
  window.history.pushState({}, "", to);
  window.dispatchEvent(new PopStateEvent("popstate"));
  // A new page starts at the top at once (the page's smooth scrolling is for links within a page)
  if (!to.includes("#")) window.scrollTo({ top: 0, behavior: "instant" });
}

export function usePath() {
  const here = () => window.location.pathname.replace(/(.)\/$/, "$1");
  const [path, setPath] = useState(here);
  useEffect(() => {
    const onChange = () => setPath(here());
    window.addEventListener("popstate", onChange);
    return () => window.removeEventListener("popstate", onChange);
  }, []);
  return PAGES.includes(path) ? path : "/";
}

export function Link({ to, className, children, onClick, ...rest }) {
  function follow(event) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    onClick?.();
    navigate(to);
  }
  return <a href={to} className={className} onClick={follow} {...rest}>{children}</a>;
}
