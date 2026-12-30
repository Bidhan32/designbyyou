import { artworkBounds, extendedId, extendedPanels, parseExtended } from "./GarmentLibrary.js";
// Versioned recipe IDs are stored in project metadata. Keep v1 option keys stable.
export const components = {
  bodice: { label: "Bodice", choices: { fitted: "Fitted", corset: "Corset", relaxed: "Relaxed" } },
  sleeve: { label: "Sleeves", choices: { short: "Short", long: "Long", balloon: "Balloon", none: "Sleeveless" } },
  neck: { label: "Neckline", choices: { round: "Round", v: "V-neck", square: "Square" } },
  collar: { label: "Collar", choices: { none: "No collar", band: "Band", wide: "Wide band" } },
  skirt: { label: "Skirt", choices: { aline: "A-line", pencil: "Pencil", flare: "Flared", none: "Top only" } },
};
export const firstLook = { bodice:"corset", sleeve:"balloon", neck:"round", collar:"band", skirt:"aline" };
const keys = Object.keys(components);
export const recipeId = parts => parts.cuff !== undefined ? extendedId(parts) : "flat1-" + keys.map(key => parts[key]).join("-");

export function readRecipe(id) {
  if (typeof id==="string" && id.startsWith("flat2-")) return parseExtended(id);
  if (typeof id !== "string" || !id.startsWith("flat1-") || id.length > 64) return null;
  const values = id.slice(6).split("-");
  if (values.length !== keys.length ||
      !keys.every((key,i) => Object.hasOwn(components[key].choices, values[i]))) return null;
  return Object.fromEntries(keys.map((key,i) => [key,values[i]]));
}

// Fixed panel coordinates keep existing prints anchored when the silhouette changes.
const boxes = {
  Body: [120,40,160,180], LeftSleeve:[14,59,125,195], RightSleeve:[261,59,125,195],
  Collar:[145,38,110,106], Skirt:[34,220,332,260],
};
export function modularBox(region, recipe) {
  const key = region.replace(/^(front|back)/,"");
  if (recipe?.cuff!==undefined) return artworkBounds(recipe,key);
  if (!Object.hasOwn(boxes,key)) return null;
  const [x,y,width,height] = boxes[key];
  return {x,y,width,height};
}

function neckline(shape, back, inset) {
  const l = inset ? 236+inset : 164, r = 400-l, y = 42+inset*18/44;
  const start = (inset ? "L" : "M")+l+" "+y;
  const depth = (back ? 56 : shape==="v" ? 112 : 86)+inset;
  if (shape==="v" && !back) return `${start} L200 ${depth} L${r} ${y}`;
  if (shape==="square" && !back) return `${start} V${depth} H${r} V${y}`;
  return `${start} C${l} ${depth+6} ${r} ${depth+6} ${r} ${y}`;
}

export function flatPanels(parts, view) {
  if (parts.cuff!==undefined) return extendedPanels(parts,view);
  const back = view === "back";
  const waist = parts.bodice === "relaxed" ? 72 : parts.bodice === "corset" ? 48 : 56;
  const left = 200-waist, right = 200+waist;
  const panels = [];
  const add = (key,component,label,d,detail="") => panels.push({
    id:view+key, group:component, label:(back?"Back ":"Front ")+label, view, d, detail,
  });

  // Reverse the left seam's control points when travelling back up the bodice.
  function arm(side) {
    const x = n => side ? 400-n : n;
    const shoulder = x(120)+" 60", underarm = x(125)+" 126";
    const a = x(142)+" 79", b = x(142)+" 106";
    const seam = `${shoulder} C${a} ${b} ${underarm}`;
    if (parts.sleeve !== "none") {
      const edge = {
        short:`L${x(101)} 159 L${x(51)} 134 Q${x(81)} 72 ${x(120)} 60`,
        long:`L${x(69)} 245 L${x(29)} 231 Q${x(66)} 78 ${x(120)} 60`,
        balloon:`C${x(103)} 163 ${x(142)} 204 ${x(84)} 233 L${x(81)} 250 L${x(40)} 240 L${x(44)} 223 C${x(1)} 184 ${x(39)} 66 ${x(120)} 60`,
      };
      const detail = parts.sleeve==="balloon"
        ? `M${x(44)} 223 L${x(84)} 233 M${x(54)} 225 q${side?8:-8} -14 0 -36 M${x(71)} 229 L${x(82)} 206`
        : "";
      add(side?"RightSleeve":"LeftSleeve","sleeve",side?"right sleeve":"left sleeve",
        "M"+seam+" "+edge[parts.sleeve]+" Z",detail);
    }
    return side ? "L"+seam : `${underarm} C${b} ${a} ${shoulder}`;
  }
  const neck = neckline(parts.neck,back,0);
  const sideL=arm(false), sideR=arm(true);
  const seams = parts.bodice==="corset"
    ? `M144 52 Q180 120 173 220 M256 52 Q220 120 227 220 M200 ${back?57:parts.neck==="v"?112:parts.neck==="square"?86:80} V220`
    : parts.bodice==="fitted" ? "M168 220 L162 150 L178 220 M232 220 L238 150 L222 220" : "";
  add("Body","bodice","bodice",
    `${neck} ${sideR} Q${right} 181 ${right} 220 H${left} Q${left} 181 ${sideL} Z`,seams);
  if (parts.collar!=="none") {
    const w = parts.collar==="wide" ? 18 : 9;
    // Outer endpoints lie on the shoulder line, inner edge follows the neckline.
    const outer = neckline(parts.neck,back,w);
    add("Collar","collar","collar",`${neck} ${outer} Z`);
  }
  if (parts.skirt!=="none") {
    const hem = {aline:106,pencil:60,flare:162}[parts.skirt];
    const h = parts.skirt==="pencil" ? 412 : 460;
    const flare = parts.skirt==="flare";
    add("Skirt","skirt","skirt",
      `M${left} 220 H${right} Q286 276 ${200+hem} ${h} Q200 ${h+32} ${200-hem} ${h} Q114 276 ${left} 220 Z`,
      flare?"M171 220 Q156 325 110 470 M229 220 Q244 325 290 470 M200 220 V476":
      back && parts.skirt==="pencil"?"M200 220 V428":"");
  }
  return panels;
}
