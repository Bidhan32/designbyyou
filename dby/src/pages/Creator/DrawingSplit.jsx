import {useState} from "react";

import {cropDrawings} from "./drawingCrop";
export default function DrawingSplit({result,change}){
  const [cut,move]=useState(result.percent);
  if(!result.sheet)return null;
  return <div className="space-y-2 text-sm">
    <p>{result.uncertain?"No clear separation detected. ":""}Check that the divider sits between both drawings. Adjusting it costs no credits.</p>
    <div className="relative mx-auto max-w-sm">
      <img className="block w-full" src={result.sheet.src} alt="Original AI drawing sheet"/>
      <span style={{left:cut+"%"}} className="absolute inset-y-0 border-l-2 border-red-600"/>
    </div>
    <label>Front / back divider · {cut}%<input type="range" className="block w-full" min="15" max="85" value={cut} onChange={e=>move(Number(e.target.value))}/></label>
    <button type="button" className="min-h-11 underline" disabled={cut===result.percent}
      onClick={()=>change({...result,percent:cut,drawings:cropDrawings(result.sheet,cut)})}>Update drawing crops</button>
    {cut!==result.percent&&<p role="alert">Update the crops to use this divider. The preview below still uses {result.percent}%.</p>}
  </div>;
}
