// One pool per mounted garment. Only continuous prints have the same UV grid
// across different panels. Regular artwork must be rendered per panel.
export function textureConfig(colour, entry) {
  if (entry?.continuous) return { continuous:true, colour, source:entry.source };
  if (!entry?.source) return { colour };
  return {
    colour, source:entry.source, type:entry.type, fit:entry.fit,
    scale:entry.scale, rotation:entry.rotation, opacity:entry.opacity,
    offsetX:entry.offsetX, offsetY:entry.offsetY,
    spacingX:entry.spacingX, spacingY:entry.spacingY,
    layout:entry.layout, alignment:entry.alignment,
    outline:entry.outline, panelBox:entry.panelBox,
  };
}

export function sameTexture(a,b) {
  return !!a && Object.keys(a).length===Object.keys(b).length &&
    Object.keys(b).every(key=>Object.is(a[key],b[key]));
}

export function createTexturePool(limit=2) {
  const prints = new Map();
  const waiting = [];
  let active=0;
  function pump() {
    while (active<limit && waiting.length) {
      const job=waiting.shift();
      if (!job.users) { job.resolve(null); continue; }
      active++;
      Promise.resolve().then(()=>job.users ? job.build() : null).then(texture=>{
        if (texture && !job.users) texture.dispose();
        else job.texture=texture;
        job.resolve(job.texture);
      },job.reject).finally(()=>{
        job.build=null;
        active--;
        pump();
      });
    }
  }
  function acquire(config,build) {
    const shared=config.continuous;
    let colours=shared && prints.get(config.source);
    if (shared && !colours) {
      colours=new Map();
      prints.set(config.source,colours);
    }
    let job=colours && colours.get(config.colour);
    if (!job) {
      job={users:0,build,texture:null};
      job.ready=new Promise((resolve,reject)=>{job.resolve=resolve;job.reject=reject;});
      if(shared)colours.set(config.colour,job);
      waiting.push(job);
    }
    job.users++;
    pump();
    let released=false;
    return {
      ready:job.ready,
      release(){
        if(released)return;
        released=true;
        if(--job.users)return;
        if(shared){
          colours.delete(config.colour);
          if(!colours.size)prints.delete(config.source);
        }
        job.build=null;
        job.texture?.dispose();
      },
    };
  }
  return {acquire};
}
