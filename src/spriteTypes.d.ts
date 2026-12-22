export type Palette = readonly [null, ...number[]];

export interface SpriteFrame {
  readonly delay: number;
  readonly pixels: readonly number[];
}

export interface Sprite {
  id: string;
  width: number;
  height: number;
  frameCount: number;
  palette: Palette;
  frames: SpriteFrame[];
}

export type SpriteSnapshot = Pick<
  Sprite,
  "width" | "height" | "palette" | "frames"
>;
export type DecodedSprite = Omit<Sprite, "id"> & { id?: string };
