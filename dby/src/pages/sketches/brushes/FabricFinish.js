// The absence of a finish preserves the original exported repeat byte for byte.
export function normalFinish(value){
  const clamp=(key,max)=>Number.isFinite(value?.[key])?Math.round(Math.max(0,Math.min(max,value[key]))):0;
  const accent=typeof value?.accent==="string"&&/^#[0-9a-f]{6}$/i.test(value.accent)?value.accent:null;
  const shine=clamp("shine",100),density=clamp("density",100),gap=clamp("gap",50);
  return accent||shine||density||gap?{accent,shine,density,gap}:null;
}

export function finishRepeat(ctx,original,color,finish,open){
  const {accent,shine,density,gap}=finish;
  const side=ctx.canvas.width;
  const inset=Math.round(side*gap/200);
  if(inset&&!open){ctx.fillStyle=color;ctx.fillRect(0,0,side,side);}
  ctx.drawImage(original,inset,inset,side-2*inset,side-2*inset);
  if(!accent&&!shine&&!density)return;
  const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  const base=rgb(/^#[a-f0-9]{6}$/i.test(color)?color:"#808080");
  const tint=accent&&rgb(accent);
  const image=ctx.getImageData(0,0,side,side),data=image.data;
  const phase=2*Math.PI/side,threads=4+Math.round(density*.6);
  const yarn=Array.from({length:side},(_,p)=>Math.sin(phase*threads*p));
  const gloss=Array.from({length:side},(_,p)=>Math.pow(.5+.5*Math.cos(phase*p),9)*shine*.008);
  for(let y=0;y<side;y++)for(let x=0;x<side;x++){
    const i=4*(y*side+x);
    if(!data[i+3])continue;
    const difference=Math.abs(data[i]-base[0])+Math.abs(data[i+1]-base[1])+Math.abs(data[i+2]-base[2]);
    const mix=tint?Math.min(.88,difference/220+(open ? .26 : .08)):0;
    const light=gloss[(x*2+y)%side],grain=yarn[x]*yarn[y]*density*.31;
    for(let k=0;k<3;k++){
      const v=data[i+k]+(tint?(tint[k]-data[i+k])*mix:0)+grain;
      data[i+k]=v+(255-v)*light;
    }
  }
  ctx.putImageData(image,0,0);
}
