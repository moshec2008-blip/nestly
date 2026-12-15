"use client";

import { useState } from "react";
import type { E2EEState } from "@/lib/e2ee/familyKeys";
import { countBackupDataEntries, createBackup, getBackupFileName } from "@/lib/dataBackup";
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

/** The top of the privacy sheet: three plain answers, and a backup the family can keep. */
export default function PrivacyAnswers({ e2ee, demo }: { e2ee: E2EEState; demo: boolean }) {
  const [backupNote, setBackupNote] = useState("");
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
          <button
            type="button"
            className="s-secondary-button"
            onClick={() =>
              setBackupNote(
                downloadBackup()
                  ? "הגיבוי ירד לטלפון. הקובץ לא מוצפן, לכן שמרו אותו במקום שרק אתם מגיעים אליו."
                  : "עוד אין מה לגבות."
              )
            }
          >
            הורדת גיבוי לטלפון
          </button>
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
