// One stroke describes the centre line between both ends or rows of eyelets.
export const garmentLaces=[
  ["waist","Trouser drawstring","#55463a","pants joggers shorts waist cord"],
  ["bow","Waist bow","#a53d55","trousers pants skirt tie"],
  ["ribbon","Satin ribbon bow","#a06580","dress waist sash"],
  ["hood","Hoodie cord","#353948","hood sweatshirt"],
  ["toggle","Toggle drawcord","#344f48","jacket hem cord lock"],
  ["tassel","Tassel tie","#ad6731","neckline waist fringe"],
  ["corset","Corset cross","#763044","back dress criss cross"],
  ["ladder","Ladder lace","#365673","side seam parallel"],
  ["spiral","Spiral lace","#73583e","bodice diagonal"],
  ["shoe","Shoe lace","#53586a","sneaker boot footwear"],
  ["belt","Buckle belt","#72432d","leather waist trousers"],
  ["ringbelt","Ring belt","#252631","gold waist skirt"],
  ["sash","Fabric sash","#176464","tie belt waist dress"],
  ["satin","Ribbon belt","#983752","bow satin waist"],
  ["fringe","Tassel belt","#673e58","fringe tassels waist"],
].map(([key,name,color,keywords])=>({
  id:"cord-"+key,name,color,keywords,group:"Trims",size:42,pitch:.68,
  spacing:1,weight:1,opacity:1,hardware:"#be975d"
}));

export const eyeletRows=id=>["cord-corset","cord-ladder","cord-spiral","cord-shoe"].includes(id);
export const waistBand=id=>["cord-belt","cord-ringbelt","cord-sash","cord-satin","cord-fringe"].includes(id);

function paintBelt(c,points,{id,color,hardware="#be975d",weight},width,pitch,repeatAlong){
  const band=width*.55*Math.max(.5,Math.min(2,Number(weight)||1));
  const metal=id==="cord-belt"||id==="cord-ringbelt";
  const marks=[];
  repeatAlong(points,pitch,(x,y,a)=>marks.push({x,y,a}));
  if(!marks.length)return;
  const anchors=[];
  repeatAlong(points,1e7,(x,y,a)=>anchors.push({x,y,a}));
  const centre=anchors[0];
  c.beginPath();
  for(let i=0;i<points.length-1;i+=2)c.lineTo(points[i],points[i+1]);
  c.lineCap=metal?"butt":"round";
  for(const [ink,size] of [["#17121599",band+width*.04],[color,band],["#fff6d529",band*.65],[color,band*.54]]){
    c.strokeStyle=ink;c.lineWidth=size;c.stroke();
  }
  for(const {x,y,a} of marks){
    if(Math.hypot(x-centre.x,y-centre.y)<band*.95)continue;
    c.save();c.translate(x,y);c.rotate(a);
    if(metal){
      c.beginPath();c.arc(0,0,band*.09,0,Math.PI*2);
      c.fillStyle="#211811";c.fill();c.strokeStyle=hardware;c.lineWidth=band*.04;c.stroke();
    }else if(id==="cord-fringe"){
      c.fillStyle=hardware;c.fillRect(-band*.09,band*.49,band*.18,band*.28);
      for(let j=-3;j<=3;j++){
        c.beginPath();c.moveTo(0,band*.76);c.lineTo(j*band*.063,band*1.38);
        c.lineWidth=band*.07;c.strokeStyle=color;c.stroke();
      }
    }else{
      c.beginPath();c.moveTo(-band*.15,-band*.28);c.lineTo(band*.15,band*.28);
      c.lineWidth=band*.05;c.strokeStyle="#fff8";c.stroke();
    }
    c.restore();
  }
  c.save();c.translate(centre.x,centre.y);c.rotate(centre.a);c.scale(band,band);
  c.lineCap="round";
  if(metal){
    c.beginPath();
    if(id==="cord-ringbelt")c.arc(0,0,.69,0,Math.PI*2);
    else c.rect(-.82,-.62,1.64,1.24);
    c.moveTo(-.7,0);c.lineTo(.42,0);
    for(const [ink,size] of [["#23191488",.24],[hardware,.18],["#ffffff88",.045]]){
      c.lineWidth=size;c.strokeStyle=ink;c.stroke();
    }
  }else{
    for(const s of [-1,1]){
      c.beginPath();c.moveTo(0,0);
      if(id==="cord-satin")c.bezierCurveTo(2*s,-1.6,2*s,.9,0,0);
      c.quadraticCurveTo(.32*s,.5,s*.85,s===1?1.18:.94);
      for(const [ink,size] of [["#110b0866",.49],[color,.42],["#ffffff40",.1]]){
        c.lineWidth=size;c.strokeStyle=ink;c.stroke();
      }
    }
    c.fillStyle=id==="cord-fringe"?hardware:color;c.fillRect(-.32,-.52,.64,1.04);
    c.strokeStyle=hardware;c.lineWidth=.055;c.strokeRect(-.32,-.52,.64,1.04);
  }
  c.restore();
}

export function paintLaces(c,points,settings,width,pitch,repeatAlong){
  if(waistBand(settings.id))return paintBelt(c,points,settings,width,pitch,repeatAlong);
  const {id,color,hardware="#be975d"}=settings;
  const rows=eyeletRows(id);
  const bow=id==="cord-bow"||id==="cord-ribbon";
  const thick=width*(id==="cord-ribbon" ? .19 : id==="cord-shoe" ? .13 : .094)*
    Math.max(.5,Math.min(2,Number(settings.weight)||1));
  const gap=rows?width*.35:width*.34*Math.sqrt(Math.min(3,Math.max(.55,Number(settings.spacing)||1)));
  const nodes=[];
  repeatAlong(points,rows?pitch:Math.max(2,width*.16),(x,y,a,i,step)=>{
    const distance=step*i;
    const spread=rows?gap:gap*(bow||id==="cord-toggle"
      ? .18+.82*Math.min(1,Math.abs(distance/width-.38)*2.6)
      :1+.17*Math.sin(distance/width*2.8));
    const side=s=>[x-Math.sin(a)*s*spread,y+Math.cos(a)*s*spread];
    nodes.push({x,y,a,left:side(1),right:side(-1)});
  });
  if(!nodes.length)return;
  c.lineCap="round";
  c.lineJoin="round";
  function cord(draw,w=thick,ink=color){
    c.beginPath();draw();
    for(const [stroke,weight] of [["#110b084d",w*1.26],[ink,w],["#ffffff42",w*.23]]){
      c.strokeStyle=stroke;c.lineWidth=weight;c.stroke();
    }
  }
  const join=(a,b,w,ink)=>cord(()=>{c.moveTo(...a);c.lineTo(...b);},w,ink);
  function eye([x,y]){
    const r=Math.max(width*.093,thick*.66);
    c.beginPath();c.arc(x,y,r,0,Math.PI*2);
    c.fillStyle="#241e1c";c.fill();
    c.strokeStyle=hardware;c.lineWidth=r*.54;c.stroke();
    c.beginPath();c.arc(x,y,r,Math.PI,Math.PI*1.6);
    c.strokeStyle="#ffffffaa";c.lineWidth=r*.18;c.stroke();
  }
  if(rows){
    for(const [i,node] of nodes.entries()){
      const prev=nodes[i-1];
      eye(node.left);eye(node.right);
      if(!i||id==="cord-ladder"||id==="cord-spiral")join(node.left,node.right);
      if(prev){
        if(id==="cord-ladder"){
          const side=i%2?"left":"right";
          join(prev[side],node[side]);
        }else{
          join(prev.left,node.right);
          if(id!=="cord-spiral")join(prev.right,node.left);
        }
      }
    }
    return;
  }
  const first=nodes[0],last=nodes.at(-1);
  eye(first.left);eye(first.right);
  for(const side of ["left","right"]){
    cord(()=>{for(const node of nodes)c.lineTo(...node[side]);});
    const [x,y]=last[side];
    c.save();c.translate(x,y);c.rotate(last.a);
    if(id==="cord-tassel"){
      for(let j=-4;j<=4;j++)join([0,0],[width*.42,width*j*.045],width*.038);
      join([0,0],[width*.09,0],thick*1.65,hardware);
    }else if(id!=="cord-ribbon"){
      join([0,0],[width*(id==="cord-hood" ? .34 : .18),0],thick*1.24,hardware);
      if(id==="cord-hood")join([-width*.1,0],[-width*.12,0],thick*1.9);
    }
    c.restore();
  }
  if(bow||id==="cord-toggle"){
    const knot=nodes[Math.min(2,nodes.length-1)];
    c.save();c.translate(knot.x,knot.y);c.rotate(knot.a-Math.PI/2);
    if(bow){
      for(const s of [-1,1]){
        cord(()=>{
          c.moveTo(0,0);
          c.bezierCurveTo(s*width*.95,-width*.78,s*width*1.12,width*.42,0,0);
        });
      }
      join([0,-thick*.48],[0,thick*.48],thick*1.64);
    }else join([-gap*.56,0],[gap*.56,0],width*.28,hardware);
    c.restore();
  }
}
