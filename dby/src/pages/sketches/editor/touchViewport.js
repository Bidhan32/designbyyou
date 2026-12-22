// Gesture updates are absolute. Publish only the latest one per display frame,
// flushing before a change of fingers so the next anchor uses the final zoom.
export function createViewportQueue(apply) {
  let frame = null;
  let latest = null;
  function cancel() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    latest = null;
  }
  function flush() {
    const viewport = latest;
    cancel();
    if (viewport) apply(viewport);
  }
  function schedule(viewport) {
    latest = viewport;
    if (frame === null) frame = requestAnimationFrame(flush);
  }
  return { schedule, flush, cancel };
}

export function touchViewport(anchor, center, zoom) {
  return { zoom, x: center.x - anchor.x * zoom, y: center.y - anchor.y * zoom };
}
