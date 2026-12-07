export function testPattern(pattern: RegExp, value: string): boolean {
  if (!pattern.global && !pattern.sticky) return pattern.test(value);
  const index = pattern.lastIndex;
  try {
    pattern.lastIndex = 0;
    return pattern.test(value);
  } finally {
    pattern.lastIndex = index;
  }
}
