"use client";

import { useEffect, useRef, useState, type DragEvent } from "react";
import { Icon } from "@/components/simple/icons";

type Target = "receipt" | "statement";

const EVENT = "nestly:dropped-files";

/** Spreadsheets can only be statements, wherever they are dropped. */
export function isSpreadsheet(file: File) {
  return /\.(xlsx|xls|csv)$/i.test(file.name);
}

function isSupported(file: File) {
  return isSpreadsheet(file) || file.type === "application/pdf" || file.type.startsWith("image/");
}

/** Listen for files dropped on one of the targets. Returns the unsubscribe function. */
export function onDroppedFiles(target: Target, handler: (files: File[]) => void) {
  function listener(event: Event) {
    const detail = (event as CustomEvent<{ target: Target; files: File[] }>).detail;
    if (detail.target === target) handler(detail.files);
  }
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}

function send(target: Target, files: File[]) {
  if (files.length) window.dispatchEvent(new CustomEvent(EVENT, { detail: { target, files } }));
}

function hasFiles(event: globalThis.DragEvent) {
  return Array.from(event.dataTransfer?.types ?? []).includes("Files");
}

/**
 * On a computer: drag receipts, statements, photos or Excel files anywhere on
 * the screen, and drop them on what they are.
 */
export default function FileDrop() {
  const [active, setActive] = useState(false);
  const [over, setOver] = useState<Target | null>(null);
  const [notice, setNotice] = useState("");
  const depth = useRef(0);

  useEffect(() => {
    function enter(event: globalThis.DragEvent) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth.current += 1;
      setActive(true);
    }
    function overWindow(event: globalThis.DragEvent) {
      if (!hasFiles(event)) return;
      // Without this the browser would open the file and leave the app.
      event.preventDefault();
    }
    function leave(event: globalThis.DragEvent) {
      if (!hasFiles(event)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) {
        setActive(false);
        setOver(null);
      }
    }
    function dropWindow(event: globalThis.DragEvent) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth.current = 0;
      setActive(false);
      setOver(null);
    }
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragover", overWindow);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", dropWindow);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragover", overWindow);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", dropWindow);
    };
  }, []);

  function drop(target: Target, event: DragEvent) {
    event.preventDefault();
    const files = Array.from(event.dataTransfer.files);
    const usable = files.filter(isSupported);
    const sheets = usable.filter(isSpreadsheet);
    const others = usable.filter((file) => !isSpreadsheet(file));
    if (target === "statement") {
      send("statement", usable);
    } else {
      send("statement", sheets);
      send("receipt", others);
    }
    setNotice(
      usable.length < files.length
        ? "חלק מהקבצים לא נתמכים. אפשר לגרור תמונות, PDF או קובצי Excel ו-CSV."
        : ""
    );
  }

  return (
    <>
      {notice && (
        <p className="s-warn" role="alert">
          {notice}
        </p>
      )}
      {active && (
        <div className="s-drop" aria-hidden="true">
          {(["receipt", "statement"] as const).map((target) => (
            <div
              key={target}
              className="s-drop-target"
              data-over={over === target ? "true" : undefined}
              onDragEnter={() => setOver(target)}
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = "copy";
                if (over !== target) setOver(target);
              }}
              onDrop={(event) => drop(target, event)}
            >
              <span className="s-drop-icon">
              <Icon name={target === "receipt" ? "camera" : "file"} size={34} />
            </span>
              <strong>{target === "receipt" ? "קבלה או חשבון" : "תדפיס בנק או אשראי"}</strong>
              <span>{target === "receipt" ? "תמונה או PDF" : "Excel, ‏CSV, ‏PDF או צילום מסך"}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
