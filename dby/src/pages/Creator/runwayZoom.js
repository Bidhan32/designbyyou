const clamp = (value, limit) => Math.max(-limit, Math.min(value, limit));

// Keep each incremental gesture, but read layout and publish the result once per frame.
export function createZoomQueue(element, initial, publish) {
  let current = initial;
  let frame = null;
  const moves = [];
  function flush() {
    frame = null;
    const rect = element.getBoundingClientRect();
    let {scale, x, y} = current;
    for (const [factor, dx, dy, cx, cy] of moves) {
      const next = Math.max(1, Math.min(4, scale * factor));
      const ratio = next / scale;
      const ox = cx == null ? 0 : cx - rect.left - rect.width / 2;
      const oy = cy == null ? 0 : cy - rect.top - rect.height / 2;
      x = clamp(x * ratio + ox * (1 - ratio) + dx, rect.width * (next - 1) / 2);
      y = clamp(y * ratio + oy * (1 - ratio) + dy, rect.height * (next - 1) / 2);
      scale = next;
    }
    moves.length = 0;
    if (scale !== current.scale || x !== current.x || y !== current.y) {
      current = {scale, x, y};
      publish(current);
    }
  }
  function cancel() {
    if (frame !== null) window.cancelAnimationFrame(frame);
    frame = null;
    moves.length = 0;
  }
  return {
    move(factor, dx = 0, dy = 0, cx, cy) {
      moves.push([factor, dx, dy, cx, cy]);
      if (frame === null) frame = window.requestAnimationFrame(flush);
    },
    reset() {
      cancel();
      current = initial;
      publish(initial);
    },
    cancel,
  };
}
