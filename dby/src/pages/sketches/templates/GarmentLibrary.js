// Flat 2 IDs use explicit option names. Changing a display label does not change saved projects.
export const library = {
  bodice: {label:"Bodice", choices:{fitted:"Fitted", corset:"Corset", relaxed:"Relaxed", wrap:"Wrap", princess:"Princess"}},
  sleeve: {label:"Sleeves", choices:{short:"Short",long:"Long",balloon:"Balloon",bell:"Bell",puff:"Puff",none:"Sleeveless"}},
  neck: {label:"Neckline", choices:{round:"Round",v:"V-neck",square:"Square",sweet:"Sweetheart",boat:"Boat"}},
  collar: {label:"Collar", choices:{none:"No collar",band:"Band",wide:"Wide band",point:"Pointed",petal:"Petal"}},
  cuff: {label:"Cuffs", choices:{none:"No cuffs",band:"Band",button:"Buttoned",flounce:"Flounce"}},
  skirt: {label:"Bottoms", choices:{aline:"A-line",pencil:"Pencil",flare:"Flared",mermaid:"Mermaid",pleat:"Pleated",straight:"Trousers",palazzo:"Palazzo",shorts:"Shorts",none:"Top only"}},
  pocket: {label:"Pockets", choices:{none:"No pockets",patch:"Patch",flap:"Flap",welt:"Welt"}},
  hem: {label:"Hemline", choices:{curve:"Curved",straight:"Straight",angle:"Asymmetric"}},
};
export const controls = {
  sleeveLength:["Sleeve length",75,120], sleeveWidth:["Sleeve width",75,125],
  depth:["Neckline depth",65,130], waist:["Waistline height",85,115], length:["Garment length",60,110],
};
const fields = Object.keys(library);
const sizes = Object.keys(controls);
export const defaults = {
  bodice:"corset",sleeve:"balloon",neck:"round",collar:"band",cuff:"band",skirt:"aline",pocket:"none",hem:"curve",
  sleeveLength:100,sleeveWidth:100,depth:100,waist:100,length:100,
};
export const looks = {
  evening:{label:"Evening gown",parts:{...defaults,skirt:"mermaid",neck:"sweet",collar:"none",sleeve:"none",cuff:"none"}},
  gala:{label:"Ball gown",parts:{...defaults,skirt:"flare",sleeve:"puff",neck:"square",bodice:"princess",length:108}},
  classic:{label:"Shirt dress",parts:{...defaults,bodice:"relaxed",collar:"point",neck:"v",cuff:"button",sleeve:"long",pocket:"flap",length:78}},
  suit:{label:"Jumpsuit",parts:{...defaults,bodice:"wrap",skirt:"palazzo",sleeve:"short",neck:"v",collar:"none",hem:"straight"}},
};

export function choose(parts, key, value) {
  const next = {...defaults,...parts,[key]:value};
  if (next.sleeve==="none") next.cuff="none";
  return next;
}
export function extendedId(parts) {
  return ["flat2",...fields.map(k=>parts[k]),...sizes.map(k=>parts[k])].join("-");
}
export function parseExtended(id) {
  if (id.length>112) return null;
  const values=id.split("-").slice(1);
  if (values.length!==fields.length+sizes.length) return null;
  const p={};
  for (const key of fields) {
    const value=values.shift();
    if (!Object.hasOwn(library[key].choices,value)) return null;
    p[key]=value;
  }
  for (const key of sizes) {
    const [,min,max]=controls[key], value=Number(values.shift());
    if (!Number.isInteger(value) || value<min || value>max) return null;
    p[key]=value;
  }
  return extendedId(p)===id && !(p.sleeve==="none" && p.cuff!=="none") ? p : null;
}

const isTrouser = p => ["straight","palazzo","shorts"].includes(p.skirt);

function sleeveSize(p) {
  const short=["short","puff"].includes(p.sleeve);
  const y=126+Math.round((short?38:112)*p.sleeveLength/100);
  const mid=short?80:56;
  const width=Math.round((p.sleeve==="bell"?36:short?24:20)*p.sleeveWidth/100);
  return {short,y,mid,a:mid-width,b:mid+width,spread:p.cuff==="flounce"?9:0};
}

function verticalSize(p) {
  const waist=p.skirt==="none" ? 132+Math.round(108*p.length/100) : 320-p.waist;
  const length=Math.round(({pencil:176,shorts:114}[p.skirt]||230)*p.length/100);
  return {waist,length};
}

// Position new artwork at the actual panel, including small details that move with a slider.
export function artworkBounds(p,key) {
  const {waist,length}=verticalSize(p);
  const {a,b,y,spread}=sleeveSize(p);
  const box=(x,top,width,height)=>({x,y:top,width,height});
  switch(key) {
    case "Body": return box(120,34,160,waist-34+(p.skirt==="none"?10:0));
    case "Collar": return box(130,34,140,118);
    case "LeftSleeve": case "RightSleeve":
      return box(key==="LeftSleeve"?4:262,46,134,y-46);
    case "LeftCuff": case "RightCuff":
      return box((key==="LeftCuff"?a:400-b)-spread,y,b-a+2*spread,spread?27:13);
    case "LeftPocket": case "RightPocket":
      return box(key==="LeftPocket"?151:223,135,26,p.pocket==="welt"?6:26);
    case "Skirt": case "Trousers": {
      const half=({aline:106,flare:162,mermaid:142,pleat:112,palazzo:107})[p.skirt]||86;
      return box(200-half,waist,half*2,length+(p.hem==="curve"?10:0));
    }
    default: return null;
  }
}

export function extendedPanels(p,view) {
  const back=view==="back", panels=[];
  const add=(key,group,label,d,detail="")=>panels.push({
    id:view+key,group,view,label:(back?"Back ":"Front ")+label,d,detail,
  });
  const half={corset:48,fitted:56,princess:53,wrap:60,relaxed:72}[p.bodice];
  const left=200-half,right=200+half;
  const topOnly=p.skirt==="none";
  const {waist,length}=verticalSize(p);
  const shoulderY=x=>42+(164-x)*18/44;
  const halfNeck=p.neck==="boat"?50:36;
  const high=shoulderY(200-halfNeck);
  const drop=back?14:Math.round(({v:64,boat:18,sweet:43,round:40,square:44}[p.neck])*p.depth/100);
  const centre=high+drop;
  function neck(w=0) {
    const a=w?200+halfNeck+w:200-halfNeck, b=400-a;
    const y=shoulderY(200-halfNeck-w), end=centre+w;
    const start=(w?"L":"M")+a+" "+y;
    if (!back && p.neck==="v") return `${start} L200 ${end} L${b} ${y}`;
    if (!back && p.neck==="square") return `${start} V${end} H${b} V${y}`;
    if (!back && p.neck==="sweet") return `${start} Q${a} ${end-22} 200 ${end} Q${b} ${end-22} ${b} ${y}`;
    return `${start} Q200 ${2*end-y} ${b} ${y}`;
  }

  function sleeve(mirror) {
    const x=n=>mirror?400-n:n;
    const name=mirror?"Right":"Left";
    const seam=`${x(120)} 60 C${x(142)} 79 ${x(142)} 106 ${x(125)} 126`;
    if (p.sleeve!=="none") {
      const {short,y,mid,a,b,spread}=sleeveSize(p);
      const puff=["balloon","puff"].includes(p.sleeve);
      const edge=puff
        ? `Q${x(short?130:115)} ${y-10} ${x(b)} ${y} L${x(a)} ${y} C${x(Math.max(5,a-36))} ${y-22} ${x(35)} 46 ${x(120)} 60`
        : `L${x(b)} ${y} L${x(a)} ${y} Q${x(72)} 73 ${x(120)} 60`;
      add(name+"Sleeve","sleeve",name+" sleeve","M"+seam+" "+edge+" Z",
        puff?`M${x(a+6)} ${y} l0 -12 M${x(b-6)} ${y} l0 -10`:"");
      if (p.cuff!=="none") {
        const bottom=y+(spread?22:13);
        add(name+"Cuff","cuff",name+" cuff",
          `M${x(a)} ${y} H${x(b)} L${x(b+spread)} ${bottom} Q${x(mid)} ${bottom+spread} ${x(a-spread)} ${bottom} Z`,
          p.cuff==="button"?`M${x(a+8)} ${y+4} a2.5 2.5 0 1 1 0 5 a2.5 2.5 0 1 1 0 -5`:"");
      }
    }
    return mirror?"L"+seam:"125 126 C142 106 142 79 120 60";
  }

  const l=sleeve(false),r=sleeve(true);
  function hem(a,b,y) {
    if (p.hem==="straight") return `L${a} ${y}`;
    if (p.hem==="angle") return `L${a} ${y-19}`;
    return `Q${(a+b)/2} ${y+20} ${a} ${y}`;
  }
  const end=x=>waist-(topOnly && p.hem==="angle"?19*(right-x)/(right-left):0);
  const detail={
    corset:`M144 51 Q180 120 173 ${end(173)} M256 51 Q220 120 227 ${end(227)} M200 ${centre} V${end(200)}`,
    princess:`M137 96 Q180 124 163 ${end(163)} M263 96 Q220 124 237 ${end(237)}`,
    wrap:back?"":`M200 ${centre} L${left} ${end(left)} M216 ${centre} L${left+15} ${end(left+15)}`,
    fitted:`M168 ${end(168)} L162 150 L178 ${end(178)} M232 ${end(232)} L238 150 L222 ${end(222)}`,
  };
  add("Body","bodice","bodice",
    `${neck()} ${r} Q${right} 156 ${right} ${waist} ${topOnly?hem(left,right,waist):"H"+left} Q${left} 156 ${l} Z`,detail[p.bodice]);
  panels.at(-1).edges = {
    Neckline:neck(),
    ...(topOnly ? {Hem:`M${right} ${waist} ${hem(left,right,waist)}`} : {Waist:`M${left} ${waist} H${right}`}),
  };
  if (p.collar!=="none") {
    const outer=!back && ["point","petal"].includes(p.collar)
      ? `L256 ${shoulderY(144)} ${p.collar==="point"
        ? "L239 "+(centre+21)+" L200 "+(centre+4)+" L161 "+(centre+21)
        : "Q256 "+(centre+40)+" 200 "+(centre+4)+" Q144 "+(centre+40)+" 144 "+shoulderY(144)} L144 ${shoulderY(144)}`
      : neck(p.collar==="wide"?18:9);
    add("Collar","collar","collar",neck()+" "+outer+" Z");
  }
  if (p.pocket!=="none" && !back) {
    for (const x of [151,223]) {
      const h=p.pocket==="welt"?6:26;
      add(x<200?"LeftPocket":"RightPocket","pocket",x<200?"left pocket":"right pocket",
        `M${x} 135 h26 v${h} h-26 Z`,p.pocket==="flap"?`M${x} 142 l13 5 13 -5`:"");
    }
  }
  if (topOnly) return panels;
  const y=waist+length;
  if (isTrouser(p)) {
    const width=p.skirt==="palazzo"?107:80;
    const rise=waist+Math.min(68,length-32);
    add("Trousers","skirt","bottoms",
      `M${left} ${waist} H${right} Q286 ${waist+36} ${200+width} ${y} ${hem(210,200+width,y)} L200 ${rise} L190 ${y} ${hem(200-width,190,y)} Q114 ${waist+36} ${left} ${waist} Z`,
      `M200 ${waist} V${rise}`);
    panels.at(-1).edges={
      "Left hem":`M190 ${y} ${hem(200-width,190,y)}`,
      "Right hem":`M${200+width} ${y} ${hem(210,200+width,y)}`,
    };
  } else {
    const w={aline:106,pencil:60,flare:162,mermaid:142,pleat:112}[p.skirt];
    const mermaid=p.skirt==="mermaid", knee=waist+Math.round(length*.68);
    const rightEdge=mermaid?`Q290 ${waist+48} 252 ${knee} Q267 ${y-19} 342 ${y}`:`Q286 ${waist+52} ${200+w} ${y}`;
    const leftEdge=mermaid?`Q133 ${y-19} 148 ${knee} Q110 ${waist+48} ${left} ${waist}`:`Q114 ${waist+52} ${left} ${waist}`;
    const folds=p.skirt==="pleat"?[-4,-3,-2,-1,0,1,2,3,4]:p.skirt==="flare"?[-3,0,3]:[];
    add("Skirt","skirt","skirt",`M${left} ${waist} H${right} ${rightEdge} ${hem(200-w,200+w,y)} ${leftEdge} Z`,
      folds.map(i=>`M${200+i*10} ${waist} L${200+i*22} ${y-(p.hem==="angle"?19:0)}`).join(" "));
    panels.at(-1).edges={Hem:`M${200+w} ${y} ${hem(200-w,200+w,y)}`};
  }
  return panels;
}
