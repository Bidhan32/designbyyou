// Repeat units divide the 192px tile. Draw neighbours wherever a motif
// extends outside its cell so adjoining brush strokes keep the same phase.
const tau = 2*Math.PI;
const size=192;

function repeat(c,step,draw) {
  for(let y=-1;y<=size/step;y++) for(let x=-1;x<=size/step;x++) {
    c.save();
    c.translate((x+.5)*step,(y+.5)*step);
    draw((x+y)&1,x,y);
    c.restore();
  }
}

function dot(c,x,y,r,ink) {
  c.fillStyle=ink;
  c.beginPath(); c.arc(x,y,r,0,tau); c.fill();
}

function net(c,color,step) {
  c.lineWidth=1.15;
  c.strokeStyle=color;
  c.beginPath();
  for(let y=-step;y<=size;y+=step) for(let x=-step;x<=size;x+=step) {
    c.moveTo(x,y); c.lineTo(x+step*.5,y+step*.25);
    c.lineTo(x+step*.5,y+step*.75); c.lineTo(x,y+step);
    c.moveTo(x+step*.5,y+step*.25); c.lineTo(x+step,y);
    c.moveTo(x+step*.5,y+step*.75); c.lineTo(x+step,y+step);
  }
  c.stroke();
}

function thread(c,color,width) {
  c.strokeStyle="#240f2244"; c.lineWidth=width+1.2; c.stroke();
  c.strokeStyle=color; c.lineWidth=width; c.stroke();
  c.strokeStyle="#fff8e88c"; c.lineWidth=width*.22; c.stroke();
}

function leaf(c,color,length,span) {
  c.beginPath(); c.moveTo(0,0);
  c.bezierCurveTo(-span,-length*.4,-span,-length*.75,0,-length);
  c.bezierCurveTo(span,-length*.75,span,-length*.4,0,0);
  thread(c,color,2);
  for(let i=1;i<length-1;i+=2) {
    const w=span*.72*Math.sin(Math.PI*i/length);
    c.beginPath(); c.moveTo(-w,-i); c.lineTo(w,-i-1.7);
    c.strokeStyle=i%4===1 ? color : "#fff8ed88"; c.lineWidth=1.65;c.stroke();
  }
}

function flowers(c,id,color) {
  const vine=id==="vine";
  c.lineCap="round";
  if(!vine) {
    c.globalAlpha=.32; net(c,color,12); c.globalAlpha=1;
  }
  repeat(c,96,(odd)=>{
    c.beginPath(); c.moveTo(0,0);
    c.bezierCurveTo(60,-14,35,101,96,96);
    thread(c,color,2.8);
    c.save(); c.translate(47,44); c.rotate(1.1);
    leaf(c,color,29,9); c.rotate(Math.PI); leaf(c,color,25,7); c.restore();
    c.save(); c.rotate(odd ? .45 : -.15);
    if(id==="rosette") {
      for(let row=0;row<3;row++) {
        const r=30-row*9, n=7-row*2;
        for(let i=0;i<n;i++){
          c.rotate(tau/n); c.beginPath(); c.moveTo(-r*.42,-r*.75);
          c.bezierCurveTo(-r*.3,-r*1.4,r*.76,-r*1.3,r*.53,-r*.52);
          thread(c,color,5-row*.65);
        }
        c.rotate(.55);
      }
    } else {
      const n=vine?5:8;
      for(let i=0;i<n;i++){
        c.rotate(tau/n);
        c.save(); c.translate(0,-5);
        leaf(c,color,vine?19:28,vine?8:9); c.restore();
        if(!vine) dot(c,0,-37,2.1,color);
      }
    }
    c.restore();
    dot(c,0,0,6,color); dot(c,-1,-2,2,"#fffce2");
    if(id==="bridal"){
      // An arc of pearl stitches follows each blossom.
      for(let i=0;i<12;i++){
        const t=i/12;
        dot(c,t*96,-134*t*(1-t),1.6,color);
      }
    }
  });
}

function jewels(c,id,color) {
  const pearl=id==="pearl-net", gem=id==="crystal", step=pearl?48:gem?32:16;
  if(pearl){c.globalAlpha=.55;net(c,color,24);c.globalAlpha=1;}
  repeat(c,step,(odd,x,y)=>{
    if(gem && odd) return;
    if(!gem && !pearl && (y&1)) c.translate(step/2,0);
    const r=pearl?7:gem?9:7.9;
    dot(c,.8,1.2,r+.6,"#14082266");
    const g=c.createRadialGradient(-r*.35,-r*.45,.2,0,0,r);
    g.addColorStop(0,"#fffef4");g.addColorStop(.55,color);
    g.addColorStop(.86,"#38242c");g.addColorStop(1,color);
    dot(c,0,0,r,g);
    if(!pearl){
      c.rotate(((x+2*y)&3)*.7);
      for(let i=0;i<8;i++){
        c.rotate(tau/8);c.beginPath();c.moveTo(0,0);
        c.lineTo(r,0);c.lineTo(.707*r,.707*r);c.closePath();
        c.fillStyle=["#fff9","#fff2","#170a2755",color][i%4];c.fill();
      }
      if(!gem){c.clearRect(-1,-1,2,2);return;}
    }
    dot(c,-2,-3,1.7,"#fff");
    if(gem) {
      c.fillStyle="#fff"; c.fillRect(-6,-4,8,1); c.fillRect(-2,-8,1,9);
    }
  });
}

export function coutureTile(c,id,color) {
  if(["bridal","rosette","vine"].includes(id)) return flowers(c,id,color);
  if(["sequin","pearl-net","crystal"].includes(id)) return jewels(c,id,color);
  if(id==="tulle") {c.globalAlpha=.62;net(c,color,16);return;}
  if(id==="glitter") {
    let seed=379;
    const random=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
    for(let i=0;i<520;i++){
      const x=random()*size,y=random()*size,r=.45+random()*1.8;
      for(const dx of [0,x<96?size:-size]) for(const dy of [0,y<96?size:-size]) {
        if(x+dx < -4 || y+dy < -4 || x+dx>196 || y+dy>196) continue;
        dot(c,x+dx,y+dy,r,color);
        dot(c,x+dx-r*.3,y+dy-r*.3,r*.54,"#fff9dfcc");
      }
    }
  }
}
