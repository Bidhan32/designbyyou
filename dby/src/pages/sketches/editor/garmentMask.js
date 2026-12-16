// Mask coordinates are fractions of the panel, independent of pixel density.
export function validOutline(points) {
  if (!Array.isArray(points) || points.length < 3 || points.length > 512) return false;
  if (!points.every(p => Array.isArray(p) && p.length === 2 &&
    p.every(n => Number.isFinite(n) && n >= 0 && n <= 1))) return false;
  const area = points.reduce((sum, [x, y], i) => {
    const [u, v] = points[(i + 1) % points.length];
    return sum + x * v - y * u;
  }, 0);
  return Math.abs(area) > 0.0001;
}

export function validPanelBox(box) {
  return box && [box.x, box.y, box.width, box.height].every(n => Number.isFinite(n) && Math.abs(n) <= 4096)
    && box.width > 0 && box.height > 0;
}

export function clipOutline(ctx, points, width, height) {
  if (!validOutline(points)) throw new Error("Draw a closed area before applying fabric.");
  ctx.beginPath();
  points.forEach(([x, y], i) => {
    if (!i) ctx.moveTo(x * width, y * height);
    else ctx.lineTo(x * width, y * height);
  });
  ctx.closePath();
  ctx.clip("evenodd");
}
