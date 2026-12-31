export const weaves=["Linen","Denim","Rib knit","Herringbone","Basket weave","Satin"];
const limit=(value,fallback,max)=>Number.isFinite(value)?Math.max(0,Math.min(max,value)):fallback;
function random(x,y,seed){
  let hash=Math.imul(x,374761393)^Math.imul(y,668265263)^Math.imul(seed,144269);
  hash=Math.imul(hash^(hash>>>13),1274126177);
  return ((hash^(hash>>>16))>>>0)/4294967296-.5;
}

const tiles=new Map();
export function wovenTile({weave,colour,weaveDepth,seed}){
  if(!weaves.includes(weave))return null;
  const strength=limit(weaveDepth,60,100)/100;
  const key=JSON.stringify([weave,colour,strength,seed]);
  if(tiles.has(key))return tiles.get(key);
  const tile=document.createElement("canvas");
  tile.width=tile.height=256;
  const ctx=tile.getContext("2d");
  ctx.fillStyle=colour;
  ctx.fillRect(0,0,256,256);
  const frame=ctx.getImageData(0,0,256,256),data=frame.data;
  const wave=n=>Math.cos(n*Math.PI/4);
  for(let y=0;y<256;y++)for(let x=0;x<256;x++){
    const across=Math.floor(x/8),down=Math.floor(y/8);
    const warp=wave(x)+random(across,1,seed)*.5;
    const weft=wave(y)+random(2,down,seed)*.5;
    let relief;
    switch(weave){
      case "Linen":relief=((across+down)%2?warp:weft)*.5+(warp+weft)*.2;break;
      case "Denim":relief=wave(x+y)*.65+weft*.25;break;
      case "Rib knit":relief=wave(x/2)*.68+wave(y+Math.abs(x%16-8))*.3;break;
      case "Herringbone":relief=wave(y+Math.abs(x%64-32))*.8+warp*.15;break;
      case "Basket weave":relief=((across>>1)+(down>>1))%2?warp:weft;break;
      case "Satin":relief=wave(x/8+y/16)*.42+wave(x*2)*.12;break;
    }
    const tone=(relief+random(x,y,seed)*.25)*strength;
    const i=(y*256+x)*4;
    for(let ch=i;ch<i+3;ch++)data[ch]+=tone*(tone>0?255-data[ch]:data[ch])*.55;
  }
  ctx.putImageData(frame,0,0);
  if(tiles.size>=6)tiles.delete(tiles.keys().next().value);
  tiles.set(key,tile);
  return tile;
}

// Sample in document-relative coordinates so export retains preview grain size.
export function applyGrain(ctx,{noise,grainSize,seed=1,colourNoise}){
  const amount=limit(noise,0,100)*1.6;
  if(!amount)return;
  const {width:w,height:h}=ctx.canvas;
  const scale=1024/(Math.max(w,h)*Math.max(1,limit(grainSize,2,20)));
  const step=Math.max(1,Math.floor(262144/w));
  for(let row=0;row<h;row+=step){
    const frame=ctx.getImageData(0,row,w,Math.min(step,h-row)),data=frame.data;
    for(let y=0;y<frame.height;y++){
      const gy=Math.floor((row+y+.5)*scale);
      for(let x=0;x<w;x++){
        const i=(y*w+x)*4;
        if(!data[i+3])continue;
        const gx=Math.floor((x+.5)*scale);
        const change=random(gx,gy,seed)*amount;
        data[i]+=change;
        data[i+1]+=colourNoise?random(gx,gy,seed+1)*amount:change;
        data[i+2]+=colourNoise?random(gx,gy,seed+2)*amount:change;
      }
    }
    ctx.putImageData(frame,0,row);
  }
}
