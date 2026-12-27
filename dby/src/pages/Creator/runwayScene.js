import * as T from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";

// The projected centre of the platform stays at the photograph's baseline.
export function frameCamera(camera,width,height,base,angle){
  camera.position.set(4.6*Math.sin(angle),1.06,4.6*Math.cos(angle));
  camera.lookAt(0,0,0);
  camera.setViewOffset(width,height,0,base-height/2,width,height);
  camera.updateMatrixWorld();
}

export function buildStudio(studio,reflect){
  const scene=new T.Scene();
  const night=studio==="Paris Fashion Week", minimal=studio==="Minimal Studio";
  const warm=!night && !minimal;
  const wall=night?0x151827:minimal?0xe9e8e5:0xc4a483;
  const accent=night?0xe1e6ff:0xffdf9e;
  scene.background=new T.Color(wall);
  scene.add(new T.HemisphereLight(night?0xc6cdfa:0xfff7ec,night?0x353652:0xe0d3c6,night ? 0.85:1.6));
  const matte=color=>new T.MeshStandardMaterial({color,roughness:.78});
  const glow=color=>new T.MeshBasicMaterial({color});
  function mesh(geometry,material,x,y,z){
    const object=new T.Mesh(geometry,material);
    object.position.set(x,y,z);
    scene.add(object);
    return object;
  }
  function box(w,h,d,material,x,y,z){
    return mesh(new T.BoxGeometry(w,h,d),material,x,y,z);
  }
  const lightStrip=glow(accent);
  const ground=matte(night?0x10111a:minimal?0xffffff:0xc6b19c);
  box(22,.1,16,ground,0,-.19,0);
  if(minimal){
    // A continuous curved wall and floor for the white photographic cyclorama.
    const curve=new T.Shape();
    curve.moveTo(-6,-.14);curve.lineTo(1.3,-.14);
    curve.quadraticCurveTo(2.5,-.14,2.5,1.1);
    curve.lineTo(2.5,7);curve.lineTo(3,7);curve.lineTo(3,-.24);curve.lineTo(-6,-.24);
    mesh(new T.ExtrudeGeometry(curve,{depth:20,bevelEnabled:false}),matte(0xf3f3f3),-10,0,0).rotation.y=Math.PI/2;
  }else{
    box(22,8,.2,matte(wall),0,3,-3.1);
  }
  if(warm){
    const velvet=matte(0xbb9573);
    velvet.side=T.DoubleSide;
    for(const side of [-1,1]){
      const folds=new T.PlaneGeometry(5,6,320,8);
      const pos=folds.attributes.position;
      for(let i=0;i<pos.count;i++){
        const x=pos.getX(i), y=pos.getY(i);
        pos.setZ(i,.084*Math.sin(x*22+y*.2)+.018*Math.sin(x*44));
        pos.setX(i,x+side*.09*Math.cos(y*1.5));
      }
      folds.computeVertexNormals();
      mesh(folds,velvet,side*3.58,2.83,-2.15);
    }
    const arch=new T.Shape();
    arch.moveTo(-1.16,-.15);arch.lineTo(-1.16,1.83);
    arch.absarc(0,1.83,1.16,Math.PI,0,true);arch.lineTo(1.16,-.15);
    mesh(new T.ShapeGeometry(arch,48),matte(0xf1dfc8),0,0,-2.65);
    const edge=new T.CatmullRomCurve3(arch.getPoints(64).map(p=>new T.Vector3(p.x,p.y,0)),false,"centripetal");
    mesh(new T.TubeGeometry(edge,200,.018,8),lightStrip,0,0,-2.62);
  }
  if(night){
    for(const side of [-1,1]){
      for(let i=0;i<7;i++){
        const z=-2.8+i*.68;
        box(.024,4,.024,lightStrip,side*1.56,1.85,z);
        box(.12,.06,.32,matte(0x454862),side*1.6,2.6,z);
      }
      box(.016,.025,7,lightStrip,side*.87,-.015,.6);
      box(.012,3.5,.02,lightStrip,side*.85,1.64,-2.92);
    }
  }
  const plinth=matte(night?0x232334:minimal?0xffffff:0xe7d5bb);
  if(night) box(1.76,.12,7,plinth,0,-.065,.6);
  else {
    mesh(new T.CylinderGeometry(1,1,.12,96),plinth,0,-.065,0);
    if(warm){
      mesh(new T.CylinderGeometry(1.004,1.004,.013,96),glow(0xc19b5b),0,-.037,0);
      mesh(new T.CylinderGeometry(.975,.975,.014,96),lightStrip,0,-.123,0);
    }
  }
  const top=night?new T.PlaneGeometry(1.74,7):new T.CircleGeometry(1,96);
  if(!minimal && reflect){
    const mirror=new Reflector(top,{textureWidth:512,textureHeight:512,multisample:0,
      color:night?0x777786:0xb8ac9f,clipBias:.001});
    mirror.rotation.x=-Math.PI/2;
    mirror.position.z=night ? 0.6:0;
    // Reuse the polished floor between updates. The camera and lights drift slowly.
    const reflectFrame=mirror.onBeforeRender;
    let lastReflection=-Infinity;
    mirror.onBeforeRender=function(...args){
      const now=performance.now();
      if(now-lastReflection < (this.userData.interval ?? 1000/30)-.75)return;
      lastReflection=now;
      reflectFrame.apply(this,args);
    };
    scene.add(mirror);
  }else mesh(top,plinth,0,0,night ? 0.6:0).rotation.x=-Math.PI/2;
  if(warm){
    // A translucent stone layer lets the polished top catch the reflected arch.
    const stone=matte(0xf6eadd);
    stone.transparent=true;stone.opacity=.77;
    mesh(new T.CircleGeometry(1,96),stone,0,.002,0).rotation.x=-Math.PI/2;
    for(let i=0;i<10;i++){
      const x=(i-4.5)*.19, span=Math.sqrt(1-x*x)*.94;
      const points=Array.from({length:55},(_,j)=>{
        const z=(j/27-1)*span;
        return new T.Vector3(x+.04*Math.sin(9*z+i)+.009*Math.sin(z*61+i),.003,z);
      });
      const vein=new T.Line(new T.BufferGeometry().setFromPoints(points),
        new T.LineBasicMaterial({color:0x795e4c,opacity:.17,transparent:true}));
      scene.add(vein);
    }
  }
  const lamps=[];
  for(const side of [-1,1]){
    const light=new T.SpotLight(night?0xc6d4ff:minimal?0xffffff:0xffe7c7,
      night?39:23,10,.65,.86,1.5);
    light.position.set(side*1.65,3.35,.7);
    light.target.position.set(side*.48,.94,-2.35);
    scene.add(light,light.target);
    lamps.push(light);
  }
  const key=new T.DirectionalLight(0xfff9f2,night ? 0.4:1.2);
  key.position.set(-3,5,3);
  scene.add(key);
  return {scene,lamps,mirror:scene.children.find(item=>item.isReflector)};
}

function dispose(scene){
  scene.traverse(object=>{
    object.geometry?.dispose();
    if(object.isReflector)object.dispose();
    else object.material?.dispose();
  });
}

// Respond to sustained frame pressure, ignoring a single slow shader compilation.
export function renderBudget(compact){
  let samples=0, elapsed=0, level=compact?1:0, fast=false, nextFrame=null;
  return {
    get scale(){return [1,.8,.62][level];},
    get interval(){return level===2 || (compact && !fast) ? 1000/30 : 1000/60;},
    reset(){nextFrame=null;samples=elapsed=0;},
    due(now){
      if(nextFrame!==null && now+.75<nextFrame)return false;
      // Preserve fractional refresh periods (90/144 Hz), but never catch up after a stall.
      const interval=this.interval;
      nextFrame=(nextFrame===null || now-nextFrame>=interval ? now : nextFrame)+interval;
      return true;
    },
    sample(ms){
      if(ms<=0 || ms>150)return false;
      samples++;elapsed+=ms;
      if(elapsed<1600)return false;
      const average=elapsed/samples, before=level;
      if(compact)fast=average<18 || (fast && average<=21);
      if(average>23 && level<2)level++;
      else if(average<18 && level>(compact?1:0))level--;
      samples=elapsed=0;
      return before!==level;
    }
  };
}

export function mountStudio(canvas,onReady){
  const compact=navigator.connection?.saveData || navigator.deviceMemory<=4 || navigator.hardwareConcurrency<=4;
  const budget=renderBudget(compact);
  const renderer=new T.WebGLRenderer({canvas,antialias:!compact,powerPreference:"low-power"});
  const camera=new T.PerspectiveCamera(31,1,.05,40);
  const motion=window.matchMedia("(prefers-reduced-motion: reduce)");
  const reflect=!compact && renderer.extensions.has("EXT_color_buffer_float");
  let stage;
  // Only the three built-in environments can enter this per-canvas cache.
  const rooms=new Map();
  let frame,last,previous,visible=true,stopped=false,time=0,ready=false;
  let width,height,base,studio,comparing;
  function stop(){
    cancelAnimationFrame(frame);
    frame=last=previous=undefined;
    budget.reset();
  }
  function lost(){
    stopped=true;
    stop();
    onReady(false);
  }
  function resolution(){
    const ratio=Math.min(window.devicePixelRatio || 1,1.5,1440/Math.max(width,height))*budget.scale;
    if(canvas.width!==Math.floor(width*ratio) || canvas.height!==Math.floor(height*ratio)){
      renderer.setDrawingBufferSize(width,height,ratio);
    }
  }
  function draw(now){
    frame=undefined;
    if(stopped || !visible || document.hidden || stage.dataset.paused==="true" || studio==="Photo only")return;
    if(!motion.matches)frame=requestAnimationFrame(draw);
    if(previous!==undefined && budget.sample(now-previous))resolution();
    previous=now;
    if(!budget.due(now))return;
    if(last!==undefined)time+=Math.min(now-last,100)/1000;
    last=now;
    const t=motion.matches?0:time;
    try{
      if(!rooms.has(studio))rooms.set(studio,buildStudio(studio,reflect));
      const {scene,lamps,mirror}=rooms.get(studio);
      if(mirror)mirror.userData.interval=budget.interval>20?1000/15:1000/30;
      frameCamera(camera,width,height,base,.07*Math.sin(t*.38));
      lamps.forEach((lamp,i)=>{lamp.target.position.x=(i?1:-1)*(.48+.36*Math.sin(t*.66));});
      renderer.render(scene,camera);
      if(!ready){ready=true;onReady(true);}
    }catch{lost();}
  }
  function resize(){
    stop();
    if(!stage)return;
    studio=stage.dataset.studio;
    if(stopped || !visible || document.hidden || stage.dataset.paused==="true" || studio==="Photo only")return;
    width=canvas.clientWidth;height=canvas.clientHeight;
    if(!width || !height)return;
    comparing=!!stage.querySelector(".rw-options label");
    base=parseFloat(getComputedStyle(stage).getPropertyValue("--base")) || 76;
    resolution();
    frame=requestAnimationFrame(draw);
  }
  const size=new ResizeObserver(resize);
  const changes=new MutationObserver(records=>{
    // Switching slides or updating progress text doesn't change the camera baseline.
    if(records.some(r=>r.type==="attributes") ||
      !!stage.querySelector(".rw-options label")!==comparing)resize();
  });
  const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;resize();});
  function attach(host){
    stop();
    size.disconnect();changes.disconnect();observer.disconnect();
    stage=host.closest(".rw-stage");
    host.appendChild(canvas);
    visible=true;
    changes.observe(stage,{childList:true,subtree:true,attributes:true,attributeFilter:["data-paused","data-studio"]});
    size.observe(canvas);
    observer.observe(canvas);
    resize();
  }
  canvas.addEventListener("webglcontextlost",lost);
  document.addEventListener("visibilitychange",resize);
  motion.addEventListener("change",resize);
  function destroy(){
    stopped=true;stop();size.disconnect();observer.disconnect();changes.disconnect();
    canvas.removeEventListener("webglcontextlost",lost);
    document.removeEventListener("visibilitychange",resize);
    motion.removeEventListener("change",resize);
    for(const {scene} of rooms.values())dispose(scene);
    renderer.dispose();canvas.remove();
  }
  return {attach,destroy};
}
