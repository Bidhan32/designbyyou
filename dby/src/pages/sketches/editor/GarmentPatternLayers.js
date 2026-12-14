// The single-pattern field remains readable by older project data.
export function getPatternLayers(stack) {
  return Array.isArray(stack?.patterns) ? stack.patterns.filter(Boolean) : stack?.pattern ? [stack.pattern] : [];
}

export function withPatternLayers(stack, patterns) {
  return { ...stack, patterns, pattern: patterns.at(-1) || null };
}
