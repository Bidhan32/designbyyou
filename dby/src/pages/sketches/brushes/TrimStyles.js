import { coutureFamily } from "./CoutureTrims.js";
// All sizes below are relative to a single brush width. IDs are saved in projects.
export const extraTrims = [
  ["zip-metal", "Metal zipper", 30, .26, "#343940"],
  ["zip-plastic", "Moulded plastic", 34, .35, "#31557a"],
  ["zip-hidden", "Invisible zipper", 24, .2, "#cfadb1"],
  ["zip-coil", "Coil zipper", 30, .19, "#545968"],
  ["zip-two", "Two-way zipper", 32, .26, "#4a4d42"],
  ["zip-sealed", "Waterproof zipper", 32, .32, "#242832"],
  ["zip-jewel", "Jewelled zipper", 32, .43, "#4c273b"],
  ["zip-half", "Half-open zipper", 32, .26, "#785844"],
  ["seam-back", "Backstitch", 13, .95, "#874932"],
  ["seam-triple", "Triple stitch", 18, .82, "#bd843e"],
  ["seam-chain", "Chain stitch", 16, .77, "#ad6b32"],
  ["seam-blanket", "Blanket stitch", 18, .6, "#763e56"],
  ["seam-satin", "Satin stitch", 18, .14, "#b65268"],
  ["seam-blind", "Blind hem", 16, 1.55, "#877d74"],
  ["seam-flower", "Daisy embroidery", 25, 1.18, "#9f3657"],
  ["seam-flat", "Flatlock", 18, .6, "#263d58"],
  ["seam-cover", "Coverstitch", 18, .7, "#7e5046"],
  ["seam-contrast", "Contrast topstitch", 16, 1.08, "#e5ac4b"],
  ["btn-two", "Two-hole button", 32, 2, "#6a7880"],
  ["btn-denim", "Denim rivet", 32, 2, "#b77952"],
  ["btn-gold", "Gold button", 34, 2, "#c89944"],
  ["btn-silver", "Silver button", 34, 2, "#acb7c4"],
  ["btn-pearl", "Pearl button", 30, 2, "#eee2d9"],
  ["btn-wood", "Wood button", 34, 2, "#bc834e"],
  ["btn-cloth", "Fabric covered", 34, 2, "#833e51"],
  ["btn-shank", "Domed shank", 32, 2, "#374d55"],
  ["btn-toggle", "Toggle", 46, 1.6, "#995c37"],
  ["btn-square", "Square button", 32, 2, "#39475b"],
  ["btn-oval", "Oval button", 32, 2, "#997683"],
  ["btn-heart", "Heart button", 32, 2, "#be4056"],
  ["btn-flower", "Flower button", 36, 2, "#bd638b"],
];

export function trimFamily(id) {
  if(id.startsWith("ruffle-"))return "Ruffles";
  if(id.startsWith("cord-"))return "Lacing";
  if(id.startsWith("stud-"))return "Studs";
  if (id.startsWith("zip") || ["open","pull","stop"].includes(id)) return "Zippers";
  if (id.startsWith("btn-") || ["button","snap"].includes(id)) return "Buttons";
  if (id.startsWith("seam-") || ["single","double","cross","zigzag","overlock"].includes(id)) return "Stitches";
  return coutureFamily(id) || "Details";
}

const shadow = "#17141b99", shine = "#ffffff99";
function finish(c, colour) {
  const g = c.createLinearGradient(-.35,-.35,.35,.35);
  for (const [offset,tint] of [[0,colour],[.26,"#fff9e9"],[.43,colour],[.74,"#473c39"],[1,colour]]) g.addColorStop(offset,tint);
  return g;
}

export function buttonStamp(c,id,colour,line,oval,detail) {
  const metal = detail?.metal===false?detail.rim:finish(c,detail?.rim||colour);
  const border=detail?metal:shadow;
  const bead = ["btn-shank","btn-pearl","btn-cloth"].includes(id);
  const rim = ["btn-denim","btn-gold","btn-silver"].includes(id);
  const ry = id==="btn-toggle" ? .17 : id==="btn-oval" ? .32 : .46;
  if (id==="btn-square" || id==="btn-heart") {
    c.beginPath();
    if (id==="btn-square") {
      c.roundRect(-.42,-.42,.84,.84,.1);
    } else {
      c.moveTo(0,.44);
      c.bezierCurveTo(-.86,-.14,-.33,-.63,0,-.25);
      c.bezierCurveTo(.33,-.63,.86,-.14,0,.44);
    }
    c.fillStyle=colour;c.fill();c.strokeStyle=border;c.lineWidth=.04;c.stroke();
  } else if (id==="btn-flower") {
    for (let i=0;i<6;i++) {
      c.rotate(Math.PI/3);
      oval(.27,0,.21,.155,colour,border,.025);
      oval(.32,-.05,.08,.03,shine);
    }
    oval(0,0,.2,.2,metal,shadow,.02);
  } else if (bead) {
    const g=c.createRadialGradient(-.15,-.18,.01,0,0,.49);
    g.addColorStop(0,id==="btn-cloth"?colour:"#fff");
    g.addColorStop(.5,colour);
    g.addColorStop(1,id==="btn-pearl"?"#887c89":"#19151c");
    oval(0,0,.47,.47,g,shadow,.025);
    if (id==="btn-cloth") {
      for(let i=-6;i<=6;i++) {
        const t=i*.064, r=Math.sqrt(.19-t*t);
        line(-r,t,r,t,"#ffffff40",.015);
        line(t,-r,t,r,"#00000045",.014);
      }
    } else oval(-.16,-.18,.095,.05,shine);
    if (id==="btn-shank") oval(0,0,.41,.41,null,metal,.05);
    return;
  } else {
    oval(0,.015,.46,ry,rim?metal:colour,border,.045);
    oval(0,0,.39,ry*.85,null,shine,.023);
    if (rim) {
      oval(0,0,.32,.32,null,shadow,.04);
      oval(0,0,id==="btn-denim" ? .17 : .255,id==="btn-denim" ? .17 : .255,detail?colour:metal,shine,.02);
      if (id==="btn-denim") for(let i=0;i<12;i++) {
        c.rotate(Math.PI/6); oval(.385,0,.023,.023,shadow);
      }
      return;
    }
    if (id==="btn-wood") for(let i=-3;i<=3;i++) {
      const y=i*.104,r=Math.sqrt(.15-y*y);
      c.beginPath();c.moveTo(-r,y);c.bezierCurveTo(-r*.2,y+.12,r*.4,y-.12,r,y);
      c.strokeStyle="#62351588";c.lineWidth=.025;c.stroke();
    }
  }
  for(const x of [-.105,.105]) {
    oval(x,0,.057,.057,"#18141b",shine,.018);
  }
  if(detail||id==="btn-toggle") line(-.105,0,.105,0,detail?.thread||"#efe1c5",.046);
}

export function stitchStamp(c,id,col,span,index,weight,line,oval) {
  const half=span/2, w=.105*weight;
  function thread(x,y,u,v,ink=col) {
    line(x,y,u,v,ink,w);
    line(x,y-w*.24,u,v-w*.24,"#ffffff55",w*.23);
  }
  switch(id) {
    case "seam-back":
      thread(-half,0,half,0);oval(-half,0,.07,.075,shadow);break;
    case "seam-triple":
      for(const y of [-.33,0,.33]) thread(-half*.7,y,half*.7,y);
      break;
    case "seam-chain":
      oval(0,0,half*1.16,.21,null,col,w);
      oval(0,-.015,half*1.16,.21,null,"#ffffff44",w*.3);break;
    case "seam-blanket":
      thread(-half,.36,half,.36);thread(0,.36,0,-.37);break;
    case "seam-satin":
      thread(-.1,.35,.1,-.35);break;
    case "seam-blind":
      thread(-half,0,0,-.35);thread(0,-.35,half*.27,0);
      thread(half*.27,0,half,0);break;
    case "seam-flower":
      for(let i=0;i<5;i++) {
        c.rotate(Math.PI*.4);
        oval(.26,0,.18,.093,null,col,w*.65);
      }
      oval(0,0,.09,.09,"#dfab50");break;
    case "seam-flat":
      thread(-half,-.34,half,.34);thread(-half,.34,half,-.34);
      for(const y of [-.35,.35]) thread(-half,y,half,y);
      break;
    case "seam-cover": {
      const y=index%2 ? .32 : -.32;
      thread(-half,y,half,-y);
      for(const row of [-.33,.33]) thread(-half*.72,row,half*.72,row);
      break;
    }
    case "seam-contrast":
      line(-half,0,half,0,"#211a18",.25*weight);
      thread(-half*.68,0,half*.68,0);break;
  }
}

// Draw tape first, then the interlocking teeth and finally the sliders.
export function zipperStroke(c,points,settings,width,pitch,repeatAlong) {
  const {id,color,hardware="#c1c5cc",slider=.5}=settings;
  const hidden=id==="zip-hidden", sealed=id==="zip-sealed", split=id==="zip-half";
  const samples=[];
  repeatAlong(points,pitch,(x,y,a,i,step)=>samples.push({x,y,a,step}));
  if(!samples.length)return;
  const last=samples.length-1;
  const join=Math.round(last*Math.min(1,Math.max(0,Number(slider)||0)));
  function gap(i) {
    return split && i<join ? .26*(1-i/join) : 0;
  }
  function ribbon(offset,thickness,ink,sign=1) {
    c.beginPath();
    samples.forEach(({x,y,a},i)=>{
      const d=width*(offset+gap(i)*sign);
      c.lineTo(x-Math.sin(a)*d,y+Math.cos(a)*d);
    });
    c.lineWidth=width*thickness;c.strokeStyle=ink;c.stroke();
  }
  const sides=[-1,1];
  if (split) {
    for (const side of sides) ribbon(side*.12,.22,color,side);
  } else ribbon(0,hidden ? .38 : 1,color);
  if(!split) ribbon(0,hidden ? .038 : sealed ? .09 : .37,shadow);
  for(const side of sides) ribbon(side*(split ? .18 : hidden ? .125 : .39),.022,"#ffffff6b",side);
  function at(index,draw) {
    const {x,y,a}=samples[index];
    c.save();c.translate(x,y);c.rotate(a);c.scale(width,width);draw();c.restore();
  }
  if(!hidden && !sealed) samples.forEach(({step},i)=>at(i,()=>{
    const span=Math.min(.55,step/width);
    for(const side of sides) {
      const x=side*span*.21,y=side*gap(i);
      c.fillStyle=hardware;
      if(id==="zip-coil") {
        c.beginPath();c.ellipse(x,side*.1,span*.5,.17,0,0,Math.PI*2);
        c.strokeStyle=hardware;c.lineWidth=.065;c.stroke();
      } else if(id==="zip-plastic") {
        c.fillRect(x-span*.32,side*.16-.09,span*.64,.18);
        c.beginPath();c.arc(x,side*.05,span*.23,0,Math.PI*2);c.fill();
      } else {
        const h=split ? .145 : .27;
        c.fillRect(x-span*.31,y+(side===1?0:-h),span*.62,h);
        c.fillStyle=shine;c.fillRect(x-span*.27,y+(side===1?0:-h),span*.15,h);
        if(id==="zip-jewel") {
          c.beginPath();c.arc(0,side*.34,.1,0,Math.PI*2);
          c.fillStyle="#fff2cc";c.fill();c.strokeStyle=hardware;c.lineWidth=.03;c.stroke();
        }
      }
    }
  }));
  function pull(i,reverse) {
    at(i,()=>{
      if(reverse)c.rotate(Math.PI);
      if(hidden || split)c.scale(.65,.65);
      c.fillStyle=finish(c,hardware);
      c.strokeStyle=shadow;c.lineWidth=.036;
      c.beginPath();c.roundRect(-.18,-.23,.39,.46,.09);c.fill();c.stroke();
      c.beginPath();c.roundRect(0,-.1,.62,.2,.085);
      c.strokeStyle="#1e1a22cc";c.lineWidth=.175;c.stroke();
      c.strokeStyle=hardware;c.lineWidth=.105;c.stroke();
      c.strokeStyle=shine;c.lineWidth=.024;c.stroke();
    });
  }
  if(id==="zip-two") {
    pull(0,false);
    if(last>0)pull(last,true);
  } else {
    const index = split ? join : Math.round(last*Math.min(1,Math.max(0,Number(settings.slider)||0)));
    pull(index,index>last*.5);
  }
}
