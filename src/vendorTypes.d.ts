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
  interface PngFrame {
    rect: { x: number; y: number; width: number; height: number };
    delay: number;
    dispose: 0 | 1 | 2;
    blend: 0 | 1;
    data?: Uint8Array;
  }

  interface DecodedPng {
    width: number;
    height: number;
    data?: Uint8Array;
    frames: PngFrame[];
  }

  const UPNG: {
    decode(buffer: ArrayBuffer): DecodedPng;
    toRGBA8: {
      (png: DecodedPng): ArrayBuffer[];
      decodeImage(
        data: Uint8Array,
        width: number,
        height: number,
        png: DecodedPng,
      ): Uint8Array;
    };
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

declare module "*/vendor/gifuct-js.js" {
  type ColorTable = readonly (readonly [number, number, number])[];
  interface GifControl {
    delay: number;
    transparentColorIndex: number;
    extras: { transparentColorGiven: boolean; disposal: number };
  }
  interface GifBlock {
    gce?: GifControl;
    image?: {
      descriptor: {
        top: number;
        left: number;
        width: number;
        height: number;
        lct: { exists: boolean };
      };
      lct?: ColorTable;
    };
    text?: object;
  }

  export function parseGIF(buffer: ArrayBuffer): {
    lsd: { width: number; height: number; backgroundColorIndex: number };
    gct?: ColorTable;
    frames: GifBlock[];
  };

  export function decompressFrame(
    frame: GifBlock & { image: NonNullable<GifBlock["image"]> },
    globalColorTable: ColorTable | undefined,
    buildImagePatch: true,
  ): { patch: Uint8ClampedArray };
}
