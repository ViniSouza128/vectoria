import { type Component } from "solid-js";

interface Props {
  /** Raw SVG markup. The root <svg> is expected to carry a `viewBox`
   *  so the layer scales correctly inside its container. */
  svg: string;
  class?: string;
  style?: Record<string, string>;
}

/**
 * Drop-in SVG renderer. Solid sets `innerHTML` directly; the SVG arrives
 * pre-built from `core::tracing::vectorize` so there's no per-element
 * reactive overhead. Embed inside a sized parent.
 */
export const VectorOverlay: Component<Props> = (props) => {
  return (
    <div
      class={`pointer-events-none ${props.class ?? ""}`}
      style={{
        position: "absolute",
        inset: "0",
        width: "100%",
        height: "100%",
        display: "grid",
        "place-items": "center",
        ...(props.style ?? {}),
      }}
      innerHTML={wrapForFit(props.svg)}
    />
  );
};

/** Force the inline svg to scale-to-fit by stripping width/height
 *  attributes (the viewBox stays). Keeps SegmentationOverlay/Bitmap
 *  alignment when both layers live in the same flex/grid cell. */
function wrapForFit(svg: string): string {
  const noW = svg.replace(/\swidth="[^"]*"/, "");
  const noH = noW.replace(/\sheight="[^"]*"/, "");
  return noH.replace(
    /<svg/,
    '<svg style="max-width:100%;max-height:100%;width:100%;height:100%"',
  );
}
