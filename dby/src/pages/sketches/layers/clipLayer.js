import { SceneCanvas } from "konva/lib/Canvas";

// One reusable pair per destination, shared by every clipped layer. Keep
// scratch surfaces bounded even for high resolution PNGs.
const scratch = new WeakMap();
const links = new WeakMap();
const maxSide = 2048;
function surfaces(canvas) {
  const width=Math.min(canvas.width,maxSide),height=Math.min(canvas.height,maxSide);
  let pair=scratch.get(canvas);
  if (!pair) {
    const create=()=>new SceneCanvas({width,height,pixelRatio:1});
    pair=[create(),create()];
    scratch.set(canvas,pair);
  } else if(pair[0].width!==width || pair[0].height!==height) {
    for(const surface of pair) surface.setSize(width,height);
  }
  return pair;
}

// Render the base alone to obtain its true alpha, including transparent
// pixels in uploaded PNGs. Composite the painted scene against its previous
// contents so blend modes and smudge still see the underlying artwork.
function clippedDraw(group,bases,draw,canvas,top,buffer) {
  const ctx=canvas.getContext()._context;
  if(!ctx.canvas.width || !ctx.canvas.height || !bases.length) return group;
  const [mask,before]=surfaces(ctx.canvas);
  const stencil=mask.getContext()._context, prior=before.getContext()._context;
  const m=ctx.getTransform();
  for(let y=0;y<ctx.canvas.height;y+=maxSide) for(let x=0;x<ctx.canvas.width;x+=maxSide) {
    const w=Math.min(mask.width,ctx.canvas.width-x),h=Math.min(mask.height,ctx.canvas.height-y);
    // Intersect ancestor alpha iteratively. Reuse the previous-scene tile
    // for each additional stencil before saving the underlying artwork.
    for (const {node,scene} of bases) {
      const target = node===bases[0].node ? mask : before;
      const pass = target.getContext()._context;
      pass.clearRect(0,0,mask.width,mask.height);
      pass.save();
      try {
        pass.globalCompositeOperation="source-over";
        pass.setTransform(m.a,m.b,m.c,m.d,m.e-x,m.f-y);
        scene.call(node,target,top);
      } finally { pass.restore(); }
      if(target===before) {
        stencil.globalCompositeOperation="destination-in";
        stencil.drawImage(prior.canvas,0,0);
        stencil.globalCompositeOperation="source-over";
      }
    }
    prior.globalCompositeOperation="copy";
    prior.drawImage(ctx.canvas,x,y,w,h,0,0,w,h);
    prior.globalCompositeOperation="destination-out";
    prior.drawImage(stencil.canvas,0,0);
    ctx.save();
    try {
      ctx.resetTransform();
      ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
      ctx.setTransform(m);
      draw.call(group,canvas,top,buffer,[x,y,w,h]);
      ctx.resetTransform();
      ctx.globalAlpha=1;
      ctx.globalCompositeOperation="destination-in";
      ctx.drawImage(stencil.canvas,x,y);
      ctx.globalCompositeOperation="lighter";
      ctx.drawImage(prior.canvas,x,y);
    } finally { ctx.restore(); }
  }
  return group;
}

// Konva clipFunc accepts only vector paths. Wrap just this group's scene
// and hit passes so drawing, picking and export use the same pixel mask.
export function installLayerClip(group,baseId,objectId) {
  if(!group || !baseId) return;
  const original={drawScene:group.drawScene,drawHit:group.drawHit};
  links.set(group,{baseId,objectId,scene:original.drawScene});
  for(const method of Object.keys(original)) {
    group[method]=function(canvas,top,buffer) {
      const siblings=group.getParent()?.getChildren() || [];
      if(!canvas) return group;
      const bases=[];
      let child=group,link=links.get(group);
      while(link) {
        const layer=siblings.find(node=>node.id()===link.baseId);
        if(!layer || layer.index>=child.index || !layer.isVisible()) return group;
        const node=link.objectId ? layer.findOne(n=>n.id()===link.objectId) : layer;
        if(!node?.isVisible()) return group;
        child=layer;
        link=links.get(layer);
        bases.push({node,scene:node===layer && link ? link.scene : node.drawScene});
      }
      return clippedDraw(group,bases,original[method],canvas,top,buffer);
    };
  }
  group.getLayer()?.batchDraw();
  return ()=>{
    links.delete(group);
    Object.assign(group,original);
    group.getLayer()?.batchDraw();
  };
}
