import {draftStorage} from "./localDrafts.js";

// A prefixed key keeps comparison images outside the recovery-draft index.
export function comparisonKey(user,projectId){
  if(!user?.id || !["creator","designer"].includes(user.role) || !/^[1-9]\d*$/.test(String(projectId)))return null;
  return "comparison:"+JSON.stringify([user.role,String(user.id),String(projectId)]);
}

function encode(image){
  return new Promise((resolve,reject)=>image.toBlob(blob=>{
    if(blob)resolve(blob);
    else reject(new Error("Unable to encode snapshot"));
  },"image/png"));
}

async function decode(blob){
  const url=URL.createObjectURL(blob);
  try{
    const image=new Image();
    image.src=url;
    await image.decode();
    return image;
  }finally{URL.revokeObjectURL(url);}
}

export function createComparisonStorage(storage=draftStorage,readImage=decode){
  const writes=new Map();
  // Queue encoding as well as storage so a late PNG can't undo Clear.
  function queue(key,action){
    const task=(writes.get(key) || Promise.resolve()).then(action);
    const settled=task.catch(()=>{}).finally(()=>{
      if(writes.get(key)===settled)writes.delete(key);
    });
    writes.set(key,settled);
    return task;
  }
  return {
    save(key,{image,width,height,background}){
      if(!key)return Promise.resolve();
      return queue(key,async()=>{
        const blob=await encode(image);
        await storage.put({key,blob,width,height,background});
      });
    },
    clear(key){
      return key?queue(key,()=>storage.remove(key)):Promise.resolve();
    },
    async load(key){
      if(!key)return null;
      await writes.get(key);
      const row=await storage.get(key);
      if(!row)return null;
      const {blob,width,height,background}=row;
      if(row.key!==key || blob?.type!=="image/png" || !(width>0 && height>0))throw Error("Invalid snapshot");
      return {image:await readImage(blob),width,height,background};
    },
  };
}

export const comparisonStorage=createComparisonStorage();
