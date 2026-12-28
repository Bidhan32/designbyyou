import { useRef } from "react";

// Explicit navigation only. Finishing a job must not move a creator who is typing.
export default function useToolPanels() {
  const inputs = useRef(null);
  const result = useRef(null);
  function jump(ref) {
    const panel = ref.current;
    if (!panel) return;
    panel.focus({preventScroll:true});
    panel.scrollIntoView?.({block:"start", behavior:"instant"});
  }
  function openSaved() {
    if (window.matchMedia?.("(max-width: 63.99rem)").matches) {
      window.requestAnimationFrame(() => jump(result));
    }
  }
  return {inputs, result, openSaved, showResult:()=>jump(result), showInputs:()=>jump(inputs)};
}
