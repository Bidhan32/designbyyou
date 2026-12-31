import {poses,legPose} from "./croquis.js";
import {shoeStyles,shoeStyle} from "./shoeStyles.js";

export const finishes={
  leather:{label:"Leather",roughness:.39,metalness:.02},
  patent:{label:"Patent leather",roughness:.13,metalness:.12},
  suede:{label:"Suede",roughness:.96,metalness:0},
  canvas:{label:"Canvas",roughness:.78,metalness:0},
  metallic:{label:"Metallic",roughness:.29,metalness:.62},
};
export const defaultRise={wrap:76,pump:83,flat:3,boot:35,sandal:2,loafer:10,platform:72,high:0,western:41,trainer:0};
export const heelRange={wrap:[30,110],pump:[30,110],boot:[22,75],platform:[40,100],western:[22,65],loafer:[5,20]};
const bounded=(v,min,max,fallback)=>Number.isFinite(v)?Math.min(max,Math.max(min,v)):fallback;
for(const {id,base,profile} of shoeStyles){
  const range=heelRange[base];
  if(range)heelRange[id]=range;
  defaultRise[id]=range && profile!=="classic" ?
    profile==="slim"?range[0]+4:range[1]-6 : defaultRise[base];
}
export function fitSettings(id,settings={}){
  const range=heelRange[id];
  return {
    lengthPct:bounded(settings.lengthPct,85,115,100),
    widthPct:bounded(settings.widthPct,80,120,100),
    heelMm:range?bounded(settings.heelMm,range[0],range[1],defaultRise[id]):defaultRise[id],
    finish:Object.hasOwn(finishes,settings.finish)?settings.finish:
      (["trainer","high"].includes(shoeStyle(id)?.base)?"canvas":"leather"),
  };
}

// The built-in illustrations share a 240 x 600 coordinate system.
// Keep the entire pair in one transparent square so it moves as one item.
export function figurePlacement(figure){
  const pose=figure?.metadata?.croquis?.pose;
  if(!poses.includes(pose)||figure.visible===false||figure.rotation||
      (figure.scaleX??1)!==1||(figure.scaleY??1)!==1)return null;
  if(![figure.x,figure.y,figure.width,figure.height].every(Number.isFinite) ||
    figure.width<=0 || figure.height<=0)return null;
  const edge=figure.height*.26;
  const width=figure.width*156/240;
  return {pose,x:figure.x+(figure.width-width)/2,y:figure.y+figure.height-edge,width,height:edge};
}

export function footAnchors(pose){
  const profile=pose==="Profile", walk=pose==="Runway" || pose==="Back runway", back=pose==="Back" || pose==="Back runway";
  return [1,-1].map(sign=>{
    const mirrored=sign===1;
    const {ankle,transform}=legPose(pose,mirrored);
    const [,,shear,scale,dx,dy]=transform;
    const x=ankle+shear*580+dx-(back?6:profile?4:1);
    const floor=580*scale+dy+4;
    const turn=walk?6:10;
    return {
      side:(mirrored!==back)?"left":"right",
      x:(mirrored?240-x:x)-42,y:floor-444,
      yaw:profile?90:back?180-sign*3:-sign*turn,
      tilt:profile?6:back?5:walk&&mirrored?39:33,
      lean:(mirrored?-1:1)*shear/scale,
      scale:profile?.19:back?.243:.232
    };
  });
}

export function placementLimits(scene,box){
  const max=Math.min(scene.width,scene.height*box.width/box.height);
  return {min:Math.min(max,Math.min(scene.width,scene.height)*.06),max};
}

// A single pointer translates. Two pointers preserve the point under their
// midpoint while zooming. Coordinates are in document units, independent of DPI.
export function moveShoes(scene,box,from,to,zoom=1){
  const {min,max}=placementLimits(scene,box);
  const width=bounded(box.width*zoom,min,max,box.width);
  const scale=width/box.width,height=box.height*scale;
  return {
    x:bounded(to.x+(box.x-from.x)*scale,0,scene.width-width,box.x),
    y:bounded(to.y+(box.y-from.y)*scale,0,scene.height-height,box.y),
    width,height,
  };
}
