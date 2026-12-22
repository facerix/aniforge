declare module "*/vendor/gifenc.js" {
  type Pixels = Uint8Array<ArrayBuffer>;
  type ColorTable = readonly (readonly number[])[];
  type ColorFormat = "rgba4444";

  export function GIFEncoder(): {
    writeFrame(
      pixels: Pixels,
      width: number,
      height: number,
      options: {
        palette: ColorTable;
        delay: number;
        transparent: boolean;
        transparentIndex: number;
        first?: boolean;
      },
    ): void;
    finish(): void;
    bytes(): Pixels;
  };

  export function quantize(
    rgba: Pixels,
    colors: number,
    options: { format: ColorFormat; clearAlpha: boolean },
  ): ColorTable;
  export function applyPalette(
    rgba: Pixels,
    palette: ColorTable,
    format: ColorFormat,
  ): Pixels;
}

declare module "*/vendor/upng-js.js" {
  const UPNG: {
    encode(
      frames: ArrayBuffer[],
      width: number,
      height: number,
      colors: number,
      delays: number[],
    ): ArrayBuffer;
  };
  export default UPNG;
}
