import {poses} from "./croquis.js";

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
export function fitSettings(id,settings={}){
  const range=heelRange[id];
  return {
    lengthPct:bounded(settings.lengthPct,85,115,100),
    widthPct:bounded(settings.widthPct,80,120,100),
    heelMm:range?bounded(settings.heelMm,range[0],range[1],defaultRise[id]):defaultRise[id],
    finish:Object.hasOwn(finishes,settings.finish)?settings.finish:
      (id==="trainer"||id==="high"?"canvas":"leather"),
  };
}

// The built-in illustrations share a 240 x 600 coordinate system.
// Keep the entire pair in one transparent square so it moves as one item.
export function figurePlacement(figure){
  const pose=figure?.metadata?.croquis?.pose;
  if(!poses.includes(pose)||figure.visible===false||figure.rotation||
      (figure.scaleX??1)!==1||(figure.scaleY??1)!==1)return null;
  const edge=figure.height*.26;
  return {pose,x:figure.x+(figure.width-edge)/2,y:figure.y+figure.height-edge,width:edge,height:edge};
}

export function footAnchors(pose){
  const profile=pose==="Profile", walk=pose==="Runway" || pose==="Back runway", back=pose==="Back" || pose==="Back runway";
  return [1,-1].map(sign=>{
    const mirrored=sign===1;
    const shift=profile?(mirrored?-16:-18):walk?(mirrored?52:29):0;
    const y=walk?(mirrored?546:579):569;
    const x=(profile?108:96)+shift*(y-247)/345;
    return {
      side:(mirrored!==back)?"left":"right",
      x:(mirrored?240-x:x)-42,y:y-444-(profile||back?0:4),
      yaw:profile?-90:back?180:0,tilt:profile?6:back?12:26
    };
  });
}
