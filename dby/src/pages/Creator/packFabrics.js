export const swatches=Array.from({length:6},(_,i)=>"Swatch "+(i+1));
export const fabricFields={
  name:"Fabric name", placement:"Placement", composition:"Fibre composition", weight:"Weight (GSM)",
  thickness:"Thickness (mm)", stretch:"Stretch (%)", weave:"Weave / knit", code:"Colour reference",
  supplier:"Supplier / article", consumption:"Consumption per garment", care:"Care instructions"
};
export const blankFabric=()=>Object.fromEntries(Object.keys(fabricFields).map(k=>[k,""]));
export const colour=(placement="",hex="#354252")=>({placement,hex,name:"",code:""});
export const validHex=value=>typeof value==="string"&&/^#[0-9a-f]{6}$/i.test(value);
