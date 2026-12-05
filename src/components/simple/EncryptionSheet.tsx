"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Sheet } from "@/components/simple/ui";
import { Icon } from "@/components/simple/icons";
import { refreshE2EE } from "@/lib/familySync/syncEngine";
import {
  type E2EEState,
  approveDevice,
  copyToEncrypted,
  getE2EEState,
  listDevices,
  myPairingCode,
  pairingCodeFor,
  recoverWithCode,
  requestAccess,
  revokeDevice,
  setupEncryption,
  subscribeE2EE,
  switchToEncryptedOnly,
  verifyFromThisDevice,
} from "@/lib/e2ee/familyKeys";
import { normalizeRecoveryCode } from "@/lib/e2ee/crypto";

export function useE2EE(): E2EEState {
  return useSyncExternalStore(
    (listener) => {
      const stop = subscribeE2EE(listener);
      return () => void stop();
    },
    getE2EEState,
    () => ({ kind: "off" }) as E2EEState
  );
}

type Device = Awaited<ReturnType<typeof listDevices>>[number];

const WHAT = "הוצאות והכנסות (כולל תנועות שיובאו מתדפיסים), פרטי הקבלות וצילומי הקבלות";

/** A small line on screen when this device cannot open the family's encrypted money data yet. */
export function EncryptionNotice({ onOpen }: { onOpen: () => void }) {
  const e2ee = useE2EE();
  if (e2ee.kind !== "no-device" && e2ee.kind !== "pending") return null;
  return (
    <button type="button" className="s-e2ee-notice" onClick={onOpen}>
      <Icon name="lock" size={16} /> הכספים של המשפחה מוצפנים. המכשיר הזה עוד לא קיבל מפתח — לפתיחה
    </button>
  );
}

export default function EncryptionSheet({
  open,
  onClose,
  isOwner,
  myUserId,
}: {
  open: boolean;
  onClose: () => void;
  isOwner: boolean;
  myUserId: string | null;
}) {
  const e2ee = useE2EE();
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const [note, setNote] = useState("");
  const [code, setCode] = useState("");
  const [codeTyped, setCodeTyped] = useState("");
  const [recoveryInput, setRecoveryInput] = useState("");
  const [devices, setDevices] = useState<Device[]>([]);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [mine, setMine] = useState<string | null>(null);

  const ready = e2ee.kind === "ready";
  useEffect(() => {
    if (!open || !ready) return;
    let alive = true;
    void (async () => {
      const list = await listDevices();
      const pairs: Record<string, string> = {};
      for (const device of list) {
        if (device.status !== "revoked") pairs[device.id] = (await pairingCodeFor(device)) ?? "";
      }
      const own = await myPairingCode();
      if (!alive) return;
      setDevices(list);
      setCodes(pairs);
      setMine(own);
    })();
    return () => {
      alive = false;
    };
  }, [open, ready, e2ee]);

  async function run(label: string, task: () => Promise<unknown>) {
    setBusy(label);
    setProblem("");
    try {
      await task();
    } catch (error) {
      const message = (error as Error)?.message ?? "";
      setProblem(
        message === "e2ee-bad-code"
          ? "קוד השחזור לא מתאים. בדקו אותו ונסו שוב."
          : message === "e2ee-same-device"
            ? "את הבדיקה צריך לעשות ממכשיר אחר, לא מזה שהפעיל את ההצפנה."
            : "זה לא הצליח. בדקו את החיבור ונסו שוב — שום דבר לא נמחק."
      );
    } finally {
      setBusy("");
    }
  }

  const done = (text: string) => setNote(text);

  function close() {
    setProblem("");
    setNote("");
    setCode("");
    setCodeTyped("");
    setRecoveryInput("");
    onClose();
  }

  const row = e2ee.kind === "ready" || e2ee.kind === "pending" || e2ee.kind === "no-device" ? e2ee.row : null;
  const deviceId = e2ee.kind === "ready" || e2ee.kind === "pending" ? e2ee.deviceId : null;

  return (
    <Sheet open={open} title="הצפנה מקצה לקצה" onClose={close}>
      <div className="s-form">
        {busy && (
          <p className="s-hint" role="status">
            {busy}
          </p>
        )}
        {problem && (
          <p className="s-detail" role="alert">
            {problem}
          </p>
        )}
        {note && (
          <p className="s-hint" role="status">
            {note}
          </p>
        )}

        {/* ---- recovery code, shown once after setup ---- */}
        {code ? (
          <>
            <p className="s-label">קוד השחזור של המשפחה</p>
            <p className="s-e2ee-code" dir="ltr">
              {code}
            </p>
            <p className="s-detail">
              שמרו אותו במקום בטוח מחוץ לאפליקציה (למשל על דף בכספת). רק איתו אפשר לפתוח את הכספים אם כל
              המכשירים אבדו. לא נוכל לשחזר אותו בשבילכם — הוא לא נשמר אצלנו.
            </p>
            <label className="s-field">
              <span className="s-label">כדי לוודא ששמרתם: הקלידו את 4 התווים האחרונים</span>
              <input className="s-input" dir="ltr" value={codeTyped} onChange={(event) => setCodeTyped(event.target.value)} />
            </label>
            <button
              type="button"
              className="s-primary"
              disabled={codeTyped.trim().toUpperCase() !== code.slice(-4) || Boolean(busy)}
              onClick={() =>
                void run("מצפינים עותק של הנתונים…", async () => {
                  const report = await copyToEncrypted((text) => setBusy(text));
                  setCode("");
                  done(
                    `נשמר עותק מוצפן (${report.keys} סוגי נתונים, ${report.photos} צילומים${report.problems.length ? `, ${report.problems.length} לא הצליחו — אפשר להמשיך אחר כך` : ""}). העותקים הקריאים עדיין קיימים. ` +
                      "השלב הבא: לפתוח את Nestly במכשיר נוסף, לאשר אותו כאן, ושם ללחוץ ״בדיקת פתיחה״."
                  );
                })
              }
            >
              שמרתי — להמשיך
            </button>
          </>
        ) : (
          <>
            {e2ee.kind === "available" && (
              <>
                <p className="s-detail">
                  ההצפנה נעשית במכשיר, לפני שהנתונים נשלחים. בשרת נשמר רק טקסט מוצפן, והמפתח נשאר במכשירים של
                  המשפחה — גם מי שמנהל את השרת לא יכול לקרוא.
                </p>
                <p className="s-hint">בשלב ראשון: {WHAT}.</p>
                {isOwner ? (
                  <button
                    type="button"
                    className="s-primary"
                    disabled={Boolean(busy)}
                    onClick={() => void run("יוצרים מפתח למשפחה…", async () => setCode(await setupEncryption()))}
                  >
                    להפעיל הצפנה
                  </button>
                ) : (
                  <p className="s-hint">מנהל המשפחה יכול להפעיל את ההצפנה.</p>
                )}
              </>
            )}

            {(e2ee.kind === "no-device" || e2ee.kind === "pending") && (
              <>
                <p className="s-detail">
                  {e2ee.kind === "pending"
                    ? "המכשיר ממתין לאישור. במכשיר אחר של המשפחה שכבר פתוח: תפריט ← הצפנה ← לאשר את המכשיר הזה."
                    : "הכספים של המשפחה מוצפנים, והמכשיר הזה עוד לא קיבל את המפתח."}
                </p>
                {e2ee.kind === "no-device" && (
                  <button
                    type="button"
                    className="s-primary"
                    disabled={Boolean(busy)}
                    onClick={() => void run("שולחים בקשה…", requestAccess)}
                  >
                    לבקש אישור ממכשיר אחר
                  </button>
                )}
                {e2ee.kind === "pending" && (
                  <button type="button" className="s-secondary-button" disabled={Boolean(busy)} onClick={() => void run("בודקים…", refreshE2EE)}>
                    לבדוק שוב
                  </button>
                )}
                <label className="s-field">
                  <span className="s-label">או: קוד השחזור של המשפחה</span>
                  <input
                    className="s-input"
                    dir="ltr"
                    autoComplete="off"
                    value={recoveryInput}
                    onChange={(event) => setRecoveryInput(event.target.value)}
                    placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
                  />
                </label>
                <button
                  type="button"
                  className="s-secondary-button"
                  disabled={!normalizeRecoveryCode(recoveryInput) || Boolean(busy)}
                  onClick={() =>
                    void run("פותחים עם קוד השחזור…", async () => {
                      await recoverWithCode(recoveryInput);
                      setRecoveryInput("");
                      await refreshE2EE();
                      done("המכשיר קיבל את המפתח ✓");
                    })
                  }
                >
                  לפתוח עם קוד השחזור
                </button>
              </>
            )}

            {e2ee.kind === "error" && <p className="s-detail">לא הצלחנו לבדוק את מצב ההצפנה. בדקו את החיבור.</p>}

            {ready && row && (
              <>
                <p className="s-label">
                  <Icon name="lock" size={14} />{" "}
                  {row.phase === "done" ? "מוצפן מקצה לקצה" : "במעבר להצפנה (העותקים הקריאים עוד קיימים)"}
                </p>
                <p className="s-hint">מוצפן: {WHAT}.</p>
                {mine && (
                  <p className="s-hint">
                    קוד ההתאמה של המכשיר הזה: <b dir="ltr">{mine}</b> — אחרי אישור, ודאו שמופיע אותו קוד גם במכשיר שאישר.
                  </p>
                )}

                {row.phase === "copying" && (
                  <>
                    {deviceId !== row.setup_device && !row.verified_at && (
                      <button
                        type="button"
                        className="s-primary"
                        disabled={Boolean(busy)}
                        onClick={() =>
                          void run("בודקים שהמכשיר הזה פותח הכול…", async () => {
                            const report = await verifyFromThisDevice((text) => setBusy(text));
                            done(
                              report.problems.length
                                ? `חלק לא נפתח (${report.problems.length}). שום דבר לא נמחק; אפשר לנסות שוב.`
                                : `הבדיקה עברה: ${report.keys} סוגי נתונים ו־${report.photos} צילומים נפתחו כאן ותואמים ✓`
                            );
                          })
                        }
                      >
                        בדיקת פתיחה מהמכשיר הזה
                      </button>
                    )}
                    {deviceId === row.setup_device && !row.verified_at && (
                      <p className="s-hint">
                        לפני שמוחקים את העותקים הקריאים: פתחו את Nestly במכשיר נוסף, אשרו אותו כאן, ושם לחצו ״בדיקת פתיחה״.
                      </p>
                    )}
                    {isOwner && (
                      <button
                        type="button"
                        className="s-secondary-button"
                        disabled={Boolean(busy)}
                        onClick={() =>
                          void run("ממשיכים להצפין…", async () => {
                            const report = await copyToEncrypted((text) => setBusy(text));
                            done(`עודכן העותק המוצפן (${report.keys} סוגי נתונים, ${report.photos} צילומים חדשים).`);
                          })
                        }
                      >
                        להמשיך את ההעתקה המוצפנת
                      </button>
                    )}
                    {isOwner && row.verified_at && (
                      <button
                        type="button"
                        className="s-primary"
                        disabled={Boolean(busy)}
                        onClick={() => {
                          if (!window.confirm("מכשיר נוסף כבר פתח את הכול. למחוק עכשיו את העותקים הקריאים מהשרת?")) return;
                          void run("עוברים להצפנה מלאה…", async () => {
                            const report = await switchToEncryptedOnly((text) => setBusy(text));
                            await refreshE2EE();
                            done(
                              report.problems.length
                                ? "חלק לא הושלם. אפשר ללחוץ שוב — ממשיכים מאיפה שעצרנו."
                                : `הושלם: בשרת נשאר רק תוכן מוצפן (${report.photos} צילומים קריאים נמחקו).`
                            );
                          });
                        }}
                      >
                        מעבר להצפנה מלאה
                      </button>
                    )}
                  </>
                )}

                {row.phase === "done" && isOwner && (
                  <button
                    type="button"
                    className="s-secondary-button"
                    disabled={Boolean(busy)}
                    onClick={() => void run("משלימים…", async () => {
                      const report = await switchToEncryptedOnly((text) => setBusy(text));
                      done(report.problems.length ? "חלק לא הושלם, נסו שוב." : "הכול מוצפן ✓");
                    })}
                  >
                    לוודא שהכול מוצפן
                  </button>
                )}

                <p className="s-label">מכשירים</p>
                <ul className="s-e2ee-devices">
                  {devices
                    .filter((device) => device.status !== "revoked")
                    .map((device) => (
                      <li key={device.id}>
                        <span>
                          {device.label || "מכשיר"}
                          {device.id === deviceId ? " · המכשיר הזה" : device.user_id === myUserId ? " · שלי" : ""}
                          {device.status === "pending" ? " · ממתין לאישור" : ""}
                          {device.status === "active" && codes[device.id] && (
                            <span className="s-hint" dir="ltr">
                              {" "}
                              ({codes[device.id]})
                            </span>
                          )}
                        </span>
                        {device.status === "pending" && (
                          <button
                            type="button"
                            className="s-secondary-button"
                            disabled={Boolean(busy)}
                            onClick={() =>
                              void run("מאשרים…", async () => {
                                const pairing = await approveDevice(device);
                                done(`אושר. ודאו שבמכשיר החדש מופיע הקוד ${pairing}. אם לא — בטלו את הגישה שלו.`);
                                await refreshE2EE();
                              })
                            }
                          >
                            לאשר
                          </button>
                        )}
                        {device.status === "active" && device.id !== deviceId && (isOwner || device.user_id === myUserId) && (
                          <button
                            type="button"
                            className="s-text-button s-menu-danger"
                            disabled={Boolean(busy)}
                            onClick={() => {
                              if (!window.confirm("לבטל את הגישה של המכשיר הזה? המשפחה תעבור למפתח חדש, והמכשיר לא יוכל לפתוח מידע חדש.")) return;
                              void run("מבטלים גישה ומחליפים מפתח…", async () => {
                                await revokeDevice(device.id);
                                await refreshE2EE();
                                done("הגישה בוטלה והמפתח הוחלף ✓");
                              });
                            }}
                          >
                            ביטול גישה
                          </button>
                        )}
                      </li>
                    ))}
                </ul>
              </>
            )}

            <details className="s-e2ee-more">
              <summary>מה זה אומר בפועל</summary>
              <p className="s-hint">
                מוגן: מה שנשמר בשרת — גם מנהל מסד הנתונים, גיבויים חדשים ודליפה של השרת רואים רק טקסט מוצפן.
              </p>
              <p className="s-hint">
                נשאר גלוי לתפעול: מי בני המשפחה, אילו מכשירים, מתי עודכן כל סוג מידע וגודלו בערך. שאר התחומים (קניות,
                משימות, תקציב וכו׳) עדיין לא מוצפנים.
              </p>
              <p className="s-hint">
                עדיין דורש אמון: הקוד של האפליקציה מגיע מהאתר בכל פתיחה. מי ששולט באתר יכול בתיאוריה לשנות אותו. בנוסף,
                במכשיר עצמו הנתונים פתוחים כדי שתוכלו לראות אותם.
              </p>
              <p className="s-hint">
                סריקת קבלה וייבוא תדפיס עם AI: הקובץ נשלח לקריאה אצל Google (Gemini) — רק כשאתם בוחרים בכך, ותמיד אפשר
                להזין ידנית. מה שנשמר אחר כך נשמר מוצפן.
              </p>
            </details>
          </>
        )}
      </div>
    </Sheet>
  );
}
