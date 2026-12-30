import {isCustomFabric} from "./CustomFabric.js";
import {textiles} from "./TextileBrush.js";
import {normalFinish} from "./FabricFinish.js";

const presets=new Map(textiles.map(item=>[item.id,item]));
export function fabricMaterial(value){
  if(isCustomFabric(value?.id))return {id:value.id,name:fabricName(value)};
  const preset=presets.get(value?.id);
  if(!preset)return null;
  const color=typeof value.color==="string"&&/^#[0-9a-f]{6}$/i.test(value.color)?value.color:preset.color;
  const finish=normalFinish(value.finish);
  return {id:preset.id,color,...(finish&&{finish})};
}
export const fabricName=value=>isCustomFabric(value?.id)
  ? (typeof value.name==="string"&&value.name.trim().slice(0,32))||"Uploaded fabric"
  : presets.get(value?.id)?.name;
