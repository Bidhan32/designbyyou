// Shape IDs are stored in project trim keys. Keep the original Stud/classic key.
const families = {
  Classic: [["classic","Metal stud"],["flat","Flat disc"],["dome","Dome stud"],["rivet","Rivet"]],
  Pyramid: [["square","Square pyramid"],["raised","Raised pyramid"],["mini","Mini pyramid"]],
  Spike: [["cone","Cone stud"],["point","Pointed spike"],["long","Long spike"]],
  Geometric: [["diamond","Diamond stud"],["hex","Hexagonal stud"],["triangle","Triangular stud"]],
  Pearl: [["pearl","Classic pearl"],["tinted","Coloured pearl"],["opal","Iridescent pearl"]],
  Crystal: [["stone","Rhinestone"],["crystal","Faceted crystal"],["gem","Gemstone"]],
  Decorative: [["star","Star stud"],["heart","Heart stud"],["flower","Flower stud"],["cross","Cross stud"]],
  Luxury: [["framed","Gold-framed crystal"],["halo","Pearl-framed stud"],["engraved","Antique engraved stud"]],
};

export const studFamilies = Object.keys(families);
export const studs = Object.entries(families).flatMap(([family,entries])=>
  entries.map(([id,name])=>({id,name,family})));

export const studFinishes = [
  ["Polished gold","#d8a347"],["Rose gold","#d38c78"],["Silver","#bfc7d1"],
  ["Antique gold","#a67d3c"],["Antique bronze","#996541"],["Matte black","#363639"],
  ["Gunmetal","#5b6874"],["Chrome","#b8c5ce"],["Copper","#c47148"],["Custom","#b38a51"]
];

const tau = Math.PI*2;
function vertex(i,n,r,angle=-Math.PI/2){
  const a=angle+i*tau/n;
  return [Math.cos(a)*r,Math.sin(a)*r];
}
function ring(n,r,angle){
  return Array.from({length:n},(_,i)=>vertex(i,n,r,angle));
}
function path(c,points){
  c.beginPath();
  for(const [x,y] of points)c.lineTo(x,y);
  c.closePath();
}
function fill(c,colour,line,width=1){
  c.fillStyle=colour;
  c.fill();
  if(line){
    c.strokeStyle=line;
    c.lineWidth=width;
    c.stroke();
  }
}
function disc(c,r,colour,line,x=0,y=0){
  c.beginPath();
  c.arc(x,y,r,0,tau);
  fill(c,colour,line);
}
function gradient(g,stops){
  for(const [at,colour] of stops)g.addColorStop(at,colour);
  return g;
}
function metal(c,finish,colour){
  const matte=finish==="Matte black", antique=finish.startsWith("Antique");
  const hue=amount=>{
    const channels=[1,3,5].map(i=>parseInt(colour.slice(i,i+2),16));
    return "rgb("+channels.map(v=>Math.round(v+(amount>0?255-v:v)*amount)).join(",")+")";
  };
  const light=matte ? .16 : antique ? .4 : .84;
  const stops=finish==="Chrome"
    ? [[0,"#383c46"],[.22,"#fff"],[.47,"#839aae"],[.49,"#30323c"],[.72,"#f9fdff"],[1,"#667580"]]
    : [[0,hue(-.52)],[.28,hue(light)],[.45,colour],[.8,hue(-.54)],[1,hue(light*.73)]];
  return {
    body:gradient(c.createLinearGradient(-16,-18,15,18),stops),
    dome:gradient(c.createRadialGradient(-7,-9,0,0,0,21),
      [[0,hue(light)],[.42,colour],[.88,hue(-.58)],[1,hue(.15)]]),
    dark:hue(-.66),bright:hue(light),colour,antique
  };
}
function facets(c,points,m,peak=[0,0]){
  path(c,points);
  fill(c,m.body,m.dark,1.6);
  points.forEach((p,i)=>{
    path(c,[peak,p,points[(i+1)%points.length]]);
    fill(c,[m.bright,m.body,m.dark,m.colour][i%4],"#0002",.45);
  });
}
function pearl(c,r,base,opal=false,x=0,y=0){
  const g=c.createRadialGradient(x-.36*r,y-.4*r,0,x,y,r);
  disc(c,r,gradient(g,[[0,"#fff"],[.22,opal?"#a9eae9":"#fff9ef"],[.55,base],
    [.84,opal?"#ac94cf":"#938695"],[1,opal?"#99dfd8":"#f7e7ca"]]),"#39252866",x,y);
  disc(c,r*.13,"#ffffffdc",null,x-.33*r,y-.36*r);
}
function jewel(c,n,r,tint){
  const outside=ring(n,r),inside=ring(n,r*.52,Math.PI/n-Math.PI/2);
  const colours=[tint,"#f9feff","#57799b","#c5eaff","#293d65","#ffffff"];
  for(let i=0;i<n;i++){
    const j=(i+1)%n;
    path(c,[outside[i],outside[j],inside[i]]);
    fill(c,colours[i%6]);
    path(c,[inside[i],inside[j],outside[j]]);
    fill(c,colours[(i+3)%6]);
  }
  path(c,inside);
  fill(c,gradient(c.createLinearGradient(-7,-7,8,8),[[0,"#fff"],[.55,tint],[1,"#34497c"]]),"#fff9",.6);
}

// Draw in local coordinates so the same detail can be placed at any point.
function drawStud(c,id,m,accent){
  c.save();
  c.lineJoin="round";
  if(["square","raised","mini","diamond","hex","triangle","star"].includes(id)){
    let points;
    if(id==="star")points=ring(10,23).map((p,i)=>i%2?p.map(v=>v*.48):p);
    else if(id==="diamond")points=[[0,-24],[17,0],[0,24],[-17,0]];
    else if(id==="hex"||id==="triangle")points=ring(id==="hex"?6:3,23);
    else points=ring(4,id==="mini"?14:24,Math.PI/4);
    facets(c,points,m,id==="raised"?[-5,-6]:[0,0]);
    if(id==="raised")facets(c,ring(4,11,Math.PI/4),m,[-2,-3]);
  }else if(["point","long","cone"].includes(id)){
    const y=id==="long"?-31:id==="point"?-23:-12;
    disc(c,17,m.body,m.dark,0,7);
    c.beginPath();c.moveTo(-16,7);c.lineTo(0,y);c.lineTo(16,7);
    c.quadraticCurveTo(0,24,-16,7);c.closePath();
    fill(c,gradient(c.createLinearGradient(-16,0,16,0),[[0,m.dark],[.33,m.bright],[.5,m.colour],[1,m.dark]]),m.dark);
    path(c,[[0,y],[-8,12],[-3,14]]);
    fill(c,m.bright);
  }else if(id==="heart"){
    c.beginPath();c.moveTo(0,21);
    c.bezierCurveTo(-35,-5,-16,-31,0,-13);
    c.bezierCurveTo(16,-31,35,-5,0,21);
    fill(c,m.body,m.dark);
  }else if(id==="flower"){
    for(const p of ring(6,13))disc(c,8,m.dome,m.dark,...p);
    disc(c,7,m.bright,m.dark);
  }else if(id==="cross"){
    path(c,[[-6,-22],[6,-22],[6,-8],[17,-8],[17,3],[6,3],[6,22],[-6,22],[-6,3],[-17,3],[-17,-8],[-6,-8]]);
    fill(c,m.body,m.dark);
  }else{
    disc(c,21,id==="dome"?m.dome:m.body,m.dark);
    if(id==="flat")disc(c,18,m.colour,m.bright);
    if(id==="rivet"){
      disc(c,13,m.dome,m.dark);
      disc(c,5,m.dark,m.bright);
    }
    if(["pearl","opal","tinted"].includes(id))pearl(c,18,id==="tinted"?accent:id==="opal"?"#f9c7d7":"#f0e6d3",id==="opal");
    if(["stone","crystal","gem","framed","halo"].includes(id)){
      jewel(c,id==="stone"?8:id==="gem"?6:12,id==="halo"?12:id==="framed"?14:18,accent);
      if(id==="halo")for(const p of ring(12,17))pearl(c,4,"#ede0c9",false,...p);
      if(id==="framed")for(const p of ring(4,14))disc(c,2,m.bright,m.dark,...p);
    }
    if(id==="engraved"){
      for(let i=0;i<12;i++){
        path(c,[[0,-5],[-3,-12],[0,-18],[3,-12]]);
        fill(c,m.dark,m.bright,.55);
        c.rotate(tau/12);
      }
      disc(c,5,m.dome,m.dark);
    }
  }
  if(m.antique){
    // Darken only the detail, preserving the transparent silhouette.
    c.globalCompositeOperation="source-atop";
    for(let i=0;i<70;i++)disc(c,.3+i%3*.17,i%2?"#301c0f66":"#fff2",null,...vertex(i,27,(i*7)%23));
  }
  c.restore();
}

// Keep neighbouring centres one spacing unit apart, including the closing
// segment on a ring. An open arc may not sweep past the last free position.
export function studLayout(count,spacing,mode="straight",sweep=120){
  if(count===1)return [[0,0,0]];
  const limit=tau*(count-1)/count;
  const angle=mode==="circle"?tau:mode==="curve"?Math.max(-limit,Math.min(limit,sweep*Math.PI/180)):0;
  const step=angle/(mode==="circle"?count:count-1);
  if(Math.abs(step)<1e-6)return Array.from({length:count},(_,i)=>[0,i*spacing,0]);
  const radius=spacing/(2*Math.sin(step/2));
  return Array.from({length:count},(_,i)=>{
    const a=mode==="circle"?i*step-Math.PI/2:i*step-angle/2;
    return [radius*(Math.cos(a)-1),radius*Math.sin(a),a];
  });
}

export function paintStudRow(canvas,{stud,finish,colour,accent,count,spacing,size=42,mode, sweep,align,maxEdge=3840}){
  const points=studLayout(count,spacing,mode,sweep);
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const left=Math.min(...xs)-48,top=Math.min(...ys)-52;
  const width=Math.ceil(Math.max(...xs)+48-left),height=Math.ceil(Math.max(...ys)+52-top);
  const ratio=Math.min(2,Math.min(3840,maxEdge)/Math.max(width,height),Math.sqrt(3000000/(width*height)));
  canvas.width=Math.ceil(width*ratio);
  canvas.height=Math.ceil(height*ratio);
  const c=canvas.getContext("2d");
  c.scale(ratio,ratio);
  c.translate(-left,-top);
  const surface=metal(c,finish,colour);
  for(const [x,y,a] of points){
    c.save();
    c.translate(x,y);
    if(align)c.rotate(a);
    c.scale(size/42,size/42);
    drawStud(c,stud.id,surface,accent);
    c.restore();
  }
}

export const studBrushes=studs.map(({id,name})=>({
  id:"stud-"+id,name,group:"Trims",size:22,spacing:1,pitch:1.65,opacity:1,
  color:id==="engraved"?"#a67d3c":"#d8a347",studFinish:id==="engraved"?"Antique gold":"Polished gold",
  studAccent:id==="tinted"?"#df8bb2":id==="gem"?"#21865e":"#9bd3ef",align:true
}));

// Cache individual transparent stamps. Besides keeping long strokes cheap,
// this confines antique patina to the stud, never the underlying fabric.
const stamps=new Map();
export function paintStudPath(ctx,points,settings,width,pitch,repeatAlong){
  const id=settings.id.slice(5);
  const validHex=v=>typeof v==="string"&&/^#[0-9a-f]{6}$/i.test(v);
  const colour=validHex(settings.color)?settings.color:"#d8a347";
  const accent=validHex(settings.studAccent)?settings.studAccent:"#9bd3ef";
  const finish=studFinishes.find(([name])=>name===settings.studFinish)?.[0]||"Custom";
  const key=[id,colour,accent,finish].join("/");
  let tile=stamps.get(key);
  if(!tile){
    tile=typeof document!=="undefined"?document.createElement("canvas"):new ctx.canvas.constructor(144,144);
    tile.width=tile.height=144;
    const c=tile.getContext("2d");
    c.translate(72,72);
    c.scale(2,2);
    drawStud(c,id,metal(c,finish,colour),accent);
    if(stamps.size>=24)stamps.delete(stamps.keys().next().value);
    stamps.set(key,tile);
  }
  const span=width*72/42;
  repeatAlong(points,pitch,(x,y,a)=>{
    ctx.save();
    ctx.translate(x,y);
    if(settings.align&&points.length>2)ctx.rotate(a-Math.PI/2);
    ctx.drawImage(tile,-span/2,-span/2,span,span);
    ctx.restore();
  });
}
