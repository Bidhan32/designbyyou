import * as T from "three";
import {footwearFit,fittedLegs,makeShoes,shoeGrain,applyShoeFinish} from "./shoeGeometry.js";
import {watchPreviewContext} from "./previewContext.js";
import {imageFile} from "./imageFabric.js";
import {footAnchors} from "./shoeFit.js";

function disposeTree(root){
  const geometries=new Set(),materials=new Set();
  root.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.material)materials.add(o.material);});
  geometries.forEach(g=>g.dispose());
  materials.forEach(m=>m.dispose());
  root.removeFromParent();
}

export function shoePreview(canvas,onReady,onError,outfitCanvas){
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:"low-power"});
  const size=Math.min(768,Math.max(360,Math.ceil(canvas.clientWidth*Math.min(devicePixelRatio||1,2))));
  renderer.setSize(size,size,false);
  const scene=new T.Scene();
  const camera=new T.OrthographicCamera(-1,1,1,-1,1,2500);
  const key=new T.DirectionalLight(0xfff4e5,2.25);
  key.position.set(-4,6,4);
  const rim=new T.DirectionalLight(0xfff4db,1.4);
  rim.position.set(3,3,-4);
  scene.add(key,rim,new T.HemisphereLight(0xfffaff,0xc2b2b0,1.8));
  let pair,legs,frame,paused=false,closed=false,options,request;
  const buffers=new Map();
  const grain=shoeGrain();
  const overlay=document.createElement("canvas");
  overlay.width=overlay.height=size;
  let dirty=true;
  const bounds=new T.Box3(),centre=new T.Vector3(),corner=new T.Vector3();
  function render(capture=false,view=options){
    if(!pair || paused || closed)return;
    const {yaw,tilt,side,wear}=view;
    // Pose anchors only specify a camera and side. Three.js checks for
    // literal false, so undefined would bake fitting legs into an export.
    const single=side!=="pair",fitted=!capture && Boolean(wear);
    bounds.makeEmpty();
    for(const mesh of pair.root.children){
      mesh.visible=!single || mesh.name.toLowerCase()===side;
      if(mesh.visible)bounds.expandByObject(mesh);
    }
    bounds.getCenter(centre);
    if(fitted)centre.y+=35;
    camera.position.setFromSphericalCoords(1100,(90-tilt)*Math.PI/180,yaw*Math.PI/180).add(centre);
    camera.lookAt(centre);
    camera.updateMatrixWorld();
    // Fit the projected corners even when a tall boot is viewed from above.
    let radius=single?191:239;
    for(let i=0;i<8;i++){
      corner.set((i&1?bounds.max:bounds.min).x,(i&2?bounds.max:bounds.min).y,
        (i&4?bounds.max:bounds.min).z).applyMatrix4(camera.matrixWorldInverse);
      radius=Math.max(radius,Math.abs(corner.x)*1.06,Math.abs(corner.y)*1.06);
    }
    camera.left=camera.bottom=-radius;
    camera.right=camera.top=radius;
    camera.updateProjectionMatrix();
    if(legs)legs.visible=fitted;
    if(pair.inset){
      pair.inset.visible=capture && view!==options && Math.abs(yaw)<45;
      if(pair.inset.visible){
        const foot=pair.root.children.find(mesh=>mesh.visible);
        pair.inset.position.copy(foot.position);
        pair.inset.scale.copy(foot.scale);
      }
    }
    renderer.render(scene,camera);
    return radius;
  }
  function drawShoes(ctx,x,y,w,h){
    if(!options.pose){
      render(true);
      ctx.drawImage(canvas,x,y,w,h);
      return;
    }
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(w/156,h/156);
    ctx.beginPath();
    ctx.rect(0,0,156,156);
    ctx.clip();
    for(const anchor of footAnchors(options.pose)){
      if(options.side!=="pair" && options.side!==anchor.side)continue;
      const radius=render(true,anchor);
      // Keep the ankle centred and land the lowest visible point on the
      // plate's floor, even for raised heels and long pointed toes.
      const foot=pair.root.children.find(mesh=>mesh.visible);
      const ankle=corner.set(foot.position.x,0,-49*foot.scale.z).project(camera).x*radius;
      let left=Infinity,right=-Infinity,floor=Infinity;
      const matrix=new T.Matrix4();
      for(const mesh of pair.root.children){
        if(!mesh.visible)continue;
        const {position}=mesh.geometry.attributes;
        matrix.multiplyMatrices(camera.matrixWorldInverse,mesh.matrixWorld);
        for(let i=0;i<position.count;i++){
          corner.fromBufferAttribute(position,i).applyMatrix4(matrix);
          left=Math.min(left,corner.x);
          right=Math.max(right,corner.x);
          floor=Math.min(floor,corner.y);
        }
      }
      const profile=options.pose==="Profile";
      // Both profile shoes must shrink equally when a long toe reaches the edge.
      const spaceLeft=profile?44:anchor.x-1;
      const spaceRight=profile?44:155-anchor.x;
      const scale=Math.min(anchor.scale,spaceLeft/(ankle-left),spaceRight/(right-ankle));
      const edge=radius*2*scale;
      const rear=anchor.yaw>150;
      const baseline=Math.min(155,anchor.y+(rear?footwearFit(options.id,options.sex,options).rise*scale:0));
      ctx.save();
      ctx.translate(anchor.x,anchor.y);
      ctx.transform(1,0,anchor.lean,1,0,0);
      ctx.drawImage(canvas,-(radius+ankle)*scale,baseline-anchor.y-(radius-floor)*scale,edge,edge);
      ctx.restore();
    }
    ctx.restore();
  }
  function refresh(){
    if(paused || closed || !pair)return;
    const {outfit,placement}=options;
    if(!outfit || !placement)return render();
    const ctx=outfitCanvas.getContext("2d");
    ctx.clearRect(0,0,outfitCanvas.width,outfitCanvas.height);
    ctx.drawImage(outfit.image,0,0,outfitCanvas.width,outfitCanvas.height);
    const sx=outfitCanvas.width/outfit.width,sy=outfitCanvas.height/outfit.height;
    // Moving or resizing only composites the cached transparent pair.
    if(dirty){
      const layer=overlay.getContext("2d");
      layer.clearRect(0,0,size,size);
      drawShoes(layer,0,0,size,size);
      dirty=false;
    }
    const transform=outfit.transform || {};
    ctx.save();
    ctx.scale(sx,sy);
    ctx.translate(placement.x,placement.y);
    ctx.rotate((transform.rotation||0)*Math.PI/180);
    ctx.transform(1,transform.skewY||0,transform.skewX||0,1,0,0);
    ctx.scale(transform.scaleX??1,transform.scaleY??1);
    ctx.drawImage(overlay,-(transform.offsetX||0),-(transform.offsetY||0),placement.width,placement.height);
    ctx.restore();
  }
  function invalidate(){
    if(!frame && !closed)frame=requestAnimationFrame(()=>{frame=0;refresh();});
  }
  const stop=watchPreviewContext(canvas,invalidate,value=>{
    paused=value;
    dirty=true;
    onReady(!paused);
    onError(value?"3D preview paused. Waiting for graphics to recover.":"");
  });
  function loadLegs(){
    const {sex,id,side}=options;
    const fit=footwearFit(id,sex,options);
    if(legs){disposeTree(legs);legs=null;}
    request?.abort();
    if(!options.wear || options.outfit)return;
    const controller=request=new AbortController();
    async function load(){
      if(!buffers.has(sex)){
        const response=await fetch("/models/mannequins/"+sex+"-legs.bin",{signal:controller.signal});
        if(!response.ok)throw Error("Fitting unavailable");
        const buffer=await response.arrayBuffer();
        if(controller.signal.aborted)return;
        buffers.set(sex,buffer);
      }
      const geometry=fittedLegs(buffers.get(sex),fit);
      if(side!=="pair"){
        const indices=geometry.index.array;
        const keep=[];
        for(let i=0;i<indices.length;i+=3){
          if((geometry.attributes.position.getX(indices[i])>0)===(side==="left"))
            keep.push(indices[i],indices[i+1],indices[i+2]);
        }
        geometry.setIndex(keep);
      }
      legs=new T.Mesh(geometry,new T.MeshStandardMaterial({color:"#c39d85",roughness:.87}));
      scene.add(legs);
      invalidate();
    }
    load().catch(()=>{if(!controller.signal.aborted)onError("Mannequin unavailable. You can still place the shoes.");});
  }
  return {
    update(next){
      const previous=options;
      options=next;
      if(previous && previous.outfit===next.outfit && next.outfit &&
        ["id","heelMm","widthPct","lengthPct","sex","side","pose","yaw","tilt","colour","accent","finish","wear"]
          .every(key=>previous[key]===next[key])){
        invalidate();
        return;
      }
      dirty=true;
      const changed=previous?.id!==next.id || previous.heelMm!==next.heelMm;
      const fit=footwearFit(next.id,next.sex,next);
      if(changed){
        if(pair){
          disposeTree(pair.root);
          if(pair.inset)disposeTree(pair.inset);
        }
        pair=makeShoes(next.id,fit,next.colour,next.accent);
        if(pair.inset)scene.add(pair.inset);
        scene.add(pair.root);
      }
      if(changed || previous.widthPct!==next.widthPct || previous.lengthPct!==next.lengthPct ||
        previous.sex!==next.sex || previous.side!==next.side || previous.wear!==next.wear ||
        previous.outfit!==next.outfit){
        for(const mesh of pair.root.children)mesh.scale.set(Math.sign(mesh.position.x)*fit.width,1,fit.length);
        if(!paused)onError("");
        loadLegs();
      }
      pair.materials[0].color.set(next.colour);
      applyShoeFinish(pair.materials[0],grain,next.finish);
      pair.materials[1].color.set(next.accent);
      invalidate();
    },
    async capture(){
      if(paused || closed || !pair || renderer.getContext().isContextLost())throw Error("3D preview is unavailable.");
      try{
        renderer.setSize(960,960,false);
        if(options.pose){
          const result=document.createElement("canvas");
          result.width=result.height=960;
          drawShoes(result.getContext("2d"),0,0,960,960);
          return await imageFile(result,"Footwear-"+options.id);
        }
        render(true);
        return await imageFile(canvas,"Footwear-"+options.id);
      }finally{
        if(!closed){renderer.setSize(size,size,false);invalidate();}
      }
    },
    dispose(){
      closed=true;
      request?.abort();
      stop();
      cancelAnimationFrame(frame);
      disposeTree(scene);
      grain.dispose();
      overlay.width=overlay.height=1;
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
