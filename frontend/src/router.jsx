import { useEffect, useState } from "react";

/* Four pages, so a few lines of history API instead of a routing library */
export const PAGES = ["/", "/check", "/sign-in", "/projects"];

export function navigate(to) {
  window.history.pushState({}, "", to);
  window.dispatchEvent(new PopStateEvent("popstate"));
  if (!to.includes("#")) window.scrollTo(0, 0);
}

export function usePath() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const onChange = () => setPath(window.location.pathname);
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
