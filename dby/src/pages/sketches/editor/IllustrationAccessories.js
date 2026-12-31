import {shoeStyles,shoeStyle} from "./shoeStyles.js";
// Original fashion illustration assets. Sizes are fractions of figure height.
const catalog = {
  Shoes: [
    ["wrap","Lace-up heel","#981c39",.175,84,180],
    ["pump","Pointed pump","#aa2145",.075,172,120],
    ["flat","Ballet flat","#bf7e85",.075,86,152],
    ["boot","Ankle boot","#473139",.108,174,156],
    ["sandal","Strap sandal","#9a5a39",.085,94,166],
    ["loafer","Penny loafer","#724033",.075,180,100],
    ["platform","Platform heel","#552655",.095,176,146],
    ["high","High-top","#457495",.085,180,138],
    ["western","Western boot","#9e552a",.12,168,180],
    ["trainer","Sneaker","#e5d9c9",.065,180,100],
  ],
  Jewellery: [
    ["pendant","Pendant","#127265",.117,180,148],
    ["strand","Pearl strand","#fff0d9",.115,180,110],
    ["drop","Drop earring","#3e528d",.044,74,152],
    ["hoop","Hoop earring","#b97c39",.036,112,140],
    ["heart","Heart necklace","#ac2749",.125,180,158],
    ["choker","Velvet choker","#302434",.1,180,72],
    ["chandelier","Chandelier","#237687",.05,104,150],
    ["studgem","Crystal stud","#719aba",.025,112,112],
    ["beads","Beaded bracelet","#209781",.055,176,100],
    ["cuff","Cuff bracelet","#b98646",.043,160,94],
  ],
  Decorations: [
    ["bow","Ribbon bow","#a92748",.125,180,144],
    ["rose","Fabric rose","#aa2444",.088,160,160],
    ["butterfly","Butterfly","#356a87",.081,180,140],
    ["buckle","Belt buckle","#57392d",.09,180,114],
    ["daisy","Daisy pin","#f7ece0",.07,160,160],
    ["leaf","Leaf brooch","#287359",.083,126,168],
    ["ribbon","Rosette","#2f5587",.09,130,180],
    ["crown","Crown pin","#b38432",.072,174,116],
    ["diamond","Crystal buckle","#392948",.085,180,112],
    ["star","Star brooch","#1e706a",.062,160,160],
  ],
};
export const accessoryKinds=Object.keys(catalog);
export const accessories=accessoryKinds.flatMap(kind=>catalog[kind].map(([id,name,colour,size,w,h])=>({id,name,colour,size,w,h,kind})));
const originals=new Map(accessories.map(item=>[item.id,item]));
for(const style of shoeStyles){
  if(style.id===style.base)continue;
  const item=originals.get(style.base);
  const shape=style.silhouette||item.name;
  accessories.push({...item,id:style.id,colour:style.colour,
    name:style.label?style.label+" "+shape.toLowerCase():shape});
}
const lookup=new Map(accessories.map(item=>[item.id,item]));
export const accessoryById=id=>lookup.get(id);

export function paintAccessory(canvas,{id,colour,accent,mirror},resolution=4) {
  const item=accessoryById(id);
  if(!item) return;
  const {w,h}=item;
  canvas.width=w*resolution;
  canvas.height=h*resolution;
  const c=canvas.getContext("2d");
  drawAccessory(c,item,{colour,accent,mirror},resolution);
}

export function drawAccessory(c,{id,w,h},{colour,accent,mirror},resolution=1) {
  c.scale(resolution,resolution);
  if(mirror){c.translate(w,0);c.scale(-1,1);}
  c.lineCap=c.lineJoin="round";
  const ink="#281923",dark="#170b2366",shine="#ffffff94";
  const shade=(base,x,y,x2,y2,metal=false)=>{
    const g=c.createLinearGradient(x,y,x2,y2);
    g.addColorStop(0,base);g.addColorStop(.34,metal?"#fffae4":base);
    g.addColorStop(.52,base);g.addColorStop(.84,metal?"#634232":base);g.addColorStop(1,base);
    return g;
  };
  const gold=shade(accent,0,0,w,h*.2,true);
  const main=shade(colour,0,0,w,h,true);
  function paint(fill,stroke=ink,width=1.7) {
    if(fill){c.fillStyle=fill;c.fill();}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}
  }
  // Small absolute-coordinate path vocabulary works on canvas and server-side previews.
  function path(d,fill,stroke,width){
    const tokens=d.match(/[MLQCZ]|-?[0-9.]+/g);
    c.beginPath();
    for(let i=0;i<tokens.length;){
      const cmd=tokens[i++], n=()=>Number(tokens[i++]);
      if(cmd==="M") c.moveTo(n(),n());
      if(cmd==="L") c.lineTo(n(),n());
      if(cmd==="Q") c.quadraticCurveTo(n(),n(),n(),n());
      if(cmd==="C") c.bezierCurveTo(n(),n(),n(),n(),n(),n());
      if(cmd==="Z") c.closePath();
    }
    paint(fill,stroke,width);
  }
  const line=(d,stroke=ink,width=2)=>path(d,null,stroke,width);
  function oval(x,y,rx,ry,fill,stroke,width){
    c.beginPath();c.ellipse(x,y,rx,ry,0,0,2*Math.PI);paint(fill,stroke,width);
  }
  function jewel(x,y,r,base=colour) {
    const g=c.createRadialGradient(x-r*.32,y-r*.46,0,x,y,r);
    g.addColorStop(0,"#fffdf0");g.addColorStop(.53,base);g.addColorStop(.87,base);g.addColorStop(1,ink);
    oval(x,y,r,r,g,accent,1);
    oval(x-r*.28,y-r*.38,r*.17,r*.13,"#fff",null);
  }
  function pair(fn) {
    fn(); c.save();c.translate(w,0);c.scale(-1,1);fn();c.restore();
  }
  function chain(d,thickness=4){
    line(d,ink,thickness+1.5);line(d,gold,thickness);
  }
  const style=shoeStyle(id);
  if(style && style.profile!=="classic"){
    const vertical=["wrap","flat","sandal"].includes(style.base);
    const slim=style.profile==="slim";
    const sx=vertical?(slim?.81:1.02):(slim?1:.94);
    const sy=vertical?1:(slim?.8:1.02);
    c.translate(w*(1-sx)/2,h*(1-sy)*.8);
    c.scale(sx,sy);
  }
  const bold=style?.profile==="bold",slim=style?.profile==="slim";
  switch(style?.base||id){
    case "sandal":
      if(bold)oval(47,88,41,77,ink);
      oval(47,83,37,76,"#dab586",gold,4);
      path("M9 38 Q47 12 85 38 L84 61 Q47 37 10 61Z",colour);
      line("M11 117 L82 63 M83 117 L12 63",colour,10);
      oval(47,126,31,13,null,colour,9);jewel(47,91,7,accent);break;
    case "loafer":
      if(bold)line("M12 84 Q56 99 124 82 L168 82",ink,13);
      path("M8 66 Q14 47 51 43 L90 18 Q126 40 164 14 L171 75 L128 75 Q57 94 8 77Z",colour);
      line("M10 79 Q56 95 124 78 L170 78",ink,9);
      line("M60 40 L81 63 M95 28 L110 53",dark,9);
      line("M75 46 L103 36",gold,6);jewel(89,41,6,accent);break;
    case "platform":
      if(bold)path("M117 59 L160 54 L163 136 L121 136Z",colour);
      path("M9 96 Q63 111 118 17 L157 9 L162 133 L139 133 L127 70 Q87 81 84 130 Q42 143 10 127Z",colour);
      line("M12 115 Q66 131 85 108 Q134 35 156 56",gold,6);
      line("M145 23 L150 116",shine,4);break;
    case "high":
      if(bold)path("M9 113 L172 110 L172 132 L9 133Z",ink);
      path("M9 103 Q21 81 57 77 L89 10 L155 14 L170 116 L10 120Z",colour);
      path("M10 105 Q65 117 170 98 L171 122 L9 127Z","#eee4d2");
      for(let i=0;i<5;i++)line(`M${60+6*i} ${80-i*13} L${89+5*i} ${85-i*13}`,accent,5);
      jewel(130,57,18,accent);break;
    case "western":
      path("M66 9 Q100 45 153 9 L143 118 L150 165 L115 165 L110 142 Q39 177 7 145 Q40 128 70 111Z",colour);
      line("M72 26 Q104 64 145 26 M81 40 Q99 70 106 104 Q114 65 136 42 M15 146 Q52 158 108 133",gold,4);
      jewel(107,64,8,accent);break;
    case "heart":
      chain("M8 6 Q20 59 90 96 Q160 59 172 6");
      path("M90 148 C16 88 76 78 90 103 C104 78 164 88 90 148Z",colour,gold,5);
      oval(74,108,5,7,shine,null);break;
    case "choker":
      path("M6 9 Q90 37 174 9 L174 41 Q90 67 6 41Z",colour);
      line("M7 35 Q90 60 173 35",gold,3);jewel(90,39,18,accent);break;
    case "chandelier":
      jewel(52,16,11);line("M52 26 L14 78 L90 78Z",gold,6);
      for(let i=-2;i<=2;i++){
        const x=52+i*18,y=132-15*Math.abs(i);
        line(`M${x} 78 L${x} ${y}`,gold,3);jewel(x,y,8);
      }break;
    case "studgem":
      c.translate(56,56);
      for(let i=0;i<10;i++){c.rotate(Math.PI/5);jewel(0,40,10,accent);}
      jewel(0,0,30);break;
    case "beads":
      for(let i=0;i<18;i++){
        const a=i*Math.PI/9;
        jewel(88+74*Math.cos(a),50+35*Math.sin(a),11,i%3?colour:accent);
      }break;
    case "daisy":
      c.translate(80,80);
      for(let i=0;i<12;i++){c.rotate(Math.PI/6);oval(0,44,12,31,colour);}
      jewel(0,0,23,accent);break;
    case "leaf":
      path("M19 151 Q-8 36 117 9 Q129 130 19 151Z",colour,gold,4);
      line("M10 160 Q54 79 106 23 M30 126 L27 80 M30 126 L78 110 M55 85 L60 49 M55 85 L101 66",gold,4);break;
    case "ribbon":
      path("M37 79 L93 79 L122 171 L92 155 L80 173 L64 122 L48 173 L32 155 L8 171Z",colour);
      c.translate(65,63);
      for(let i=0;i<16;i++){c.rotate(Math.PI/8);oval(0,40,11,17,colour,gold,1);}
      jewel(0,0,35,accent);break;
    case "crown":
      path("M12 29 L53 61 L87 13 L121 61 L162 29 L141 101 L33 101Z",colour,gold,4);
      line("M33 89 L141 89",gold,5);
      jewel(12,29,8,accent);jewel(87,13,9,accent);jewel(162,29,8,accent);break;
    case "diamond":
      path("M5 37 L175 37 L175 75 L5 75Z",colour);
      line("M90 9 L150 56 L90 103 L30 56Z",gold,11);
      jewel(90,56,14,accent);break;
    case "wrap":
      for(let y=14,step=slim?45:bold?18:30;y<104;y+=step){
        const d=`M19 ${y} Q44 ${y+step*.3} 64 ${y+step} M64 ${y} Q40 ${y+step*.55} 19 ${y+step}`;
        line(d,ink,5);line(d,colour,3.3);
      }
      line("M19 104 L10 119 M64 104 L74 119",ink,5);
      line("M19 104 L10 119 M64 104 L74 119",colour,3.3);
      line("M19 11 Q41 17 64 11",colour,6);jewel(62,12,5,accent);
      path("M10 119 Q42 143 74 119 Q65 148 42 174 Q18 149 10 119Z",colour);
      path("M12 121 L42 173 Q18 151 12 121Z",dark,null);
      line("M12 120 Q42 143 72 120",gold,3);
      line("M57 138 L45 159",shine,4);
      break;
    case "pump":
      if(bold)path("M117 50 L148 45 L148 111 L120 111Z",colour);
      path("M9 65 Q27 82 66 64 Q99 50 119 18 Q139 10 147 7 Q160 37 146 55 L141 111 L134 111 L130 57 C93 51 99 97 64 99 Q22 98 9 78Z",colour);
      path("M12 79 Q57 108 89 73 Q115 37 148 29 L145 51 Q112 40 89 85 Q61 114 12 79Z",dark,null);
      line("M11 78 Q68 108 92 72 Q113 40 144 52 M134 106 L142 106",gold,3);
      line("M25 76 Q45 79 61 72",shine,3);
      break;
    case "flat":
      if(slim)path("M9 98 Q10 128 43 151 Q76 128 77 98Z",colour);
      if(bold)path("M7 84 L7 139 Q43 151 79 139 L79 84Z",colour);
      oval(43,76,36,70,colour);
      oval(43,62,27,46,"#e6bb98",gold,3);
      oval(43,57,23,39,"#c69379",null);
      line("M14 86 Q42 100 72 86",accent,5);
      pair(()=>path("M43 105 Q7 80 17 107 Q23 119 43 105Z",colour));
      jewel(43,105,6,accent);line("M26 129 Q42 140 60 127",shine,3);
      break;
    case "boot":
      if(bold)path("M9 128 L149 116 L149 151 L116 151 L114 130 Q78 150 10 145Z",ink);
      path("M79 9 Q120 18 151 8 L157 95 L148 147 L118 147 L115 120 Q82 145 22 140 Q1 138 10 117 Q16 107 47 99 Q76 83 79 9Z",colour);
      path("M10 126 Q60 145 116 109 L154 105 L148 147 L118 147 L115 120 Q81 146 12 138Z",ink);
      line("M78 58 Q112 68 153 55",dark,16);
      line("M82 53 Q116 61 151 50",gold,3);
      path("M102 52 L127 51 L127 68 L102 70Z",null,gold,5);
      line("M139 17 L142 91 M21 116 Q38 106 55 104",shine,3);
      break;
    case "trainer":
      if(bold)path("M9 78 L171 73 L171 91 Q100 101 10 93Z",ink);
      path("M9 68 Q15 56 46 52 L92 11 Q125 43 154 22 Q168 27 171 77 L12 84Z",colour);
      path("M10 68 Q79 80 170 63 L171 84 Q64 99 9 84Z","#fcf3e5");
      path("M71 60 Q114 48 154 30 L146 45 L96 64Z",accent);
      for(let i=0;i<5;i++) line(`M${52+i*9} ${49-i*7} L${71+i*9} ${56-i*7}`,ink,4);
      line("M16 79 Q105 89 165 75",dark,2);
      break;
    case "pendant":
      chain("M8 8 Q25 66 90 87 Q155 66 172 8");
      oval(90,91,6,9,null,gold,4);
      path("M90 97 L108 117 L90 140 L72 117Z",colour,gold,5);
      path("M90 100 L90 134 L76 117Z",shine,null);
      line("M76 117 L104 117",shine,2);
      break;
    case "strand":
      for(let i=0;i<=24;i++){
        const a=Math.PI*i/24;
        jewel(90-81*Math.cos(a),9+88*Math.sin(a),5+3*Math.sin(a));
      }
      break;
    case "drop":
      jewel(37,16,11);chain("M37 27 L37 55");
      oval(37,52,6,9,null,gold,4);
      path("M37 58 C46 82 69 98 65 121 C58 152 14 152 9 121 C4 98 27 82 37 58Z",colour,gold,6);
      path("M37 69 Q15 100 15 117 L37 137Z",dark,null);
      line("M45 86 Q65 115 51 125",shine,5);
      break;
    case "hoop":
      oval(56,73,44,56,null,ink,13);oval(56,73,44,56,null,main,10);
      jewel(56,15,10,accent);line("M22 43 Q12 61 17 80",shine,3);break;
    case "cuff":
      path("M8 14 Q80 47 152 14 L148 65 Q80 102 12 65Z",main);
      line("M12 20 Q80 52 148 20 M15 59 Q80 93 145 59",gold,4);
      for(let i=-2;i<=2;i++) jewel(80+i*26,56-i*i*3,9,accent);
      break;
    case "bow":
      pair(()=>{
        path("M80 61 Q63 94 24 118 L54 116 L64 138 Q95 100 95 63Z",colour);
        path("M90 49 C28 4 5 -11 10 48 Q3 118 90 68Z",colour);
        path("M80 60 Q15 23 16 68 Q29 91 80 60Z",dark,null);
        line("M22 23 Q42 23 78 50",shine,4);
      });
      oval(90,59,16,18,colour);jewel(90,59,9,accent);break;
    case "rose":
      c.translate(80,80);
      for(let i=0;i<19;i++){
        c.rotate(2.4);const r=72-3*i;
        path(`M0 0 Q${-r} ${-r} 0 ${-r} Q${r} ${-r} 0 0Z`,colour,dark,2);
        oval(0,-r*.65,r*.29,r*.26,dark,null);
        line(`M${-r*.32} ${-r*.83} Q0 ${-r*1.1} ${r*.32} ${-r*.83}`,shine,2);
      }
      jewel(0,0,10,accent);break;
    case "butterfly":
      pair(()=>{
        path("M86 69 C38 -4 -18 -14 18 55 Q25 70 46 74 C-2 107 43 165 86 80Z",colour);
        path("M84 70 Q44 27 19 25 Q20 51 84 70Z",dark,null);
        line("M85 72 L46 74 M83 80 Q53 83 47 116 M90 53 Q83 35 75 32",gold,3);
        jewel(41,47,10,accent);jewel(46,99,7,accent);
      });
      oval(90,72,7,28,gold);break;
    case "buckle":
      path("M7 22 L173 22 L173 92 L7 92Z",colour);
      line("M12 31 L168 31 M12 83 L168 83",shine,2);
      path("M42 12 L138 12 L138 102 L42 102Z",null,ink,16);
      path("M42 12 L138 12 L138 102 L42 102Z",null,gold,12);
      line("M42 57 L110 57",gold,9);jewel(110,57,7,accent);break;
    case "star":
      c.translate(80,80);
      for(let i=0;i<8;i++){
        c.rotate(Math.PI/4);
        path("M0 -14 L-14 -32 L0 -72 L14 -32Z",colour,accent,3);
        path("M0 -19 L-11 -32 L0 -65Z",shine,null);
      }
      jewel(0,0,23,accent);break;
  }
  if(!style || style.id===style.base)return;
  // Local vamp coordinates for each illustration, including top views.
  const [x,y,angle,length]={
    wrap:[42,142,0,28],flat:[43,120,0,51],sandal:[47,125,0,55],
    pump:[52,84,-.13,45],boot:[55,118,-.29,55],trainer:[47,64,-.17,46],
    loafer:[48,63,-.22,53],platform:[51,109,-.23,50],high:[53,95,-.16,53],
    western:[73,137,-.3,52],
  }[style.base];
  c.translate(x,y);c.rotate(angle);c.scale(length/50,length/50);
  if(style.profile==="bold")line("M-24 10 Q0 17 24 10",ink,6);
  if(style.profile==="slim")line("M-21 -7 Q0 -13 21 -7",gold,2);
  if(style.detail==="beads")for(let i=-2;i<=2;i++)jewel(10*i,3-i*i,4.4,accent);
  if(style.detail==="stud")for(let i=-2;i<=2;i++){
    c.save();c.translate(i*10,0);
    path("M-5 0 L0 -6 L5 0 L0 6Z",gold,ink,1);
    path("M-5 0 L0 -6 L0 0Z",shine,null);c.restore();
  }
  if(style.detail==="cross")chain("M-21 -8 L21 8 M-21 8 L21 -8",4);
  if(style.detail==="stripe")line("M-23 -5 Q0 0 23 -5 M-23 2 Q0 7 23 2",accent,3);
  if(style.detail==="band")line("M-23 -2 Q0 5 23 -2",gold,11);
}
