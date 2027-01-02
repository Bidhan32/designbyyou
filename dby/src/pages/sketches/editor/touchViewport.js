// Gesture updates are absolute. Publish only the latest one per display frame,
// flushing before a change of fingers so the next anchor uses the final zoom.
export function createFrameQueue(apply) {
  let frame = null;
  let latest = null;
  function cancel() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    latest = null;
  }
  function flush() {
    const value = latest;
    cancel();
    if (value!==null) apply(value);
  }
  function schedule(value) {
    latest = value;
    if (frame === null) frame = requestAnimationFrame(flush);
  }
  return { schedule, flush, cancel, pending: () => latest };
}

export const createViewportQueue=createFrameQueue;

export function touchViewport(anchor, center, zoom) {
  return { zoom, x: center.x - anchor.x * zoom, y: center.y - anchor.y * zoom };
}

// Accumulate every trackpad delta against the pending viewport, including a
// changing pointer anchor. Publishing only the final transform avoids jitter.
export function wheelViewport(view, anchor, event, zoomEnabled, min, max) {
  const dx = Number.isFinite(event.deltaX) ? event.deltaX : 0;
  const dy = Number.isFinite(event.deltaY) ? event.deltaY : 0;
  if (event.shiftKey || !zoomEnabled) {
    return { zoom:view.zoom, x:view.x-(event.shiftKey ? dy : dx), y:view.y-(event.shiftKey ? 0 : dy) };
  }
  const zoom = Math.max(min, Math.min(max, view.zoom * Math.exp(-Math.max(-240, Math.min(240, dy))*0.0018)));
  if (!Number.isFinite(anchor?.x) || !Number.isFinite(anchor?.y)) return { ...view, zoom };
  return touchViewport({ x:(anchor.x-view.x)/view.zoom, y:(anchor.y-view.y)/view.zoom }, anchor, zoom);
}
