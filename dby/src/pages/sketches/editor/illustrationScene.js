export const scenes = {plain:"Canvas",studio:"Studio",runway:"Runway",gallery:"Gallery"};
export const sceneId = key => Object.hasOwn(scenes,key) ? key : "plain";

// Keep the number of pixels bounded even on unusually large imported documents.
export function illustrationScale(width,height) {
  const limit=Math.min(2,4096/Math.max(width,height),Math.sqrt(12000000/(width*height)));
  return Math.floor(limit*100)/100;
}

export function paintScene(ctx,width,height,scene) {
  if(sceneId(scene)==="plain") return;
  ctx.save();
  ctx.scale(width/1000,height/1000);
  ctx.beginPath();ctx.rect(0,0,1000,1000);ctx.clip();
  const runway=scene==="runway", gallery=scene==="gallery";
  const wash=ctx.createLinearGradient(0,0,0,1000);
  const palette=runway?["#17181e","#44404a","#24232a","#100f14"]:
    gallery?["#c6b8a8","#eee5d8","#d2c6b5","#f7efe6"]:["#c2c8d1","#f5f6f8","#eceff4","#bcc2cb"];
  [0,.69,.74,1].forEach((t,i)=>wash.addColorStop(t,palette[i]));
  ctx.fillStyle=wash;ctx.fillRect(0,0,1000,1000);
  if(runway) {
    const path=ctx.createLinearGradient(0,700,0,1000);
    path.addColorStop(0,"#b4aaa1");path.addColorStop(1,"#ece0ce");
    ctx.fillStyle=path;
    ctx.beginPath();ctx.moveTo(317,700);ctx.lineTo(683,700);
    ctx.lineTo(960,1000);ctx.lineTo(40,1000);ctx.closePath();ctx.fill();
    for(const x of [100,300,700,900]) {
      const glow=ctx.createLinearGradient(x,45,x,820);
      glow.addColorStop(0,"#fff8da50");glow.addColorStop(1,"#fff8da00");
      ctx.fillStyle=glow;ctx.beginPath();ctx.moveTo(x,45);
      ctx.lineTo(x*.6,820);ctx.lineTo(400+x*.6,820);ctx.fill();
      ctx.fillStyle="#fff6d4";ctx.beginPath();ctx.arc(x,45,7,0,Math.PI*2);ctx.fill();
    }
  } else if(gallery) {
    for(const x of [60,500,940]){
      ctx.fillStyle=x===500?"#faf3e9":"#ac998965";
      ctx.beginPath();ctx.arc(x,305,198,Math.PI,2*Math.PI);
      ctx.lineTo(x+198,710);ctx.lineTo(x-198,710);ctx.fill();
    }
  }
  const shadow=ctx.createRadialGradient(0,0,0,0,0,1);
  shadow.addColorStop(0,"#241e2744");shadow.addColorStop(1,"#241e2700");
  ctx.translate(500,940);ctx.scale(244,33);
  ctx.fillStyle=shadow;ctx.fillRect(-1,-1,2,2);
  ctx.restore();
}
