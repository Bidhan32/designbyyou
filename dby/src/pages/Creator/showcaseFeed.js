import { useEffect, useState } from "react";
import API from "../../api/axios";

export function mediaUrl(value) {
  if (!value) return "";
  if (value.startsWith("/") && !value.startsWith("//")) {
    return new URL(value, new URL(API.defaults.baseURL, window.location.origin)).href;
  }
  return value;
}

export function useFeed(path) {
  const [data, setData] = useState(null);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    API.get(path, {signal:controller.signal}).then(r=>{
      if (!controller.signal.aborted) setData(r.data.data);
    }).catch(()=>{});
    return () => controller.abort();
  }, [path]);
  return data;
}
