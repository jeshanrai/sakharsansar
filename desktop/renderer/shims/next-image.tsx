/* eslint-disable @next/next/no-img-element -- this is the stand-in for next/image */
import type { CSSProperties, ImgHTMLAttributes } from "react";

/**
 * next/image without the optimiser: the dashboard only shows a local SVG
 * logo. `fill` keeps its meaning (cover the positioned parent); the
 * optimiser-only props are accepted and dropped.
 */
type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "width" | "height"> & {
  src: string | { src: string };
  alt: string;
  width?: number | string;
  height?: number | string;
  fill?: boolean;
  priority?: boolean;
  sizes?: string;
  quality?: number;
  placeholder?: string;
  blurDataURL?: string;
  unoptimized?: boolean;
};

export default function Image({
  src,
  alt,
  fill,
  priority,
  quality,
  placeholder,
  blurDataURL,
  unoptimized,
  style,
  ...rest
}: Props) {
  void priority;
  void quality;
  void placeholder;
  void blurDataURL;
  void unoptimized;
  const fillStyle: CSSProperties = fill
    ? { position: "absolute", inset: 0, width: "100%", height: "100%" }
    : {};
  return <img src={typeof src === "string" ? src : src.src} alt={alt} style={{ ...fillStyle, ...style }} {...rest} />;
}
