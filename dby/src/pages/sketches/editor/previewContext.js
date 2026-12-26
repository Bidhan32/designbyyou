// Three restores its own WebGL resources. A demand-rendered scene still needs
// a fresh frame after the browser returns the context.
export function watchPreviewContext(canvas, invalidate, setPaused) {
  function lost(event) {
    event.preventDefault();
    setPaused(true);
  }
  function restored() {
    invalidate();
    setPaused(false);
  }
  canvas.addEventListener("webglcontextlost", lost);
  canvas.addEventListener("webglcontextrestored", restored);
  if (canvas.getContext("webgl2")?.isContextLost?.()) setPaused(true);
  return () => {
    canvas.removeEventListener("webglcontextlost", lost);
    canvas.removeEventListener("webglcontextrestored", restored);
  };
}
