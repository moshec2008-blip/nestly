// The lobby page as a picture (A4, 150 dpi): opens on any phone and prints anywhere.
import type { Books } from "@/lib/vaad/model";
import { money, noticeContent, type NoticeOptions } from "@/lib/vaad/texts";

const W = 1240;
const H = 1754;
const EDGE = 110;

export function drawNotice(canvas: HTMLCanvasElement, books: Books, month: string, options: NoticeOptions, late = month) {
  const page = noticeContent(books, month, options, late);
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const family = getComputedStyle(document.body).fontFamily || "Arial, sans-serif";
  ctx.direction = "rtl";
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#1f2340";
  ctx.lineWidth = 6;
  ctx.strokeRect(50, 50, W - 100, H - 100);

  const write = (text: string, y: number, size: number, options: { bold?: boolean; align?: "right" | "left" | "center"; x?: number; width?: number } = {}) => {
    const { bold = false, align = "center", x = W / 2, width = W - EDGE * 2 } = options;
    ctx.fillStyle = "#15171c";
    ctx.textAlign = align;
    let px = size;
    do ctx.font = `${bold ? 800 : 500} ${px}px ${family}`;
    while (ctx.measureText(text).width > width && (px -= 2) > 18);
    ctx.fillText(text, x, y);
  };
  const wrap = (text: string, size: number) => {
    ctx.font = `500 ${size}px ${family}`;
    const lines = [""];
    for (const word of text.split(" ")) {
      const next = `${lines.at(-1)} ${word}`.trim();
      if (ctx.measureText(next).width > W - EDGE * 2) lines.push(word);
      else lines[lines.length - 1] = next;
    }
    return lines;
  };

  write(books.building.name, 140, 40);
  write(page.title, 230, 76, { bold: true });
  write(page.month, 300, 42);

  let y = 440;
  if (!page.count) {
    write("כל הדיירים שילמו.", 520, 72, { bold: true });
    write("תודה רבה!", 610, 56);
    y = 760;
  } else if (options.names) {
    const step = Math.min(66, 860 / page.rows.length);
    const size = Math.min(38, step * 0.6);
    for (const row of page.rows) {
      write(`דירה ${row.num}, ${row.name}`, y, size, { bold: true, align: "right", x: W - EDGE, width: 480 });
      write(row.span, y, size * 0.85, { align: "center", x: W / 2 - 60, width: 290 });
      write(money(row.amount), y, size, { bold: true, align: "left", x: EDGE, width: 220 });
      ctx.fillStyle = "#d8d5cc";
      ctx.fillRect(EDGE, y + step * 0.32, W - EDGE * 2, 2);
      y += step;
    }
    y += 50;
  } else {
    write("תשלומי ועד שטרם הוסדרו", 500, 52);
    write(money(page.sum), 640, 130, { bold: true });
    write(page.count === 1 ? "מדירה אחת" : `מ־${page.count} דירות`, 720, 46);
    y = 860;
  }
  for (const line of page.lines) {
    for (const part of wrap(line, 40)) {
      write(part, y, 40);
      y += 58;
    }
  }
}
