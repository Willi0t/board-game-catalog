// Fade the visible image's edges into the blurred backdrop, a few pixels wide.
function edgeFade(vertical: boolean, edge: number, length: number) {
  const fade = Math.min(6, length / 4);
  return `linear-gradient(to ${vertical ? 'bottom' : 'right'}, transparent ${edge}px, #000 ${edge + fade}px, #000 ${edge + length - fade}px, transparent ${edge + length}px)`;
}

// object-fit: contain centres the visible image inside its element's box.
// Start the fade at that visible edge, not at the edge of the letterboxing.
export function getBannerMask(
  boxWidth: number,
  boxHeight: number,
  imageWidth: number,
  imageHeight: number,
): string | undefined {
  if (Math.min(boxWidth, boxHeight, imageWidth, imageHeight) <= 0)
    return undefined;
  const scale = Math.min(boxWidth / imageWidth, boxHeight / imageHeight);
  const width = imageWidth * scale;
  const height = imageHeight * scale;
  const vertical = boxHeight - height > 1;
  const horizontal = boxWidth - width > 1;
  if (!vertical && !horizontal) return undefined;
  const edge = vertical ? (boxHeight - height) / 2 : (boxWidth - width) / 2;
  return edgeFade(vertical, edge, vertical ? height : width);
}

/**
 * The largest box of the given aspect ratio that fits the banner, for an image
 * cropped to that ratio, and the same edge fade relative to that box.
 */
export function getBannerCrop(
  boxWidth: number,
  boxHeight: number,
  aspect: number,
): { width: number; height: number; mask?: string } | undefined {
  if (Math.min(boxWidth, boxHeight, aspect) <= 0) return undefined;
  const height = Math.min(boxHeight, boxWidth / aspect);
  const width = height * aspect;
  const vertical = boxHeight - height > 1;
  const horizontal = boxWidth - width > 1;
  return {
    width,
    height,
    ...(vertical || horizontal
      ? { mask: edgeFade(vertical, 0, vertical ? height : width) }
      : {}),
  };
}
