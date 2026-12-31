export const finishes=["Silk sheen","Velvet","Metallic foil","Iridescent","Glitter"];
export function hasFinish(s){
  return finishes.includes(s.finishEffect) && (s.finishStrength??60)>0;
}

// The light field comes from the original garment. Texture colour and
// mask opacity stay independent of the direction of the highlights.
export function finishFabric(ctx,light,s){
  const {width:w,height:h}=ctx.canvas;
  const strength=Math.min(100,s.finishStrength??60)/100;
  const angle=(s.finishAngle??35)*Math.PI/180;
  const dx=Math.cos(angle),dy=Math.sin(angle),size=Math.max(w,h);
  const step=Math.max(1,Math.floor(262144/w));
  const type=s.finishEffect;
  const seed=s.seed??1;
  const radius=Math.max(1,Math.round(size/360));
  const spectrum=Array.from({length:3},(_,channel)=>Float32Array.from({length:256},
    (_,i)=>128+116*Math.cos(2*Math.PI*(i/256-channel/3))));
  for(let row=0;row<h;row+=step){
    const image=ctx.getImageData(0,row,w,Math.min(step,h-row)),p=image.data;
    for(let j=0;j<image.height;j++)for(let x=0;x<w;x++){
      const y=row+j,i=(j*w+x)*4,n=y*w+x;
      if(!p[i+3]||light[n]===256)continue;
      const left=light[x>=radius?n-radius:n],right=light[x+radius<w?n+radius:n];
      const up=light[y>=radius?n-w*radius:n],down=light[y+radius<h?n+w*radius:n];
      const tilt=((left-right)*dx+(up-down)*dy)/255;
      const luma=light[n]/255;
      const axis=((x+.5-w/2)*dx+(y+.5-h/2)*dy)/size;
      const phase=axis*16+3*tilt+2*luma;
      const wave=.5+.5*Math.cos(phase);
      const peak=wave*wave*wave*wave;
      let gain=1,lift=0;
      switch(type){
        case "Silk sheen":
          lift=peak*(.32+.46*luma);
          gain=1-lift-.12*(1-wave);
          break;
        case "Velvet":
          lift=.28*(1-wave)*(.4+Math.min(1,Math.abs(tilt)));
          gain=.44+.44*wave;
          break;
        case "Metallic foil":
          lift=.8*peak+.16*Math.max(0,Math.cos(phase*3));
          gain=(.25+wave)*(1-lift);
          break;
        case "Iridescent":{
          const hue=Math.floor(phase*25)&255;
          for(let ch=0;ch<3;ch++){
            const tint=spectrum[ch][hue]*(.5+.5*luma);
            p[i+ch]+=(tint-p[i+ch])*strength*.78;
          }
          continue;
        }
        case "Glitter":{
          const u=(x+.5)*420/size,v=(y+.5)*420/size;
          let hash=Math.imul(Math.floor(u),374761393)^Math.imul(Math.floor(v),668265263)^seed;
          hash=Math.imul(hash^(hash>>>13),1274126177);
          const fraction=(hash>>>0)/4294967296;
          const shine=Math.max(0,1-4*((u%1-.5)**2+(v%1-.5)**2));
          lift=fraction<.17?shine*(.52+.48*wave):0;
          gain=(1-lift)*(.81+.22*fraction);
          break;
        }
      }
      for(let ch=i;ch<i+3;ch++)p[ch]+=strength*((gain-1)*p[ch]+255*lift);
    }
    ctx.putImageData(image,0,row);
  }
}
