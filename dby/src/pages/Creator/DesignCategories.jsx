import { useId, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, LayoutGrid } from "lucide-react";
import useDesignDiscovery from "./useDesignDiscovery";
import "./DesignCategories.css";

const fallback = "/images/categories/fallback.webp";

export function ShowcaseCategories() {
  const discovery = useDesignDiscovery();
  return <DesignCategories discovery={discovery} gallery="/creator/designs" />;
}

export default function DesignCategories({ discovery, gallery, selection, onSelect, intro }) {
  const { terms, failed, retry } = discovery;
  const categories = terms?.categories;
  const [expanded, setExpanded] = useState(false);
  const [edges, setEdges] = useState({ start: true, end: false });
  const track = useRef(null);
  const id = useId();

  useLayoutEffect(() => {
    const node = track.current;
    if (!node || expanded) return;
    const active = node.querySelector('[aria-pressed="true"]');
    if (active && active.offsetLeft + active.offsetWidth > node.clientWidth) {
      node.scrollLeft = active.offsetLeft - (node.clientWidth - active.offsetWidth) / 2;
    }
    function measure() {
      const start = node.scrollLeft < 2;
      const end = node.scrollLeft + node.clientWidth >= node.scrollWidth - 2;
      setEdges(old => old.start === start && old.end === end ? old : { start, end });
    }
    measure();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    observer?.observe(node);
    node.addEventListener("scroll", measure, { passive: true });
    return () => { observer?.disconnect(); node.removeEventListener("scroll", measure); };
  }, [categories, expanded, selection]);

  function scroll(direction) {
    const node = track.current;
    node.scrollBy({
      left: direction * (node.clientWidth - node.firstElementChild.offsetWidth),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }
  if (failed) return <p role="alert" className="category-notice">Couldn’t load categories. <button type="button" onClick={retry}>Retry</button></p>;
  if (!categories) return <p className="category-notice" role="status">Loading categories…</p>;
  if (!categories.length) return null;

  return <nav className="design-categories" aria-label="Design categories">
    {intro && <p className="rw-brand-line">{intro}</p>}
    <div className="category-heading">
      <h2>Explore by <em>category</em></h2>
      <div className="category-controls">
        {(expanded || !edges.start || !edges.end) && <button type="button" className="category-toggle"
          aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(value => !value)}>
          {expanded ? "Show less" : "View all (" + categories.length + ")"}
        </button>}
        {!expanded && !(edges.start && edges.end) && <>
          <button type="button" className="category-step" aria-label="Previous categories" aria-controls={id}
            disabled={edges.start} onClick={() => scroll(-1)}><ChevronLeft size={18}/></button>
          <button type="button" className="category-step" aria-label="Next categories" aria-controls={id}
            disabled={edges.end} onClick={() => scroll(1)}><ChevronRight size={18}/></button>
        </>}
      </div>
    </div>
    <div ref={track} id={id} className="category-track" data-expanded={expanded}>
      {[{ slug: "", name: "All designs" }, ...categories].map(({ slug, name }) => {
        const value = slug ? "category:" + slug : "";
        const content = <>
          <span className="category-photo">{slug ? <img alt="" loading="lazy" decoding="async" width="200" height="200"
            src={/^[a-z0-9-]+$/.test(slug) ? "/images/categories/" + slug + ".webp" : fallback}
            onError={event => {
              const image = event.currentTarget;
              if (image.getAttribute("src") !== fallback) image.src = fallback;
              else image.hidden = true;
            }} /> : <LayoutGrid aria-hidden="true" strokeWidth={1.4}/>}</span>
          <span>{name}</span>
        </>;
        return gallery
          ? <Link className="category-tile" key={slug} to={gallery + (slug ? "?category=" + encodeURIComponent(slug) : "?term=")}>{content}</Link>
          : <button type="button" className="category-tile" key={slug} aria-pressed={selection === value}
              onClick={() => onSelect(value)}>{content}</button>;
      })}
    </div>
  </nav>;
}
