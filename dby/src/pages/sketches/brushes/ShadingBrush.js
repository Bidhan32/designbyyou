export const blendModes = {
  "source-over":"Normal", multiply:"Multiply", screen:"Screen",
  "soft-light":"Soft light", overlay:"Overlay"
};
export const samplesArtwork = id => id==="smudge" || id==="blur";
export const shapedShade = id => ["gloss","ridge","pleat","tension","cascade","silklight","pile"].includes(id);
export const needsBackdrop = style => samplesArtwork(style?.id) ||
  (style?.blendMode && style.blendMode!=="source-over");

const clamp = (n,lo,hi) => Math.max(lo,Math.min(hi,n));

// Resample in document units. Dense stylus events and long straight segments
// produce the same profile. Limit both the number of dabs and scratch size.
function sample(points,step,limit) {
  const path=[];
  let length=0;
  for(let i=0;i+1<points.length;i+=2) {
    const x=points[i],y=points[i+1],prev=path.at(-1);
    if(!Number.isFinite(x)||!Number.isFinite(y)) continue;
    const d=prev ? Math.hypot(x-prev.x,y-prev.y) : 0;
    if(prev && d<.001) continue;
    length+=d;
    path.push({x,y,length});
  }
  if(path.length<2) return path;
  const count=clamp(Math.ceil(length/step),2,limit);
  let next=1;
  return Array.from({length:count+1},(_,i)=>{
    const at=length*i/count;
    while(next<path.length-1 && path[next].length<at) next++;
    const a=path[next-1],b=path[next],f=(at-a.length)/(b.length-a.length);
    return {x:a.x+f*(b.x-a.x),y:a.y+f*(b.y-a.y),length:at};
  });
}

// Retain only geometry, never sampled artwork. The renderer supplies an
// immutable point array for each stroke, released when the stroke unmounts.
const profiles=new WeakMap();
function profile(points,width,flip,taper) {
  const previous=profiles.get(points);
  if(previous && previous.width===width && previous.flip===flip && previous.taper===taper) return previous.nodes;
  const nodes=sample(points,Math.max(1.5,width*.09),600);
  if(!nodes.length) return nodes;
  const length=nodes.at(-1).length;
  const reach=Math.max(1,Math.round(width*.12*(nodes.length-1)/(length||1)));
  for(let i=0;i<nodes.length;i++) {
    const p=nodes[i],a=nodes[Math.max(0,i-reach)],b=nodes[Math.min(nodes.length-1,i+reach)];
    const scale=(flip?-1:1)*width/(Math.hypot(b.x-a.x,b.y-a.y)||1);
    const t=length ? p.length/length : .5;
    const fade=1-taper+taper*Math.sin(Math.PI*t)**.6;
    p.nx=(a.y-b.y)*scale*fade;
    p.ny=(b.x-a.x)*scale*fade;
  }
  profiles.set(points,{width,flip,taper,nodes});
  return nodes;
}

// Build tapered ribbons around local normals so light follows a curved seam.
export function paintDrape(ctx,points,style,width,softness) {
  const alpha=ctx.globalAlpha;
  const {id,color,light=id==="gloss"?"#ffffff":"#fff4dc",flip=false}=style;
  const taper=clamp(Number(style.taper ?? .55),0,1);
  const position=clamp(Number(style.lightPosition ?? 1),0,1.5);
  const nodes=profile(points,width,flip,taper);
  if(!nodes.length) return;
  const length=nodes.at(-1).length;
  function band(ink,offset,radius,intensity) {
    ctx.fillStyle=ink;
    const start=nodes[0],end=nodes.at(-1);
    const span=Math.hypot(end.x-start.x,end.y-start.y);
    if (span>width*.5 && span>length*.6 && /^#[0-9a-f]{6}$/i.test(ink)) {
      const fade=Math.min(.4,width*.72/span);
      const gradient=ctx.createLinearGradient(start.x,start.y,end.x,end.y);
      gradient.addColorStop(0,ink+"00");
      gradient.addColorStop(fade,ink);
      gradient.addColorStop(1-fade,ink);
      gradient.addColorStop(1,ink+"00");
      ctx.fillStyle=gradient;
    }
    const steps=id==="pleat" ? 7 : 10;
    for(let j=steps;j>=1;j--) {
      const t=j/steps;
      const r=radius*(.06+.94*t**(.95/softness));
      ctx.globalAlpha=1-Math.exp(-alpha*intensity*(1.5-t)/steps);
      ctx.beginPath();
      if(length<width*.05) {
        ctx.arc(nodes[0].x,nodes[0].y,width*r,0,2*Math.PI);
      } else {
        for(const p of nodes) ctx.lineTo(p.x+p.nx*(offset+r),p.y+p.ny*(offset+r));
        for(let i=nodes.length-1;i>=0;i--) {
          const p=nodes[i];
          ctx.lineTo(p.x+p.nx*(offset-r),p.y+p.ny*(offset-r));
        }
      }
      ctx.closePath();
      ctx.fill();
    }
  }
  if(id==="tension") {
    band(color,0,.07,1.65);band(light,-.055*position,.046,1.1);
    band(color,.17,.054,.65);band(color,-.23,.038,.42);
  } else if(id==="cascade") {
    for(const x of [-.28,.13]){
      band(color,x+.07,.16,1.6);band(light,x-.074*position,.12,1.1);
      band(light,x-.095*position,.026,.58);
    }
  } else if(id==="silklight") {
    band(color,.11,.34,1.15);band(light,-.06*position,.28,.98);
    band(light,-.084*position,.045,1.9);band(light,-.21*position,.026,.81);
  } else if(id==="pile") {
    band(color,.02,.48,2.1);band(color,.09,.21,1.1);
    band(light,-.21*position,.14,.46);
  } else if(id==="gloss") {
    band(color,0,.48,.65);band(color,-.035*position,.14,1.1);band(light,-.055*position,.038,1.6);
  } else if(id==="ridge") {
    band(color,.13,.36,1.35);band(color,.06,.145,1.2);
    band(light,-.16*position,.26,1.15);band(light,-.12*position,.075,.8);
  } else {
    for(const x of [-.3,0,.3]){
      band(color,x+.055,.125,1.5);band(color,x+.03,.035,1.4);
      band(light,x-.065*position,.09,1.25);
    }
  }
}

const buffers = new WeakMap();
function scratch(canvas) {
  if(!buffers.has(canvas)) {
    const create=()=>{
      const el=typeof document==="undefined" ? new canvas.constructor(1,1) : document.createElement("canvas");
      return el.getContext("2d");
    };
    buffers.set(canvas,[create(),create()]);
  }
  return buffers.get(canvas);
}

// Sample the rendered artwork up to this stroke. Never read or mutate the
// original image asset. Work in backing pixels to respect zoom and retina DPR.
export function paintMixer(ctx,points,id,width,softness,strength) {
  const m=ctx.getTransform();
  const diameter=width*Math.sqrt(Math.abs(m.a*m.d-m.b*m.c));
  if(!Number.isFinite(diameter)||diameter<.2) return;
  const blur=id==="blur";
  const nodes=sample(points,Math.max(.8,width*(blur ? .16 : .085)),220);
  if(!nodes.length || (!blur && nodes.length<2)) return;
  const [stamp,small]=scratch(ctx.canvas);
  const side=clamp(Math.ceil(diameter),12,160);
  // Older strokes coupled blur radius to edge softness.
  const power=strength==null ? null : clamp(Number(strength),0,1);
  if(power===0) return;
  const radius=power===null ? softness : power*2;
  const low=blur ? clamp(Math.round(side/(1+radius*side*.055)),3,side) : side;
  for(const [c,n] of [[stamp,side],[small,low]]) {
    if(c.canvas.width!==n || c.canvas.height!==n) c.canvas.width=c.canvas.height=n;
  }
  const r=side/2;
  const mask=stamp.createRadialGradient(r,r,0,r,r,r);
  mask.addColorStop(0,"black");
  mask.addColorStop(clamp(.58/softness,.12,.87),"#000b");
  mask.addColorStop(1,"transparent");
  const projected=p=>({x:m.a*p.x+m.c*p.y+m.e-diameter/2,y:m.b*p.x+m.d*p.y+m.f-diameter/2});
  ctx.setTransform(1,0,0,1,0,0);
  ctx.globalCompositeOperation="source-atop";
  ctx.globalAlpha*=blur ? .72 : .52;
  small.clearRect(0,0,low,low);
  let previous=projected(nodes[0]);
  for(let i=blur?0:1;i<nodes.length;i++){
    const dest=projected(nodes[i]);
    const pull=power===null ? 1 : power*2;
    const src=blur?dest:{
      x:dest.x+(previous.x-dest.x)*pull,
      y:dest.y+(previous.y-dest.y)*pull
    };
    previous=dest;
    if(dest.x+diameter<=0 || dest.y+diameter<=0 || dest.x>=ctx.canvas.width || dest.y>=ctx.canvas.height) {
      small.clearRect(0,0,low,low);
      continue;
    }
    stamp.globalCompositeOperation="source-over";
    stamp.clearRect(0,0,side,side);
    if(blur) small.clearRect(0,0,low,low);
    // Retain a little pigment between dabs instead of copying a hard edge.
    small.globalAlpha=blur || i===1 ? 1 : .26**pull;
    small.drawImage(ctx.canvas,src.x,src.y,diameter,diameter,0,0,low,low);
    stamp.drawImage(small.canvas,0,0,side,side);
    stamp.globalCompositeOperation="destination-in";
    stamp.fillStyle=mask;
    stamp.fillRect(0,0,side,side);
    ctx.drawImage(stamp.canvas,dest.x,dest.y,diameter,diameter);
  }
}
