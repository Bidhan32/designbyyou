// Keep in sync with the separately deployed editor hardwareRules.js.
const accessoryIds=new Set(("wrap pump flat boot sandal loafer platform high western trainer "+
  "pendant strand drop hoop heart choker chandelier studgem beads cuff "+
  "bow rose butterfly buckle daisy leaf ribbon crown diamond star").split(" "));
for(const base of "wrap pump flat boot sandal loafer platform high western trainer".split(" ")){
  for(const profile of ["classic","slim","bold"]){
    for(const detail of ["plain","beads","cross","stripe","stud","band"]){
      if(profile!=="classic" || detail!=="plain")accessoryIds.add([base,profile,detail].join("-"));
    }
  }
}
const cost={button:1,snap:1,zip:24,seam:6,accessory:96};
const budget=2048;
function canPlaceHardware(items,kind) {
  return items.reduce((sum,item)=>sum+cost[item.kind],cost[kind])<=budget;
}

function normalizeDetail(item) {
  if(!item || typeof item.kind!=="string" || !Object.hasOwn(cost,item.kind) ||
     !Array.isArray(item.path) || !item.path.length || item.path.length>49 ||
     (["zip","seam"].includes(item.kind) && item.path.length<2))return null;
  const path=[];
  for(const p of item.path) {
    if(!p || typeof p.region!=="string" || !p.region.length || p.region.length>100 ||
       !Number.isSafeInteger(p.mesh) || p.mesh<0 ||
       !Array.isArray(p.vertices) || p.vertices.length!==3 ||
       !p.vertices.every(i=>Number.isSafeInteger(i)&&i>=0) ||
       !Array.isArray(p.weights) || p.weights.length!==3 ||
       !p.weights.every(v=>Number.isFinite(v)&&v>=-.001&&v<=1.001) ||
       Math.abs(p.weights.reduce((a,b)=>a+b,0)-1)>=.002)return null;
    path.push({region:p.region,mesh:p.mesh,vertices:p.vertices,weights:p.weights,flip:p.flip===true});
  }
  const size=Number.isFinite(item.size)?Math.max(.5,Math.min(2,item.size)):1;
  const open=Number.isFinite(item.open)?Math.max(0,Math.min(1,item.open)):0;
  const colour=typeof item.colour==="string" && /^#[a-f0-9]{6}$/i.test(item.colour)?item.colour:"#baa16a";
  if(item.kind==="accessory"){
    if(!accessoryIds.has(item.style) || path.length!==1)return null;
    const accent=typeof item.accent==="string" && /^#[a-f0-9]{6}$/i.test(item.accent)?item.accent:"#d4a65a";
    const angle=Number.isFinite(item.angle)?Math.max(-180,Math.min(180,item.angle)):0;
    return {kind:item.kind,style:item.style,size,colour,accent,mirror:item.mirror===true,angle,path};
  }
  return {kind:item.kind,size,open,colour,path};
}

function validHardware(items) {
  const result=[];
  if(!Array.isArray(items))return result;
  let remaining=budget;
  for(const item of items) {
    const detail=normalizeDetail(item);
    if(!detail)continue;
    remaining-=cost[detail.kind];
    if(remaining<0)break;
    result.push(detail);
  }
  return result;
}

function validateProjectHardware(project) {
  for(const object of Object.values(project.objects)) {
    const metadata=object?.metadata;
    const items=metadata?.hardware3D;
    if(items==null)continue;
    if(!Array.isArray(items)||items.length>budget)return false;
    const clean=validHardware(items);
    if(clean.length!==items.length)return false;
    metadata.hardware3D=clean;
  }
  return true;
}
module.exports={validHardware,validateProjectHardware,canPlaceHardware};
