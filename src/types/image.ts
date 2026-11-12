import { FigureSize } from "./figure";
import { Color } from "./misc";
import { XLSXFigureSize } from "./xlsx";

/** Path2D (CanvasPath) methods usable to draw a shape of an icon */
type IconShapeMethod = "rect" | "roundRect" | "arc" | "ellipse";

type IconShape = {
  [K in IconShapeMethod]: { type: K; args: Parameters<Path2D[K]>; fillColor: Color };
}[IconShapeMethod];

type IconPath = { type: "path"; path: string; fillColor: Color };

export type IconDrawing = IconPath | IconShape;

export type ImageSVG = {
  name: string;
  width: number;
  height: number;
  paths: IconDrawing[];
};

export interface Image {
  path: string;
  size: FigureSize;
  mimetype?: string;
}

export interface ExcelImage {
  imageSrc: string;
  size: XLSXFigureSize;
  mimetype?: string;
}

export const AllowedImageMimeTypes = [
  "image/avif",
  "image/bmp",
  "image/gif",
  "image/vnd.microsoft.icon",
  "image/jpeg",
  "image/png",
  "image/tiff",
  "image/webp",
] as const;
