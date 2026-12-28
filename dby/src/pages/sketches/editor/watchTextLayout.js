// Konva transforms do not resize the DOM container. Track the whole ancestor
// chain, including nested groups, and batch transform and DOM updates together.
export function watchTextLayout(node, container, measure) {
  let frame = null;
  function queue() {
    if (frame !== null) return;
    frame = window.requestAnimationFrame(() => {
      frame = null;
      measure();
    });
  }
  const events = "x y width height scaleX scaleY offsetX offsetY rotation skewX skewY"
    .split(" ").map(attr => attr + "Change").join(" ") + " transform dragmove";
  const ancestors = [];
  for (let target = node; target; target = target.getParent?.()) {
    target.on?.(events, queue);
    ancestors.push(target);
  }
  const observer = window.ResizeObserver ? new window.ResizeObserver(queue) : null;
  observer?.observe(container);
  const stageContainer = node.getStage?.()?.container?.();
  if (stageContainer && stageContainer !== container) observer?.observe(stageContainer);
  window.addEventListener("resize", queue);
  window.addEventListener("scroll", queue, true);
  window.visualViewport?.addEventListener("resize", queue);
  window.visualViewport?.addEventListener("scroll", queue);
  queue();
  return () => {
    observer?.disconnect();
    for (const target of ancestors) target.off?.(events, queue);
    window.removeEventListener("resize", queue);
    window.removeEventListener("scroll", queue, true);
    window.visualViewport?.removeEventListener("resize", queue);
    window.visualViewport?.removeEventListener("scroll", queue);
    if (frame !== null) window.cancelAnimationFrame(frame);
  };
}
