import { createClothingTemplateSvg } from "../templates/ClothingTemplates.js";
import { flatPanels } from "../templates/ModularGarment.js";

// Read only the built-in template geometry. User artwork is not needed for tracing.
export function garmentEdges(template) {
  if (!template) return [];
  const doc=new DOMParser().parseFromString(createClothingTemplateSvg(template),"image/svg+xml");
  const options=[];
  for (const group of doc.querySelectorAll("[data-clothing-view]")) {
    const view=group.getAttribute("data-clothing-view");
    const transform=group.getAttribute("transform")?.match(/^translate\(([\d.]+)[ ,]+([\d.]+)\)\s*scale\(([\d.]+)\)$/);
    if (!transform) continue;
    const [,tx,ty,scale]=transform.map(Number);
    const add=(label,d)=>options.push({label,d,tx,ty,scale});
    if (template.recipe) {
      for (const panel of flatPanels(template.recipe,view)) {
        for(const [name,d] of Object.entries(panel.edges||{}))add(view+" · "+name,d);
      }
    }
    for (const path of group.querySelectorAll("path[data-mask-panel]")) {
      const id=path.getAttribute("data-clothing-region");
      const d=path.getAttribute("d");
      const region=template.colourRegions.find(r=>r.id===id);
      if(!region || !d || /[mM]/.test(d.slice(1)) || path.closest("[transform]")!==group)continue;
      add(region.label+" outline",d);
    }
  }
  return options;
}

export function sampleEdge(image,edge,path) {
  const {width,height}=image;
  const style=image.style||{};
  const fit=image.fit||image.imageFit||image.objectFit||style.fit||style.imageFit||style.objectFit||
    ((image.preserveAspectRatio??style.preserveAspectRatio)===false?"fill":"contain");
  if(image.crop?.width || style.crop?.width || image.skewX || image.skewY || fit==="cover")
    throw Error("Use an uncropped garment with Contain or Fill to follow its edges.");
  const sx=width/840,sy=height/540;
  const dx=fit==="fill"?sx:Math.min(sx,sy),dy=fit==="fill"?sy:Math.min(sx,sy);
  const radians=(image.rotation||0)*Math.PI/180,cos=Math.cos(radians),sin=Math.sin(radians);
  const length=path.getTotalLength();
  if (!(length>0 && dx>0 && dy>0)) throw Error("Select a visible garment panel.");
  const n=Math.max(4,Math.min(1024,Math.ceil(length*edge.scale*Math.max(dx,dy)/2)));
  const points=[];
  for(let i=0;i<=n;i++){
    const p=path.getPointAtLength(i*length/n);
    const x=((width-840*dx)/2+(edge.tx+p.x*edge.scale)*dx-(image.offsetX||0))*(image.scaleX??1);
    const y=((height-540*dy)/2+(edge.ty+p.y*edge.scale)*dy-(image.offsetY||0))*(image.scaleY??1);
    points.push((image.x||0)+cos*x-sin*y,(image.y||0)+sin*x+cos*y);
  }
  if (!points.every(Number.isFinite)) throw Error("Invalid garment dimensions.");
  return points;
}

export function edgeStroke(image,edge,settings) {
  const path=document.createElementNS("http://www.w3.org/2000/svg","path");
  path.setAttribute("d",edge.d);
  const flatPoints=sampleEdge(image,edge,path);
  const {fashion,color,size,opacity}=settings;
  return {
    type:"brush",layerId:image.layerId,name:fashion.name,flatPoints,
    color,strokeWidth:size,strokeOpacity:opacity,size,
    fashion:{...fashion,straight:false},
    style:{stroke:color,color,fill:color,strokeWidth:size,opacity},
  };
}
