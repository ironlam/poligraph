import { DEPARTMENT_OUTLINES } from "@/config/territoires-shapes";
import { projectInFrame } from "@/lib/territoires/shape-projection";

/** Position of a point (a commune) in a department's viewBox, or null without an outline. */
export function projectInDepartment(
  code: string,
  lon: number,
  lat: number
): [number, number] | null {
  const outline = Object.hasOwn(DEPARTMENT_OUTLINES, code) ? DEPARTMENT_OUTLINES[code] : undefined;
  return outline ? projectInFrame(outline.transform, lon, lat) : null;
}
