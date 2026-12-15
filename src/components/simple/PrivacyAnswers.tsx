"use client";

import { useRef, useState } from "react";
import type { E2EEState } from "@/lib/e2ee/familyKeys";
import {
  type NestlyBackup,
  countBackupDataEntries,
  createBackup,
  getBackupFileName,
  parseBackup,
  restoreBackup,
} from "@/lib/dataBackup";
import { privacyAnswers } from "@/components/simple/privacy";

function downloadBackup(): boolean {
  const backup = createBackup();
  if (countBackupDataEntries(backup) === 0) return false;
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = getBackupFileName();
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return true;
}

function backupDate(backup: NestlyBackup) {
  if (!backup.exportedAt) return "";
  const date = new Date(backup.exportedAt);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("he-IL");
}

/** The top of the privacy sheet: three plain answers, and a backup the family can keep and bring back. */
export default function PrivacyAnswers({ e2ee, demo }: { e2ee: E2EEState; demo: boolean }) {
  const [backupNote, setBackupNote] = useState("");
  const [pending, setPending] = useState<NestlyBackup | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function pickFile(file: File | undefined) {
    if (!file) return;
    const backup = parseBackup(await file.text());
    if (!backup || countBackupDataEntries(backup) === 0) {
      setPending(null);
      setBackupNote("הקובץ הזה לא נראה כמו גיבוי של Nestly. שום דבר לא השתנה.");
      return;
    }
    setBackupNote("");
    setPending(backup);
  }

  function confirmRestore() {
    if (!pending) return;
    // A safety copy of what is here now, so the restore itself can be undone.
    downloadBackup();
    const restored = restoreBackup(pending);
    setPending(null);
    if (restored === null) {
      setBackupNote("השחזור לא הצליח, ושום דבר לא השתנה. נסו שוב.");
      return;
    }
    setBackupNote("הגיבוי שוחזר. האפליקציה נטענת מחדש…");
    window.setTimeout(() => window.location.reload(), 1200);
  }

  return (
    <div className="s-privacy">
      {demo && <p className="s-hint">זו הדגמה עם משפחה בדויה. כך זה עובד כשמתחילים באמת:</p>}
      <dl className="s-privacy-list">
        {privacyAnswers(e2ee).map((item) => (
          <div key={item.question} className="s-privacy-item">
            <dt>{item.question}</dt>
            <dd>{item.answer}</dd>
          </div>
        ))}
      </dl>
      {!demo && (
        <>
          <div className="s-privacy-actions">
            <button
              type="button"
              className="s-secondary-button"
              onClick={() => {
                setPending(null);
                setBackupNote(
                  downloadBackup()
                    ? "הגיבוי ירד לטלפון. הקובץ לא מוצפן, לכן שמרו אותו במקום שרק אתם מגיעים אליו."
                    : "עוד אין מה לגבות."
                );
              }}
            >
              הורדת גיבוי לטלפון
            </button>
            <button type="button" className="s-secondary-button" onClick={() => fileInput.current?.click()}>
              שחזור מגיבוי
            </button>
          </div>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              void pickFile(file);
            }}
          />
          {pending && (
            <div className="s-privacy-confirm" role="alertdialog" aria-label="אישור שחזור">
              <p>
                <b>לשחזר את הגיבוי{backupDate(pending) ? ` מ־${backupDate(pending)}` : ""}?</b>
              </p>
              <p className="s-detail">
                המידע שבגיבוי יחליף את המידע שיש עכשיו, גם אצל שאר בני המשפחה. מה שנוסף אחרי הגיבוי יימחק. לפני
                השחזור יירד לטלפון גיבוי של המצב הנוכחי, כדי שאפשר יהיה לחזור אליו.
              </p>
              <div className="s-privacy-actions">
                <button type="button" className="s-primary" onClick={confirmRestore}>
                  כן, לשחזר
                </button>
                <button type="button" className="s-secondary-button" onClick={() => setPending(null)}>
                  ביטול
                </button>
              </div>
            </div>
          )}
          {backupNote && (
            <p className="s-hint" role="status">
              {backupNote}
            </p>
          )}
        </>
      )}
    </div>
  );
}
