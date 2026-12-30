// All coordinates are normalized to the brush diameter. The local x-axis follows the seam.
export const coutureTrims = [
  ["ruffle","Single ruffle",50,.48,"#c57086","Folds"],
  ["tiers","Layered ruffle",62,.46,"#94639c","Folds"],
  ["gather","Gathered seam",44,.26,"#b88663","Folds"],
  ["accordion","Accordion pleats",56,.35,"#587789","Folds"],
  ["boxfold","Box pleats",58,.65,"#95624c","Folds"],
  ["scallop","Scalloped lace",40,.75,"#e2bd94","Borders"],
  ["garden","Embroidered vine",36,.86,"#967b43","Borders"],
  ["fringe","Silk fringe",46,.18,"#be9045","Borders"],
  ["piping","Raised piping",10,.6,"#99664e","Borders"],
  ["strap","Stitched belt",40,.6,"#814d37","Belts"],
  ["beltloop","Belt loops",40,2,"#456489","Belts"],
  ["hole","Belt holes",11,2.2,"#563426","Belts"],
  ["buckle","Frame buckle",50,2,"#c79c55","Belts"],
  ["eyelet","Eyelets",18,1.7,"#a5abb2","Hardware"],
  ["stud","Pyramid studs",22,1.35,"#bb9752","Hardware"],
  ["rivet","Domed rivets",16,1.65,"#ae7046","Hardware"],
  ["gem","Crystal chain",23,1.03,"#80adb9","Jewellery"],
  ["stones","Rhinestone border",26,.8,"#e5ddea","Jewellery"],
  ["strand","Pearl strand",24,1.55,"#fff2dd","Jewellery"],
];
const families=new Map(coutureTrims.map(([id,,,,,group])=>[id,group]));
export const coutureFamily=id=>families.get(id);
export const trimGroups=[...new Set(families.values())];

export function coutureStamp(c,id,color,span,i,line,oval,single) {
  const dark="#16101a88", shine="#ffffffb0", h=span/2;
  function shape(d,fill,stroke=dark,width=.02) {
    c.beginPath();
    c.moveTo(d[0],d[1]);
    for(let j=2;j<d.length;j+=2)c.lineTo(d[j],d[j+1]);
    c.closePath();
    if(fill){c.fillStyle=fill;c.fill();}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}
  }
  function satin(dir=1) {
    const g=c.createLinearGradient(-h*dir,0,h*dir,0);
    for(const [t,v] of [[0,"#201820"],[.14,color],[.39,"#fff8e6"],[.56,color],[1,"#44323c"]])g.addColorStop(t,v);
    return g;
  }
  function bead(x,y,r) {
    const g=c.createRadialGradient(x-r*.35,y-r*.4,0,x,y,r);
    g.addColorStop(0,"white");g.addColorStop(.64,color);g.addColorStop(1,"#534957");
    oval(x,y,r,r,g,dark,.022);
  }
  if(["ruffle","tiers","gather"].includes(id)){
    function flounce(y,height) {
      c.beginPath();c.moveTo(-h,y);c.lineTo(h,y);
      c.bezierCurveTo(h*.5,y+height*.28,h*1.25,y+height*.72,h*1.1,y+height);
      c.quadraticCurveTo(0,y+height+.12,-h*1.1,y+height);
      c.quadraticCurveTo(-h*.45,y+height*.45,-h,y);
      c.fillStyle=satin(i%2?-1:1);c.fill();c.strokeStyle=dark;c.lineWidth=.014;c.stroke();
      line(0,y, h*.19,y+height*.46,dark,.02);
    }
    flounce(-.36,id==="gather"?.59:.76);
    if(id==="tiers")flounce(-.43,.47);
    line(-h,-.36,h,-.36,color,.06);
  } else if(id==="accordion" || id==="boxfold"){
    const fold=id==="boxfold"?h*.58:0;
    shape([-h,-.44,h,-.44,h,.44,-h,.44],color);
    shape([-h,-.44,-fold,-.44,-fold,.44,-h,.44],dark);
    line(fold,-.44,fold,.44,shine,.035);
    line(-h,-.44,h,-.44,dark,.03);
  } else if(id==="scallop"){
    line(-h,-.28,h,-.28,color,.08);
    for(const r of [.97,.68]){
      c.beginPath();c.ellipse(0,-.28,h*r,.62*r,0,0,Math.PI);
      c.strokeStyle=color;c.lineWidth=.05;c.stroke();
    }
    for(let k=0;k<=6;k++)oval(h*Math.cos(k*Math.PI/6),-.28+.62*Math.sin(k*Math.PI/6),.045,.045,color,dark,.01);
    oval(0,-.09,.09,.12,null,color,.035);
  } else if(id==="garden"){
    line(-h,0,h,0,color,.05);
    for(let k=0;k<6;k++){c.rotate(Math.PI/3);oval(0,.17,.08,.16,color,dark,.018);line(0,.08,0,.23,shine,.018);}
    oval(0,0,.09,.09,"#edca76",dark,.02);
  } else if(id==="fringe"){
    line(-h,-.4,h,-.4,color,.1);
    for(const x of [-h*.65,0,h*.65]){
      line(x,-.36,x+.04,.39+.06*Math.sin(i*2+x),color,.046);
      line(x,-.36,x+.04,.37,shine,.011);
    }
  } else if(id==="piping" || id==="strap"){
    if(single){line(-h,0,h,0,dark,1);line(-h,0,h,0,color,.91);}
    if(id==="piping")line(-h,-.17,h,-.17,shine,.14);
    else for(const y of [-.34,.34])line(-h*.72,y,h*.72,y,"#ffe5b5",.033);
  } else if(id==="beltloop"){
    shape([-.17,-.5,.17,-.5,.17,.5,-.17,.5],color);
    for(const x of [-.11,.11])line(x,-.46,x,.46,shine,.025);
  } else if(id==="buckle"){
    shape([-.5,-.38,.5,-.38,.5,.38,-.5,.38],null,satin(),.11);
    line(-.5,0,.15,0,color,.09);line(-.5,-.02,.15,-.02,shine,.025);
  } else if(id==="hole" || id==="eyelet"){
    oval(0,0,.38,.38,"#211a21",id==="eyelet"?satin():color,.19);
    oval(0,0,.27,.27,null,shine,.03);
  } else if(id==="rivet" || id==="strand"){
    if(id==="strand"){line(-h,0,h,0,"#b2843c",.08);bead(-h,0,.17);}
    bead(0,0,.45);
  } else {
    if(id!=="stud")line(-h,0,h,0,"#998477",.17);
    if(id==="stones"){bead(-h,.23,.15);bead(-h,-.23,.15);}
    const radius=id==="stones"?.29:.46;
    const count=id==="stud"?4:8;
    for(let k=0;k<count;k++){
      const angle=Math.PI*2/count;
      c.rotate(angle);
      shape([0,0,radius,0,radius*Math.cos(angle),radius*Math.sin(angle)],[color,"#fff8ef",color,"#615664"][k%4],dark,.012);
    }
  }
}
