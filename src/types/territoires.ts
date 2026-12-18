/** A source as a territory page cites it: a label, and a link when one exists. */
export interface SourceRef {
  label: string;
  url: string | null;
}

/** Affine transform `[scale, translateX, translateY]` from projected units to a frame's viewBox. */
export type FrameTransform = readonly [scale: number, translateX: number, translateY: number];
