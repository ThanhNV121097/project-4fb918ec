/**
 * Smaller copies of a stylesheet's own background pictures, for the published
 * build (VITE_PICTURE_SIZES=1). This site draws every photograph as an <img>
 * through <Picture> and <ProductImage>, which carry their own srcset
 * (src/lib/sizes.ts), and no stylesheet rule names a picture, so there is
 * nothing to rewrite and the stylesheet goes out as it is.
 */
export function sizedBackgrounds(css: string): string {
  return css;
}
