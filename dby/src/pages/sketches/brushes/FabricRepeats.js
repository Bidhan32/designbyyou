// All repeats use a 192px square. Integer wave frequencies and edge copies
// keep the patterns aligned when a stroke passes through multiple tiles.
const tau=Math.PI*2;
const {sin,cos,abs,pow}=Math;
const shine=(phase,n)=>pow(.5+.5*cos(phase),n);
const folds={
  mulberry:[1,1,2,6,83],raw:[2,1,3,4,43],dupion:[1,2,2,8,65],habotai:[2,-1,1,4,60],
  crepe:[2,2,4,3,36],taffeta:[4,0,1,12,92],shantung:[1,-1,2,3,64],shot:[2,1,1,5,80],
  bridal:[1,0,1,5,45],stretch:[3,1,2,9,90],matte:[2,0,3,3,38],baronet:[1,-2,1,13,105],
  peau:[1,1,3,4,65],hammered:[2,1,5,6,85],patent:[2,1,1,35,156],silkvelvet:[1,-1,2,3,58]
};
const grain={cashmere:19,merino:26,flannel:35,felt:50,mohair:39,suede:30,nappa:12,crepe:43,raw:36};
function weave(c,{recipe:id,family},color,random){
  c.fillStyle=color;c.fillRect(0,0,192,192);
  const image=c.getImageData(0,0,192,192),data=image.data;
  const yarn=Array.from({length:192},()=>random()-.5);
  const spec=folds[id],rough=grain[id]||12;
  for(let y=0;y<192;y++)for(let x=0;x<192;x++){
    const i=4*(y*192+x),u=x*tau/192,v=y*tau/192;
    const warp=yarn[x],weft=yarn[y],fuzz=(random()-.5)*rough;
    let light=fuzz+warp*6+weft*6;
    if(spec){
      const [a,b,k,n,p]=spec;
      const q=a*u+b*v+.68*sin(k*v+.4*sin(u))+(id==="hammered" ? .53*cos(9*u+sin(8*v)):0);
      light+=p*(shine(q,n)-.19)-18*sin(q);
      if(id==="shot")data[i+2]+=57*sin(q);
      if(id==="dupion"||id==="shantung"||id==="raw")light+=weft*(id==="shantung"?48:30)+sin(48*v)*6;
    }
    if(family==="Denim")light+=16*sin(48*(u+v))+warp*34+weft*14;
    if(family==="Velvet")light+=fuzz*2+12*sin(u+cos(v*2));
    switch(id){
      case "poplin":light+=9*cos(64*v)+4*cos(48*u);break;
      case "muslin":light+=warp*32+weft*28+8*cos(32*u)*sin(32*v);break;
      case "canvas":light+=18*sin(24*u)*sin(24*v)+warp*24+weft*24;break;
      case "oxford":light+=((x>>2)+(y>>1))%2?22:-12;break;
      case "voile":case "illusion":case "dotted":case "stripeveil":case "sparkle":
        data[i+3]=(id==="voile"?110:id==="illusion"?24:49)+(x%4===0||y%4===0?31:0)
          +(id==="stripeveil"&&x%48<14?85:0)+(id==="sparkle"?65*shine(3*u+sin(v),5):0);break;
      case "seersucker":light+=x%48<24?45+18*sin(10*v+sin(12*u)):warp*16;break;
      case "cord":case "ribvelvet":light+=30*sin((id==="cord"?24:12)*u)-20*shine(24*u,4);break;
      case "chambray":light+=weft*32+(y%2?18:-10);break;
      case "waffle":light+=16*cos(12*u)+16*cos(12*v)-20*sin(12*u)*sin(12*v);break;
      case "slub":light+=warp*18+weft*(30+20*sin(u*3+weft*24));break;
      case "selvedge":if(x<16)light+=x>5&&x<10?0:100;break;
      case "faded":light+=18*cos(2*v+cos(u))+12*sin(u*4+sin(5*v))+weft*25;break;
      case "black":light+=fuzz*2+11*cos(2*u+sin(v));break;
      case "stripe":if(x%24<8)light+=110;break;
      case "patch":light+=((x>>6)+(y>>6)*2)%3*22-(x%64<3||y%64<3?49:20);break;
      case "herringbone":light+=23*sin(32*(v+abs(x%48-24)*tau/192));break;
      case "gabardine":light+=17*cos(32*u+48*v);break;
      case "flannel":light+=15*cos(16*u)*cos(16*v);break;
      case "cashmere":light+=9*sin(3*u+cos(v))+6*sin(v*36);break;
      case "merino":light+=11*sin(48*u+sin(24*v));break;
      case "felt":light+=fuzz*cos(3*u+5*v);break;
      case "velour":light+=21*sin(2*u+sin(v)+cos(3*v));break;
      case "panne":light+=31*cos(5*u+sin(3*v)+sin(6*u+9*v));break;
      case "suede":light+=9*cos(3*u+sin(6*v))+9*sin(4*v+cos(u));break;
      case "nappa":light+=18*sin(2*u+cos(3*v))+5*sin(32*v+cos(22*u));break;
      case "quilt":light+=14-36*shine(3*(u+v),8)-36*shine(3*(u-v),8);break;
      case "braid":case "basket":light+=24*((Math.floor(x/16)+Math.floor(y/16))%2?cos(12*u):cos(12*v));break;
      case "zebra":if(sin(7*u+2*sin(v*2)+sin(4*u+3*v))>.28*sin(6*v))light+=184;break;
      case "wave":light+=42*cos(4*v+2*sin(u))+28*sin(8*v+4*sin(u));break;
    }
    for(let j=0;j<3;j++)data[i+j]+=light;
  }
  c.putImageData(image,0,0);
}

export function fabricTile(c,entry,color){
  const {recipe:id,family,openwork}=entry;
  let seed=173;
  const random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  const ivory="#fff2d5",ink="#231c2b",gold="#e6b058",red="#d55239";
  if(!openwork||id==="perf"||id==="devore"||id==="pointelle")weave(c,entry,color,random);
  c.lineJoin=c.lineCap="round";
  function path(points,stroke,width=1,fill){
    c.beginPath();for(let i=0;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
    if(fill){c.fillStyle=fill;c.fill();}
    if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke();}
  }
  function oval(x,y,w,h,fill,stroke,angle=0,width=1){
    c.beginPath();c.ellipse(x,y,w,h,angle,0,tau);
    if(fill){c.fillStyle=fill;c.fill();}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}
  }
  function rect(x,y,w,h,fill){c.fillStyle=fill;c.fillRect(x,y,w,h);}
  function grid(step,draw,stagger=false){
    const count=192/step;
    for(let j=0;j<count;j++)for(let i=0;i<count;i++){
      const before=seed;
      c.save();c.translate((i+.5+(stagger&&j%2 ? .5:0))*step,(j+.5)*step);draw(i,j);c.restore();
      if(stagger&&j%2&&i===count-1){
        seed=before;
        c.save();c.translate(0,(j+.5)*step);draw(i,j);c.restore();
      }
    }
  }
  function flower(n,r,fill,edge,core=gold){
    c.save();
    for(let k=0;k<n;k++){
      c.rotate(tau/n);
      oval(0,-r*.56,r*.21,r*.43,fill,edge);
      path([0,-r*.24,0,-r*.83],core,1);
    }
    oval(0,0,r*.21,r*.21,core,ivory);c.restore();
  }
  function diamond(r,stroke,fill,width=2){
    path([0,-r,r,0,0,r,-r,0,0,-r],stroke,width,fill);
  }
  function gem(r){
    const g=c.createRadialGradient(-r*.36,-r*.42,0,0,0,r);
    g.addColorStop(0,"white");g.addColorStop(.62,color);g.addColorStop(1,"#38203e");
    oval(0,0,r,r,g,ivory);
  }
  function net(step,width=1){
    for(let k=-192;k<=192;k+=step){
      path([k,0,k+192,192],color,width);
      path([k,192,k+192,0],color,width);
    }
  }
  if(id==="mohair")for(let i=0;i<2600;i++){
    const x=random()*192,y=random()*192;
    path([x,y,x+random()*9-4,y+random()*14-7],i%2?"#ffffff42":"#10001730",.75);
  }
  if(id==="tartan"||id==="gingham"||id==="zari"||id==="stripeprint"||id==="pin"){
    const s=id==="pin"?16:id==="tartan"?96:48;
    for(let x=0;x<192;x+=s){
      if(id==="gingham"){rect(x,0,24,192,"#ffffff85");rect(0,x,192,24,"#ffffff85");}
      if(id==="stripeprint")rect(0,x,192,24,ivory);
      if(id==="pin")rect(x,0,1,192,ivory);
      if(id==="tartan")for(let j=0;j<2;j++){
        c.save();if(j){c.translate(192,0);c.rotate(tau/4);}
        rect(x+4,0,30,192,"#112f33b0");rect(x+11,0,8,192,"#161323b0");
        rect(x+50,0,4,192,ink);rect(x+63,0,2,192,gold);rect(x+72,0,1,192,ivory);c.restore();
      }
      if(id==="zari"){rect(x,0,3,192,gold);rect(x+8,0,1,192,ivory);rect(x+16,0,12,192,gold);}
    }
  }
  if(id==="houndstooth")grid(32,()=>path([-16,-8,-8,-8,-8,-16,0,-8,8,-16,8,0,16,8,8,8,8,16,0,8,-8,16,-8,0],null,0,ivory));
  if(id==="argyle"){
    grid(48,(x,y)=>diamond(24,ink,(x+y)%2?"#995b45":"#e1d0aa"));
    c.save();c.globalAlpha=.6;for(let i=-192;i<=192;i+=48){
      path([i,0,i+192,192],ivory);path([i,192,i+192,0],ivory);
    }c.restore();
  }
  if(family==="Knitwear"&&id!=="argyle"){
    const step={jersey:8,seed:12,purl:16,fisher:16,crochet:24,waffleknit:24}[id]||12;
    const r=step*.43;
    grid(step,(x,y)=>{
      if(id==="pointelle"&&(x+y)%4===0){
        c.globalCompositeOperation="destination-out";oval(0,0,3,5,"black");return;
      }
      if(id==="purl"||id==="seed"&&(x+y)%2||id==="basket"&&(x+y)%2)c.rotate(tau/4);
      const loop=id==="crochet"||id==="waffleknit";
      if(loop){
        oval(0,0,r,r*1.15,null,color,0,5);
        oval(0,0,r-1,r*1.15-1,null,"#ffffff80");return;
      }
      for(const sign of [-1,1]){
        const yarn=id==="marl"&&random()>.5?ivory:color;
        oval(sign*r*.44,0,r*.4,r*1.23,yarn,"#170d244f",sign*.39);
        oval(sign*r*.44-1,-1,r*.16,r*.95,"#ffffff51",null,sign*.39);
      }
      if(id==="fisher"&&x%2)rect(-8,-8,16,16,"#1209254a");
    },id==="crochet"||id==="waffleknit");
    if(id==="cable")grid(48,()=>{
      for(const s of [1,-1]){
        const p=[];for(let y=-24;y<=24;y++)p.push(s*10*cos(y*tau/48),y);
        path(p,"#23182f90",15);path(p,color,12);path(p,"#ffffff45",6);
      }
    });
  }
  if(id==="devore"||id==="emboss")grid(64,()=>{
    if(id==="devore"){c.globalCompositeOperation="destination-out";flower(7,28,ink,ink);}
    else flower(8,30,color,"#ffffff55","#27172880");
  },true);
  if(id==="perf"||id==="eyelet")grid(id==="perf"?12:32,()=>{
    if(id==="perf"){c.globalCompositeOperation="destination-out";oval(0,0,2,2,ink);}
    else{oval(0,0,13,13,null,color,0,8);oval(0,0,10,10,null,ivory);}
  },true);
  if(id==="pebble"||id==="croc"||id==="snake"){
    const step=id==="pebble"?8:id==="croc"?32:16;
    grid(step,()=>{
      if(id==="snake"){diamond(8,ink,color,1);diamond(5,ivory,null,1);return;}
      const r=step*.46;
      if(id==="croc"){
        c.beginPath();c.roundRect(-14,-14,28,28,6);c.strokeStyle="#180f20aa";c.lineWidth=3;c.stroke();
        path([-12,9,-12,-9,-9,-12,9,-12],"#ffffff44",2);
      }else oval(0,0,r*(.6+.4*random()),r*.8,"#ffffff25","#1d0c2860",random()*tau);
    },true);
  }
  if(id==="fishnet")net(32,3);
  if(id==="dotted"||id==="sparkle")grid(id==="dotted"?24:16,()=>{
    if(id==="dotted")oval(0,0,4,4,color);
    else oval(0,0,random()*2,random()*2,ivory);
  },true);
  if(family==="Lace"){
    if(id==="chantilly"||id==="fan"||id==="scallop")net(id==="chantilly"?12:24,.85);
    if(id==="geo")grid(32,()=>{diamond(16,color,null,3);diamond(9,color);});
    if(id==="guipure"||id==="daisy"||id==="chantilly")grid(id==="guipure"?48:32,()=>{
      if(id==="daisy")path([-16,0,16,0],color,2);
      flower(id==="guipure"?6:8,id==="guipure"?25:16,id==="chantilly"?null:color,color,color);
    },true);
    if(id==="fan"||id==="scallop")grid(48,()=>{
      for(let i=0;i<3;i++){
        c.beginPath();c.arc(0,-1,24-i*3,0,Math.PI);c.strokeStyle=color;c.lineWidth=2;c.stroke();
      }
      if(id==="fan")for(let i=1;i<8;i++)path([0,-1,22*cos(i*tau/16),22*sin(i*tau/16)-1],color,2);
    },true);
  }
  if(family==="Embroidery")grid(id==="cross"||id==="knot"?16:id==="wreath"?96:48,()=>{
    switch(id){
      case "petal":flower(5,21,color,ivory);break;
      case "gold":flower(12,23,color,gold,ivory);break;
      case "cutwork":diamond(24,color,null,4);flower(4,17,null,color,color);break;
      case "cross":path([-5,-5,5,5],color,3);path([5,-5,-5,5],color,3);break;
      case "sprig":
        path([-12,22,12,-22],color,2);
        for(let y=-12;y<=12;y+=8)for(const s of [-1,1])oval(-y/2+s*6,y,8,3,color,null,-.6*s);break;
      case "star":for(let i=0;i<8;i++){c.rotate(tau/8);path([0,1,0,21],color,3);oval(0,17,2,2,ivory);}break;
      case "knot":oval(0,0,4,4,color,ivory);oval(1,1,2,2,ink);break;
      case "loop":for(let j=-18;j<24;j+=12)oval(0,j,6,9,null,color,0,3);break;
      case "mirror":flower(10,19,color,color);gem(10);break;
      case "wreath":for(let i=0;i<10;i++){c.rotate(tau/10);c.save();c.translate(0,33);flower(5,10,color,color);c.restore();}break;
    }
  },true);
  if(family==="Jewels"){
    if(id==="goldmesh")net(24,2);
    grid(({baguette:24,pearls:32,disc:16,bugle:12,starburst:48,opal:32,goldmesh:24,confetti:16})[id],()=>{
      switch(id){
        case "baguette":rect(-5,-10,10,20,color);rect(-4,-9,2,18,ivory);rect(1,-9,3,18,"#12092f66");break;
        case "pearls":for(let i=0;i<3;i++){c.rotate(tau/3);c.save();c.translate(0,7);gem(6);c.restore();}break;
        case "disc":gem(7);oval(0,0,1,1,ink);break;
        case "bugle":c.rotate(.6);rect(-2,-5,4,10,color);rect(-1,-5,1,10,ivory);break;
        case "starburst":flower(8,23,color,ivory);gem(7);break;
        case "opal":c.scale(.7,1.3);gem(10);break;
        case "goldmesh":gem(5);break;
        case "confetti":c.rotate(random()*tau);rect(-3,-4,6,8,random()>.5?gold:color);rect(-3,-4,1,8,ivory);break;
      }
    },true);
  }
  if(id==="chevron")grid(48,()=>path([-24,10,0,-10,24,10],ivory,10));
  if(id==="checker")grid(24,(x,y)=>{if((x+y)%2)rect(-12,-12,24,24,ivory);});
  if(id==="polka")grid(32,()=>oval(0,0,8,8,ivory),true);
  if(id==="paisley")grid(64,()=>{
    c.beginPath();c.moveTo(19,-30);c.bezierCurveTo(-34,-6,-24,26,0,26);
    c.bezierCurveTo(34,26,-3,-8,19,-30);c.fillStyle=gold;c.fill();
    c.translate(0,10);flower(7,14,color,ivory,ink);
  },true);
  if(id==="leopard"||id==="terrazzo")grid(id==="leopard"?24:16,()=>{
    c.rotate(random()*tau);
    if(id==="leopard"){
      oval(0,0,9,6,"#57251169");c.beginPath();c.ellipse(0,0,8,5,0,0,3+random()*2);
      c.lineWidth=2+random()*2;c.strokeStyle=ink;c.stroke();
    }else path([-4,-4,random()*7,0,2,random()*6,-5,3],null,0,[ink,ivory,gold,"#684a51"][Math.floor(random()*4)]);
  },true);
  if(id==="flower"||id==="ditsy"||id==="sun")grid(id==="ditsy"?24:64,()=>{
    c.rotate(random()*tau);
    if(id==="flower"){
      oval(-17,14,12,5,"#8dba84",ivory,-.6);oval(16,-18,12,4,"#94bd92",null,-.8);
    }
    flower(id==="sun"?16:5,id==="ditsy"?8:id==="flower"?20:27,id==="sun"?gold:ivory,red);
  },true);
  if(id==="ikat")grid(48,()=>{
    for(let x=-23;x<=23;x++){
      const h=24-abs(x),d=random()*6-3;
      rect(x,-h+d,1,h*2,ivory);if(h>9)rect(x,9-h+d,1,2*(h-9),red);
    }
  });
  if(family==="Traditional")grid(id==="bandhani"?24:48,(x,y)=>{
    switch(id){
      case "dhaka":
        for(let j=-5;j<=5;j++){
          const w=6-abs(j);
          for(let i=1-w;i<w;i++)rect(i*4-2,j*4-2,4,4,[ink,ivory,red,gold,ink,ivory][abs(i)+abs(j)]);
        }break;
      case "banarasi":flower(6,15,gold,ivory,color);oval(-12,13,9,3,gold,null,-.6);break;
      case "brocade":diamond(24,gold);flower(8,16,color,gold);break;
      case "jacquard":flower(12,23,"#ffffff25","#ffffff80",color);break;
      case "bandhani":for(let i=0;i<8;i++){c.rotate(tau/8);oval(0,8,1.6,1.6,ivory);}break;
      case "phulkari":for(let i=0;i<4;i++){c.rotate(tau/4);path([0,0,10,10,0,22,-10,10],ivory,1,i%2?red:gold);}break;
      case "patola":rect(-24,-24,48,48,(x+y)%2?ink:color);diamond(22,ivory,red);flower(4,14,gold,ink);break;
      case "ajrak":for(let i=0;i<2;i++){c.rotate(tau/8);diamond(23,ivory,red);}flower(8,14,ink,ivory);break;
      case "zari":diamond(8,gold,color,2);break;
      case "batik":flower(6,18,null,ivory,ivory);for(let i=0;i<24;i++){c.rotate(tau/24);oval(0,21,1,1,ivory);}break;
    }
  },id==="banarasi"||id==="batik");
}
