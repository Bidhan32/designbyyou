import {WorkspaceTip} from "../../components/GuideTip";
import { ArrowLeft, ArrowDown, Search, Shirt, Sun, Snowflake, Umbrella, Plane, Coffee, Music2, GraduationCap, History, Disc3, Minus, Globe2, Flower2, PartyPopper, BriefcaseBusiness, Dumbbell, Building2, Footprints, ShoppingBag, Scissors, Baby, Users, Watch } from "lucide-react";
import "./DesignGallery.css";
import DesignCategories from "./DesignCategories";
import useDesignDiscovery from "./useDesignDiscovery";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import API from "../../api/axios";
import ShowcaseDesignCard from "./ShowcaseDesignCard";
import ShowcaseThumbnail from "./ShowcaseThumbnail";
import { buildBookingUrl, getOwnerAvatar, getOwnerName, getDesignerRating, isDesignerOwned } from "./showcaseDesign";

const positions = new Map();

function CategoryIcon({ item, size = 19 }) {
  const label = `${item.slug || ""} ${item.name || ""}`.toLowerCase();
  const options = [
    [/summer/, Sun], [/winter/, Snowflake], [/beach|resort|swim/, Umbrella],
    [/travel/, Plane], [/cozy|lounge|sleep/, Coffee], [/grunge|rock/, Music2],
    [/preppy|school/, GraduationCap], [/vintage|retro/, History], [/y2k/, Disc3],
    [/minimal/, Minus], [/ethnic|traditional/, Globe2], [/boho/, Flower2],
    [/party|night|wedding/, PartyPopper], [/business|office|formal/, BriefcaseBusiness],
    [/sport|athleisure|active/, Dumbbell], [/street|urban/, Building2],
    [/shoe|footwear/, Footprints], [/accessor|bag/, ShoppingBag], [/watch|jewell?ery/, Watch],
    [/kid|child|baby/, Baby], [/men|women|unisex/, Users], [/custom|tailor/, Scissors],
  ];
  const Icon = options.find(([pattern]) => pattern.test(label))?.[1] || Shirt;
  return <Icon size={size} aria-hidden="true" />;
}

export default function DesignGallery({ audience }) {
  const location = useLocation();
  const discovery = useDesignDiscovery();
  return <Gallery discovery={discovery} key={location.key} audience={audience} location={location} />;
}

function Gallery({ audience, location, discovery }) {
  const navigate = useNavigate();
  const [query, setQuery] = useSearchParams();
  const search = query.get("q") || "";
  const term = query.get("term") || "";
  const restore = useRef(positions.get(location.key) || positions.get(location.state?.restore));
  const [draft, setDraft] = useState(search);
  const terms = discovery.terms || {};
  const [restoredCategory] = useState(restore.current?.category);
  const automatic = !search && !query.has("term") && !query.has("category");
  const category = query.get("category") || (automatic
    ? restoredCategory || terms.categories?.find(c => c.design_count !== 0)?.slug
    : "") || "";
  const selection = category ? "category:" + category : term;
  const [items, setItems] = useState([]);
  const [target, setTarget] = useState(restore.current?.page || 1);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const loaded = useRef(0);
  const path = "/" + audience + "/designs";
  useEffect(() => {
    if (!terms.categories) return;
    const controller = new AbortController();
    async function load() {
      setLoading(true); setError("");
      try {
        while (loaded.current < target) {
          const page = loaded.current + 1;
          const {data} = await API.get("/creator-showcase/pipeline", { signal: controller.signal, params: {page, limit:24, search, term, category} });
          if (controller.signal.aborted) return;
          loaded.current = page;
          setItems(prev => [...new Map([...prev, ...data.data].map(item => [item.slug,item])).values()]);
          setMore(Boolean(data.pagination?.hasMore));
          if (!data.pagination?.hasMore) break;
        }
      } catch { if (!controller.signal.aborted) setError("Could not load designs."); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }
    load(); return () => controller.abort();
  }, [target, term, category, terms.categories, search, retry]);
  useEffect(() => {
    if (loading || error || !restore.current) return;
    const frame = requestAnimationFrame(() => { window.scrollTo(0, restore.current.y); restore.current = null; });
    return () => cancelAnimationFrame(frame);
  }, [loading, error]);
  function filter(q,t) {
    const next = new URLSearchParams();
    if (q.trim()) next.set("q",q.trim());
    if (t.startsWith("category:")) next.set("category",t.slice(9));
    else next.set("term",t);
    setQuery(next);
  }
  function open(slug) {
    if (positions.size >= 40) positions.delete(positions.keys().next().value);
    positions.set(location.key,{page:loaded.current,y:window.scrollY,category});
    navigate("/"+audience+"/showcase/"+encodeURIComponent(slug),{state:{gallery:path,query:location.search,restore:location.key}});
    window.scrollTo(0,0);
  }
  const featuredTerms = (terms.trending?.length ? terms.trending : terms.styles || []).filter(t=>t.slug).slice(0,6);
  return <main className="design-gallery">
    <Link className="gallery-back" to={audience==="creator"?"/creator/showcase":"/designer/explore"}><ArrowLeft size={15}/> Back to {audience==="creator"?"Showcase":"Discover"}</Link>
    <header className="gallery-head">
      <div><h1>Design <em>Gallery</em></h1><p className="gallery-tagline">From vision to wardrobe</p></div>
      <form role="search" className="gallery-tools" onSubmit={e=>{e.preventDefault();filter(draft,automatic && draft.trim() ? "" : selection);}}>
        <label className="gallery-search"><Search size={17} aria-hidden="true"/><input aria-label="Search designs" type="search" value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Title, style or designer"/></label>
        <select aria-label="Filter designs" disabled={!terms.categories} value={selection} onChange={e=>filter(draft,e.target.value)}>
          <option value="">{terms.categories ? "All designs" : "Categories"}</option>
          {!!terms.categories?.length && <optgroup label="Categories">{terms.categories.map(c=><option key={c.slug} value={"category:"+c.slug}>{c.name}</option>)}</optgroup>}
          {["styles","garments","occasions"].map(group=><optgroup key={group} label={group==="styles"?"Outfit types":group}>{terms[group]?.map(t=><option key={t.id} value={t.slug}>{t.name}</option>)}</optgroup>)}
        </select>
        <button className="gallery-submit">Search</button>
      </form>
    </header>
    <DesignCategories discovery={discovery} selection={selection} onSelect={value => filter(draft,value)} />
    {!!featuredTerms.length && <nav className="gallery-filters" aria-label="Popular design filters">
      {featuredTerms.map(t=><button key={t.slug} aria-pressed={term===t.slug} onClick={()=>filter(draft,t.slug)}><CategoryIcon item={t} size={16}/> {t.name}</button>)}
    </nav>}
    {error && <p role="alert">{error} <button className="underline" onClick={()=>setRetry(n=>n+1)}>Retry</button></p>}
    <div className="gallery-grid">{items.map(item=><ShowcaseDesignCard key={item.slug} item={item}
      ownerName={getOwnerName(item)} ownerAvatar={getOwnerAvatar(item)} designerOwned={isDesignerOwned(item)} rating={getDesignerRating(item)}
      canCustomize={audience==="creator" && isDesignerOwned(item) && Boolean(item.design_id)}
      bookingUrl={audience==="creator"?buildBookingUrl(item):null} onOpen={open}><ShowcaseThumbnail item={item}/></ShowcaseDesignCard>)}</div>
    {terms.categories && (loading ? <p role="status" className="gallery-feedback">Loading designs...</p> : !error && (more ? <button className="gallery-more" onClick={()=>setTarget(loaded.current+1)}>Load more designs <ArrowDown size={16}/></button> : !items.length && (
      <div className="gallery-feedback" role="status">
        <p>{search || term ? "No designs match these filters." : category ? "No designs have been published in this category yet." : "No designs have been published yet."}</p>
        {(search || term) && <WorkspaceTip id="designs">Try a broader search or a different category.</WorkspaceTip>}
        {(selection || search) && <button className="underline" onClick={()=>filter("","")}>Browse all designs</button>}
      </div>
    )))}
  </main>;
}
