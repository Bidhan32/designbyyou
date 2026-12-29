import {useEffect, useRef, useState} from "react";
import {useNavigate} from "react-router-dom";
import API from "../../api/axios";

// The server resolves the published design and its images. Never submit image URLs.
export default function useShowcaseEditor(designId) {
  const navigate=useNavigate();
  const pending=useRef(null);
  const [openingId,setOpeningId]=useState(null);
  const openingEditor=Boolean(designId && openingId===designId);
  const [editorError,setEditorError]=useState("");

  useEffect(()=>()=>{
    pending.current?.abort();
    pending.current=null;
  },[designId]);

  async function openEditor(ids=[]){
    if(!designId || pending.current)return;
    const controller=new AbortController();
    pending.current=controller;
    setOpeningId(designId);
    setEditorError("");
    try {
      const payload=ids.length>1?{image_ids:ids}:ids.length?{image_id:ids[0]}:{};
      const response=await API.post(
        "/creators/showcase/"+encodeURIComponent(designId)+"/open-in-editor",
        payload,{signal:controller.signal}
      );
      if(controller.signal.aborted)return;
      const record=response?.data?.data || {};
      const projectId=String(record.project_id || record.id || "");
      const returned=ids.length>1 ? record.source_image_ids : [record.source_image_id];
      if(ids.length && (!Array.isArray(returned) || returned.length!==ids.length ||
        !ids.every(id=>returned.includes(id)))){
        throw Error("Your image selection could not be confirmed. Refresh and try again.");
      }
      if(!/^[1-9]\d*$/.test(projectId))throw Error("The editor project is unavailable. Please try again.");
      navigate("/creator/fashion-editor/"+projectId);
    }catch(error){
      if(!controller.signal.aborted)setEditorError(error.response?.status===401
        ? "Please sign in again to customize this design."
        : error.response?.data?.message || error.message || "Could not open the design. Try again.");
    }finally{
      if(pending.current===controller){
        pending.current=null;
        setOpeningId(null);
      }
    }
  }
  return {openEditor,openingEditor,editorError,setEditorError};
}
