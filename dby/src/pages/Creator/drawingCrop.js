export function suggestCut(pixels,width,height){
  const ink=new Array(width).fill(0);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=(y*width+x)*4;
    if(pixels[i+3]>100&&Math.min(pixels[i],pixels[i+1],pixels[i+2])<200)ink[x]++;
  }
  let cut=Math.floor(width/2),best=Infinity;
  for(let x=Math.floor(width*.32);x<width*.68;x++){
    const score=ink.slice(x-2,x+3).reduce((a,b)=>a+b,0)+Math.abs(x-width/2)*.05;
    if(score<best){best=score;cut=x;}
  }
  return {percent:Math.round(100*cut/width),uncertain:ink[cut]>0||
    !ink.slice(0,cut).some(v=>v>2)||!ink.slice(cut).some(v=>v>2)};
}
export function cropDrawings(sheet,percent){
  const canvas=document.createElement("canvas");
  const cut=Math.round(sheet.naturalWidth*percent/100);
  const drawings={};
  for(const [key,start,end] of [["Front flat",0,cut],["Back flat",cut,sheet.naturalWidth]]){
    canvas.width=end-start;canvas.height=sheet.naturalHeight;
    canvas.getContext("2d").drawImage(sheet,-start,0);
    drawings[key]=canvas.toDataURL("image/png");
  }
  return drawings;
}
