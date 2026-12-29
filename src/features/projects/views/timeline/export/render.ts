"use client";

/**
 * Turns the pages of `lib/timeline-export.ts` into pixels, a PDF or a PowerPoint file, all in the
 * browser. Fonts are the ones PDF has built in and
 * their Office twins (Arial / Helvetica, Times, Courier: same widths), so the preview matches every format.
 * The PDF and PowerPoint libraries are loaded only when a file is made.
 */
import type { ExportFont, ExportPage, Shape } from "../../../lib/timeline-export";

const FONT: Record<ExportFont, { css: string; office: string }> = {
  sans: { css: 'Arial, "Helvetica Neue", Helvetica, "Liberation Sans", sans-serif', office: "Arial" },
  serif: { css: '"Times New Roman", Times, "Liberation Serif", serif', office: "Times New Roman" },
  mono: { css: '"Courier New", Courier, "Liberation Mono", monospace', office: "Courier New" },
};

let probe: CanvasRenderingContext2D | null = null;
function context(): CanvasRenderingContext2D {
  probe ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  return probe;
}

const font = (size: number, bold: boolean, face: ExportFont) => `${bold ? "bold " : ""}${size}px ${FONT[face].css}`;

export function measureText(text: string, size: number, bold: boolean, face: ExportFont): number {
  const ctx = context();
  ctx.font = font(size, bold, face);
  return ctx.measureText(text).width;
}

const hexes = new Map<string, string>();
/** Any CSS colour (oklch included) as "#rrggbb". */
export function toHex(color: string): string {
  let hex = hexes.get(color);
  if (!hex) {
    const ctx = context();
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    hex = `#${[r!, g!, b!].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
    hexes.set(color, hex);
  }
  return hex;
}

// ── Canvas (preview and PNG) ─────────────────────────────────────────────────

export function paint(canvas: HTMLCanvasElement, page: ExportPage, scale: number) {
  canvas.width = Math.round(page.w * scale);
  canvas.height = Math.round(page.h * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = page.bg;
  ctx.fillRect(0, 0, page.w, page.h);
  ctx.textBaseline = "alphabetic";
  for (const s of page.shapes) {
    switch (s.t) {
      case "rect":
        ctx.beginPath();
        ctx.roundRect(s.x, s.y, s.w, s.h, s.r);
        ctx.fillStyle = s.fill;
        ctx.fill();
        if (s.stroke) {
          ctx.strokeStyle = s.stroke;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        break;
      case "line":
        ctx.beginPath();
        ctx.moveTo(s.x1, s.y1);
        ctx.lineTo(s.x2, s.y2);
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.w;
        ctx.stroke();
        break;
      case "text":
        ctx.font = font(s.size, s.bold, page.font);
        ctx.fillStyle = s.color;
        ctx.textAlign = s.align;
        ctx.fillText(s.text, s.x, s.y + s.size * BASELINE);
        break;
      case "diamond":
      case "head": {
        const points = outline(s);
        ctx.beginPath();
        points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
        ctx.closePath();
        ctx.fillStyle = s.t === "diamond" ? s.fill : s.color;
        ctx.fill();
        if (s.t === "diamond") {
          ctx.strokeStyle = s.stroke;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }
    }
  }
}

/** From the middle of a line of text down to its baseline, in font sizes. */
const BASELINE = 0.35;

function outline(s: Extract<Shape, { t: "diamond" | "head" }>): [number, number][] {
  if (s.t === "diamond") return [[s.x, s.y - s.r], [s.x + s.r, s.y], [s.x, s.y + s.r], [s.x - s.r, s.y]];
  return [[s.x, s.y], [s.x - s.size, s.y - s.size * 0.6], [s.x - s.size, s.y + s.size * 0.6]];
}

const toBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("canvas"))), "image/png"));

/** Browsers refuse canvases beyond about 16,000 px a side; a very tall plan gets fewer pixels per unit. */
const MAX_SIDE = 16_000;

export async function toPng(page: ExportPage): Promise<Blob> {
  const canvas = document.createElement("canvas");
  paint(canvas, page, Math.min(3, MAX_SIDE / Math.max(page.w, page.h)));
  return toBlob(canvas);
}

// ── PDF ──────────────────────────────────────────────────────────────────────

/** A4 landscape is 842 pt wide; pages come in at 1280 units. */
const A4_WIDTH = 841.89;

export async function toPdf(pages: ExportPage[], title: string): Promise<Blob> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  // All pages share a style, and so a font.
  const [plainFace, boldFace] = {
    sans: [StandardFonts.Helvetica, StandardFonts.HelveticaBold],
    serif: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold],
    mono: [StandardFonts.Courier, StandardFonts.CourierBold],
  }[pages[0]?.font ?? "sans"] as [string, string];
  const regular = await doc.embedFont(plainFace);
  const bold = await doc.embedFont(boldFace);
  const ink = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
  };
  const known = new Set(regular.getCharacterSet());
  const writable = (text: string) => [...text].every((c) => known.has(c.codePointAt(0)!));

  for (const page of pages) {
    const k = A4_WIDTH / page.w;
    const out = doc.addPage([A4_WIDTH, page.h * k]);
    // The built-in PDF fonts only know Western letters. A page with others (or emoji) becomes a sharp
    // picture instead of losing them.
    if (!page.shapes.every((s) => s.t !== "text" || writable(s.text))) {
      const image = await doc.embedPng(await (await toPng(page)).arrayBuffer());
      out.drawImage(image, { x: 0, y: 0, width: A4_WIDTH, height: page.h * k });
      continue;
    }
    const Y = (y: number) => (page.h - y) * k;
    out.drawRectangle({ x: 0, y: 0, width: A4_WIDTH, height: page.h * k, color: ink(page.bg) });
    // Paths are given in page units from the top left corner, like the shapes.
    const path = (d: string, fill: string, stroke?: string, width = 1) =>
      out.drawSvgPath(d, { x: 0, y: page.h * k, scale: k, color: ink(fill), ...(stroke && { borderColor: ink(stroke), borderWidth: width }) });
    for (const s of page.shapes) {
      if (s.t === "rect") path(roundRect(s.x, s.y, s.w, s.h, s.r), s.fill, s.stroke);
      else if (s.t === "line") {
        out.drawLine({
          start: { x: s.x1 * k, y: Y(s.y1) },
          end: { x: s.x2 * k, y: Y(s.y2) },
          thickness: s.w * k,
          color: ink(s.color),
        });
      } else if (s.t === "text") {
        const face = s.bold ? bold : regular;
        const w = face.widthOfTextAtSize(s.text, s.size);
        const x = s.align === "left" ? s.x : s.align === "right" ? s.x - w : s.x - w / 2;
        out.drawText(s.text, { x: x * k, y: Y(s.y + s.size * BASELINE), size: s.size * k, font: face, color: ink(s.color) });
      } else {
        const d = outline(s).map(([x, y], i) => `${i === 0 ? "M" : "L"}${x} ${y}`).join(" ");
        path(`${d} Z`, s.t === "diamond" ? s.fill : s.color, s.t === "diamond" ? s.stroke : undefined, 1.5);
      }
    }
  }
  return new Blob([(await doc.save()) as BlobPart], { type: "application/pdf" });
}

function roundRect(x: number, y: number, w: number, h: number, r: number): string {
  if (r <= 0) return `M${x} ${y} h${w} v${h} h${-w} Z`;
  const c = r * 0.5523; // circle by Bézier curves
  const q = (a: number, b: number, e: number, f: number, g: number, i: number) => `c${a} ${b} ${e} ${f} ${g} ${i}`;
  return [
    `M${x + r} ${y} h${w - 2 * r}`,
    q(c, 0, r, r - c, r, r),
    `v${h - 2 * r}`,
    q(0, c, -(r - c), r, -r, r),
    `h${-(w - 2 * r)}`,
    q(-c, 0, -r, -(r - c), -r, -r),
    `v${-(h - 2 * r)}`,
    q(0, -c, r - c, -r, r, -r),
    "Z",
  ].join(" ");
}

// ── PowerPoint ───────────────────────────────────────────────────────────────

/** Slides are 13.33 × 7.5 in for 1280 × 720 units. */
const PER_INCH = 96;

/** Real, editable shapes and text boxes, one slide per page. */
export async function toPptx(pages: ExportPage[], title: string): Promise<Blob> {
  const { default: PptxGenJS } = await import("pptxgenjs");
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = title;
  const inch = (v: number) => v / PER_INCH;
  const hex = (c: string) => c.slice(1).toUpperCase();
  for (const page of pages) {
    const slide = pptx.addSlide();
    slide.background = { color: hex(page.bg) };
    for (const s of page.shapes) {
      switch (s.t) {
        case "rect":
          slide.addShape(s.r > 0 ? "roundRect" : "rect", {
            x: inch(s.x),
            y: inch(s.y),
            w: inch(s.w),
            h: inch(s.h),
            fill: { color: hex(s.fill) },
            ...(s.r > 0 && { rectRadius: inch(s.r) }),
            ...(s.stroke && { line: { color: hex(s.stroke), width: 0.75 } }),
            ...(s.name && { objectName: s.name, altText: s.name }),
          });
          break;
        case "line":
          slide.addShape("line", {
            x: inch(Math.min(s.x1, s.x2)),
            y: inch(Math.min(s.y1, s.y2)),
            w: inch(Math.abs(s.x2 - s.x1)),
            h: inch(Math.abs(s.y2 - s.y1)),
            line: { color: hex(s.color), width: s.w * 0.75 },
          });
          break;
        case "text": {
          // A little slack: PowerPoint's own metrics differ by a hair and must not wrap the line.
          const w = s.w + 8;
          const x = s.align === "left" ? s.x : s.align === "right" ? s.x - w : s.x - w / 2;
          slide.addText(s.text, {
            x: inch(x),
            y: inch(s.y - s.size * 0.8),
            w: inch(w),
            h: inch(s.size * 1.6),
            fontFace: FONT[page.font].office,
            fontSize: Math.round(s.size * 0.75 * 10) / 10,
            bold: s.bold,
            color: hex(s.color),
            align: s.align,
            valign: "middle",
            margin: 0,
            wrap: false,
          });
          break;
        }
        case "diamond":
          slide.addShape("diamond", {
            x: inch(s.x - s.r),
            y: inch(s.y - s.r),
            w: inch(s.r * 2),
            h: inch(s.r * 2),
            fill: { color: hex(s.fill) },
            line: { color: hex(s.stroke), width: 1 },
          });
          break;
        case "head": {
          // A triangle points up; a quarter turn around its middle makes it point right.
          const [long, wide] = [s.size, s.size * 1.2];
          slide.addShape("triangle", {
            x: inch(s.x - long / 2 - wide / 2),
            y: inch(s.y - long / 2),
            w: inch(wide),
            h: inch(long),
            rotate: 90,
            fill: { color: hex(s.color) },
          });
        }
      }
    }
  }
  return (await pptx.write({ outputType: "blob" })) as Blob;
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
