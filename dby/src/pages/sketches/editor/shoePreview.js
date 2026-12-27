import * as T from "three";
import {footwearFit,fittedLegs,makeShoes} from "./shoeGeometry.js";
import {watchPreviewContext} from "./previewContext.js";
import {imageFile} from "./imageFabric.js";

function disposeTree(root){
  const geometries=new Set(),materials=new Set();
  root.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.material)materials.add(o.material);});
  geometries.forEach(g=>g.dispose());
  materials.forEach(m=>m.dispose());
  root.removeFromParent();
}

export function shoePreview(canvas,onReady,onError){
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
  const bounds=new T.Box3(),centre=new T.Vector3(),corner=new T.Vector3();
  function render(capture=false){
    if(!pair || paused || closed)return;
    const {yaw,tilt,side,wear}=options;
    const single=side!=="pair",fitted=wear && !capture;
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
    renderer.render(scene,camera);
  }
  function invalidate(){
    if(!frame && !closed)frame=requestAnimationFrame(()=>{frame=0;render();});
  }
  const stop=watchPreviewContext(canvas,invalidate,value=>{
    paused=value;
    onReady(!paused);
    onError(value?"3D preview paused. Waiting for graphics to recover.":"");
  });
  function loadLegs(){
    const {sex,id,side}=options;
    const fit=footwearFit(id,sex);
    if(legs){disposeTree(legs);legs=null;}
    request?.abort();
    if(!options.wear)return;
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
      const changed=previous?.id!==next.id;
      if(changed){
        if(pair)disposeTree(pair.root);
        pair=makeShoes(next.id,footwearFit(next.id,next.sex),next.colour,next.accent);
        scene.add(pair.root);
      }
      if(changed || previous.sex!==next.sex || previous.side!==next.side || previous.wear!==next.wear){
        if(!paused)onError("");
        loadLegs();
      }
      pair.materials[0].color.set(next.colour);
      pair.materials[1].color.set(next.accent);
      invalidate();
    },
    async capture(){
      if(paused || closed || !pair || renderer.getContext().isContextLost())throw Error("3D preview is unavailable.");
      try{
        renderer.setSize(960,960,false);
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
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
