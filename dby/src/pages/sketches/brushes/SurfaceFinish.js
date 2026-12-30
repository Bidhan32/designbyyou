export const finishes = {
  plain:"Original", beetle:"Iridescent", holo:"Holographic", chrome:"Chrome",
  pearlglaze:"Pearl", foil:"Brushed metal", spectrum:"Rainbow", glaze:"Reflective overlay",
};

// Work in normalized coordinates. Integer harmonics wrap at tile boundaries.
export function surfaceFinish(ctx,id,amount=70,angle=0) {
  if(!Object.hasOwn(finishes,id) || id==="plain" || amount===0)return;
  const {width:w,height:h}=ctx.canvas;
  const image=ctx.getImageData(0,0,w,h), pixels=image.data;
  const tau=2*Math.PI, a=angle*Math.PI/180, c=Math.cos(a),s=Math.sin(a);
  const mix=Math.max(0,Math.min(1,amount/100));
  for(let y=0;y<h;y++){
    const v=tau*y/h;
    for(let x=0;x<w;x++){
      const k=(y*w+x)*4;
      if(!pixels[k+3])continue;
      const u=tau*x/w;
      const l=(pixels[k]*.25+pixels[k+1]*.6+pixels[k+2]*.15)/255;
      const phase=(u-Math.PI)*c+(v-Math.PI)*s;
      const wave=phase+.48*Math.sin(2*v-u)+l*1.6;
      const shine=(.5+.5*Math.cos(wave))**10;
      const grain=((Math.imul(y+1,48271)^(x*13))&63)/63-.5;
      for(let j=0;j<3;j++){
        const original=pixels[k+j];
        let target;
        if(id==="beetle" || id==="holo" || id==="spectrum"){
          const hue=id==="spectrum"?phase:wave+(id==="holo"?Math.sin(5*u+4*v):0);
          const tint=.5+.5*Math.cos(hue-j*tau/3);
          target=(26+214*tint)*(.42+.95*l)+(id==="holo"?72:id==="beetle"?shine*110:12);
        }else if(id==="chrome"){
          target=25+180*l+75*Math.tanh(5*Math.sin(wave))+shine*105+j*6;
        }else if(id==="foil"){
          target=original*.65+56*l+40*Math.cos(phase)+grain*37+shine*112;
        }else if(id==="pearlglaze"){
          target=112+110*l+22*Math.cos(wave+j*1.5)+shine*35;
        }else target=original*(.7+.3*Math.sin(phase))+shine*167;
        pixels[k+j]=original+(target-original)*mix;
      }
    }
  }
  ctx.putImageData(image,0,0);
}
