import API from "../../api/axios";
import {bookingPreview} from "../../components/bookingReference";
import {convertHandoff} from "../../components/toolHandoff";

export const endpoint="/creators/technical-packs";
export const extraViews=["Front flat","Back flat","Detail"];
export function references(images,flats,look){
  return {...images,...flats,"Campaign reference":look?.src};
}
export async function snapshot(pack,figures){
  const images=[];
  const entries=Object.entries(figures).filter(([,src])=>src);
  // Leave room in the booking request for notes and an extra uploaded reference.
  const budget=Math.min(350000,Math.floor(1350000/entries.length));
  for(const [label,url] of entries){
    try{
      images.push({label,src:await bookingPreview(url,budget)});
    }catch{throw new Error("Could not prepare "+label+". Reopen the design or replace that image and retry.");}
  }
  return {tool:"Technical pack",pack:{...pack,verified:!!pack.verified},images};
}
export async function propose(action,images){
  const form=new FormData();
  for(const key of ["Front","Back"]){
    if(images[key])form.append(key.toLowerCase(),await convertHandoff(images[key]),key+".png");
  }
  const {data}=await API.post(endpoint+"/ai/"+action,form,{timeout:150000});
  if(data.suggestions){
    const {sections,...specs}=data.suggestions;
    return {specs,sections};
  }
  if(!data.url)throw new Error("The drawings were unavailable.");
  const sheet=new Image();
  sheet.crossOrigin="anonymous";
  sheet.src=data.url;
  await sheet.decode();
  const {suggestCut,cropDrawings}=await import("./drawingCrop");
  const canvas=document.createElement("canvas");
  canvas.width=240;canvas.height=160;
  const ctx=canvas.getContext("2d");
  ctx.drawImage(sheet,0,0,240,160);
  const cut=suggestCut(ctx.getImageData(0,0,240,160).data,240,160);
  return {sheet,...cut,drawings:cropDrawings(sheet,cut.percent)};
}
