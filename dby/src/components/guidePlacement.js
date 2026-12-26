const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));

export function guidePlacement(box,view,mini,topic){
  const {x,y,w,h,layoutHeight}=view;
  const width=Math.max(1,Math.min(w-16,mini?220:topic?340:370));
  const maxHeight=Math.max(1,h-16);
  const panel={width,maxHeight,left:x+w-width-8,top:y+8};
  if(!topic || !box)return {panel};
  const above=box.top-y,under=y+h-box.bottom;
  const below=under>above;
  const space=Math.max(above,under);
  const centre=(box.left+box.right)/2;
  const left=clamp(centre-width/2,x+8,x+w-width-8);
  if(space<195 && (box.left-x>=width+20 || x+w-box.right>=width+20)){
    const onLeft=box.left-x>=x+w-box.right;
    const available=onLeft?box.left-x:x+w-box.right;
    const pointer=!mini && h>=44 && available>=width+40;
    const gap=pointer?32:12;
    panel.left=onLeft?box.left-width-gap:box.right+gap;
    return {panel,side:onLeft?"left":"right",arrow:pointer?{
      left:onLeft?box.left-29:box.right+3,
      top:clamp((box.top+box.bottom)/2-13,y+4,y+h-30),
    }:null};
  }
  const arrow=!mini && w>=40 && space>=148;
  const gap=arrow?32:6;
  const room=space-gap-8;
  panel.left=left;
  if(room>=(mini?64:106)){
    panel.maxHeight=Math.min(maxHeight,room);
    if(below)panel.top=box.bottom+gap;
    else{
      delete panel.top;
      panel.bottom=layoutHeight-box.top+gap;
    }
  }else{
    // Full-height canvas. Leave the opposite edge accessible.
    panel.maxHeight=Math.min(maxHeight,Math.max(112,h*0.43));
    if(below){
      delete panel.top;
      panel.bottom=layoutHeight-y-h+8;
    }
  }
  return {panel,below,arrow:arrow?{left:clamp(centre-13,x+4,x+w-30),top:below?box.bottom+3:box.top-29}:null};
}
