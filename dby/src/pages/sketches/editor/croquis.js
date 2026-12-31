// Original fashion plates. The same vector paths drive thumbnails and the saved raster.
export const poses = ["Front", "Back", "Profile", "Runway", "Hand on hip", "Power pose", "Back runway", "Right hand on hip"];
export const tones = ["#fee4d0","#efbe99","#d79971","#b67450","#885038","#573225"];
// The leg plate and shoe preview must use exactly the same shear and stride.
export function legPose(pose,mirrored){
  const profile=pose==="Profile",walk=pose==="Runway"||pose==="Back runway";
  const offset=profile?(mirrored?-16:-18):walk?(mirrored?52:29):0;
  const scale=walk?(mirrored?.93:1.03):1;
  const shift=walk?(mirrored?16:-7):0;
  const shear=offset/345;
  return {
    ankle:profile?108:96,
    transform:[1,0,shear*scale,scale,shear*(shift-228),shift],
  };
}
export function drawFigure(canvas, {pose, frame, tone, hair, shoulders=100, waistline=100, hips=100}) {
  const ctx = canvas.getContext("2d");
  ctx.save();
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.scale(canvas.width/240,canvas.height/600);
  ctx.lineJoin = ctx.lineCap = "round";
  const back = pose === "Back" || pose==="Back runway", side = pose === "Profile";
  const broad = frame === "Masculine" || frame==="Athletic", curve = frame === "Curvy" || frame==="Full";
  const skin = tones[tone] || tones[1];
  const ink = "#422e2bdd";
  const strand = "#392826";
  function shape(d, fill=skin, stroke=ink, width=1.15) {
    const path = new Path2D(d);
    if(fill) { ctx.fillStyle=fill; ctx.fill(path); }
    if(stroke) { ctx.lineWidth=width; ctx.strokeStyle=stroke; ctx.stroke(path); }
  }
  const shadow = d => shape(d,"#521e222b",null);
  const line = d => shape(d,null,"#46212977",.95);
  function mirror(flip, fn) {
    ctx.save();
    if(flip) {ctx.translate(240,0);ctx.scale(-1,1);}
    fn();
    ctx.restore();
  }
  const adjust=(base,amount)=>base*Math.max(85,Math.min(115,Number(amount)||100))/100;
  const hip = adjust(side ? (curve?38:30) : frame==="Full"?64:curve?59:broad?39:46,hips);
  const shoulder = side?9:adjust(broad?65:curve?60:49,shoulders);
  const waist = adjust(frame==="Full"?49:frame==="Athletic"?34:broad?41:curve?36:29,waistline);
  const x = 120-hip;
  const s = 120-shoulder;
  const w = 120-waist;
  if(hair==="Waves") shape("M99 36 Q91 75 82 94 Q73 113 85 128 L154 129 Q170 116 157 83 Q142 53 142 32Z",strand);
  if(hair==="Bun") shape("M108 22 C92 -1 147 -4 132 23Z",strand);
  function leg(mirrored) {
    ctx.save();
    const {ankle,transform}=legPose(pose,mirrored);
    ctx.transform(...transform);
    const knee = side ? 109 : 95;
    const inner = side ? 133 : 119;
    const calf = broad ? 23 : 17;
    shape(`M${x} 222 Q${x-2} 266 ${knee-13} 358 C${knee-11} 377 ${knee-calf-3} 395 ${knee-calf} 420 L${ankle-7} 526 Q${ankle-6} 537 ${ankle-10} 543 L${ankle-17} 570 Q${ankle-19} 581 ${ankle-5} 580 Q${ankle+9} 580 ${ankle+7} 562 L${ankle+7} 525 C${ankle+9} 473 ${knee+26} 427 ${knee+14} 384 Q${knee+10} 368 ${knee+14} 350 Q${inner+4} 291 ${inner+1} 254 L120 227Z`,skin);
    shadow(`M${inner} 252 Q${inner+2} 292 ${knee+12} 352 Q${knee+9} 369 ${knee+13} 384 Q${knee+23} 417 ${ankle+6} 514 Q${knee+10} 408 ${knee+3} 386 Q${knee+1} 349 ${inner-14} 260Z`);
    line(`M${knee-6} 365 q6 6 12 0 M${ankle-6} 541 l8 4`);
    ctx.restore();
  }
  mirror(true,()=>leg(true));
  leg(false);
  function arm(bent) {
    if(bent) {
      shape(`M${s+7} 94 Q${s-6} 95 ${s-12} 119 L9 191 Q6 199 17 204 L${x+3} 223 l11 14 6 -1 -7 -17 6 1 -5 -8 -13 -4 L32 191 L${s+19} 132Z`);
      return;
    }
    shape(`M${s+10} 94 Q${s-8} 94 ${s-8} 122 L${s-15} 190 Q${s-23} 222 ${s-17} 269 L${s-19} 287 l6 26 q5 6 7 -1 l-3 -23 7 10 q5 0 1 -10 l-8 -20 Q${s+6} 217 ${s+3} 194 L${s+19} 122Z`);
    shadow(`M${s+10} 127 L${s+2} 194 Q${s+4} 222 ${s-10} 260 L${s-6} 192Z`);
    line(`M${s-14} 289 l4 21 M${s-15} 193 l10 2`);
  }
  if(!side) {
    arm(pose==="Hand on hip" || pose==="Power pose");
    mirror(true,()=>arm(pose==="Right hand on hip" || pose==="Power pose"));
  }
  const edge = `M108 53 Q111 80 101 84 L${s+4} 94 Q${s-5} 99 ${s+7} 119 Q${w+3} 157 ${w} 175 C${w} 191 ${x} 196 ${x} 224`;
  if(side) {
    shape(`M108 55 Q111 81 102 94 C100 106 82 123 93 140 Q102 156 96 185 Q${x-4} 214 ${x+2} 250 L122 260 L${240-x-2} 252 Q${244-x} 214 141 176 C136 140 154 98 134 83 L132 55Z`,skin,null);
    shape(`M108 55 Q111 81 102 94 C100 106 82 123 93 140 Q102 156 96 185 Q${x-4} 214 ${x} 224 M${240-x} 224 Q${244-x} 214 141 176 C136 140 154 98 134 83 L132 55`,null,ink);
  } else for(const flip of [false,true]) mirror(flip,()=>{
    shape(edge + ` Q${x} 240 ${x+2} 253 L120 258 L120 53Z`,skin,null);
    shape(edge,null,ink);
    shadow(`M${s+10} 120 Q${w+11} 163 ${w+5} 183 L${x+3} 223 Q${x} 210 ${w+1} 177 Q${w+4} 155 ${s+10} 120Z`);
  });
  if(!side) {
    line(back?"M120 92 v85 M87 117 q18 11 20 27 M153 117 q-18 11 -20 27 M89 239 q19 12 31 0 q12 12 31 0":"M88 98 l25 6 M152 98 l-25 6 M118 186 q2 4 4 0 M80 222 L120 253 L160 222");
    if(!back) line(broad?"M74 137 Q102 146 117 137 M166 137 Q138 146 123 137":"M87 136 Q90 153 114 141 M153 136 Q150 153 126 141");
  } else arm(false);
  shadow("M108 61 L132 60 L110 83Z");
  shape(side?"M103 23 Q92 30 99 43 L93 51 L99 52 Q100 71 112 68 Q141 61 142 35 Q138 8 103 23Z":"M98 39 Q97 12 120 13 Q144 12 142 39 Q140 61 124 69 Q120 71 116 69 Q100 61 98 39Z");
  if(hair!=="None") {
    shape(back?"M97 40 Q94 11 120 11 Q146 12 143 42 Q140 69 120 70 Q98 68 97 40Z":side?"M97 32 Q98 9 124 12 Q154 19 138 60 L125 65 L117 37 L104 26Z":"M97 45 Q87 12 119 11 Q150 9 142 49 L136 32 Q117 30 111 22 L102 35Z",strand);
    if(hair==="Waves") {
      for(const flip of [false,true]) mirror(flip,()=>{
        shape("M99 27 Q92 42 94 64 C97 84 76 92 92 118 Q90 103 103 92 Q112 78 103 58 Q98 44 104 29",strand);
        shape("M98 39 C95 59 108 75 92 96",null,"#ba8b6f88");
      });
      if(back) shape("M97 40 L143 40 Q151 112 120 124 Q95 109 97 40",strand,null);
    }
  }
  ctx.restore();
}
