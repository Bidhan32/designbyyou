import { useEffect, useId, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

function metrics(rail) {
  const card = rail.querySelector("button");
  if (!card || !rail.clientWidth) return null;
  const gap = parseFloat(window.getComputedStyle(rail).columnGap);
  const step = card.getBoundingClientRect().width + gap;
  const visible = Math.max(1, Math.round(rail.clientWidth / step));
  return { step, visible, first: Math.max(0, Math.round(rail.scrollLeft / step)) };
}

export default function WardrobeRail({ filter, selected, count, children }) {
  const id = useId();
  const ref = useRef(null);
  const [range, setRange] = useState({ first: 0, visible: 0 });
  useEffect(() => {
    const rail = ref.current;
    const desktop = window.matchMedia?.("(min-width: 761px)");
    if (!desktop || !count) return;
    let frame,geometry;
    function updateRange(){
      frame=undefined;
      if(!geometry)return;
      const {step,visible}=geometry;
      const first=Math.max(0,Math.round(rail.scrollLeft/step));
      setRange(old => old.first === first && old.visible === visible ? old : { first, visible });
    }
    function scroll(){
      if(geometry && frame===undefined)frame=window.requestAnimationFrame(updateRange);
    }
    function reveal() {
      if (!desktop.matches){geometry=null;return;}
      const active = rail.querySelector('button[aria-pressed="true"]');
      const size = metrics(rail);
      if (active && size) {
        const position = active.getBoundingClientRect().left - rail.getBoundingClientRect().left;
        if (position < 0 || position + active.offsetWidth > rail.clientWidth) {
          rail.scrollBy({ left: position - (rail.clientWidth - active.offsetWidth) / 2 });
        }
      }
      if(frame!==undefined)window.cancelAnimationFrame(frame);
      geometry=size;
      updateRange();
    }
    const observer = window.ResizeObserver && new window.ResizeObserver(reveal);
    if (observer) observer.observe(rail);
    else window.addEventListener("resize", reveal);
    rail.addEventListener("scroll", scroll, { passive: true });
    desktop.addEventListener("change", reveal);
    reveal();
    return () => {
      if (observer) observer.disconnect();
      else window.removeEventListener("resize", reveal);
      rail.removeEventListener("scroll", scroll);
      if(frame!==undefined)window.cancelAnimationFrame(frame);
      desktop.removeEventListener("change", reveal);
    };
  }, [count, selected, filter]);

  function move(direction) {
    const rail = ref.current;
    const size = metrics(rail);
    if (size) rail.scrollTo({ left: (size.first + direction * size.visible) * size.step });
  }

  const { first, visible } = range;
  const end = Math.min(count, first + visible);
  return <div className="rw-wardrobe">
    <div key={filter} ref={ref} id={id} className="garment-rail" aria-label="Garments" role="group">
      {children}
    </div>
    {visible > 0 && count > visible && <div className="rw-rail-nav">
      <button type="button" aria-label="Previous garments" aria-controls={id} disabled={!first} onClick={()=>move(-1)}><ChevronLeft size={18}/></button>
      <div className="rw-rail-track" aria-hidden="true">
        <i style={{ width: (visible / count * 100)+"%", left: (first / count * 100)+"%" }}/>
      </div>
      <small aria-live="polite">{first+1}–{end} of {count}</small>
      <button type="button" aria-label="Next garments" aria-controls={id} disabled={end >= count} onClick={()=>move(1)}><ChevronRight size={18}/></button>
    </div>}
  </div>;
}
