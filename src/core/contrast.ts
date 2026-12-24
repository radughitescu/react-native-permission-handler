const WHITE = 0xffffffff;
const BLACK = 0xff000000;

function luminance(color: number): number {
  const channel = (shift: number) => {
    const value = ((color >>> shift) & 0xff) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
}

export function contrast(first: number, second: number): number {
  const [darker = 0, lighter = 0] = [luminance(first), luminance(second)].sort((a, b) => a - b);
  return (lighter + 0.05) / (darker + 0.05);
}

export function readableOn(background: unknown): "#FFFFFF" | "#000000" {
  if (typeof background !== "number") return "#FFFFFF";
  return contrast(background, WHITE) >= contrast(background, BLACK) ? "#FFFFFF" : "#000000";
}
