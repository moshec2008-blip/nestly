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
  rejectDevice,
  requestAccess,
  revokeDevice,
  rotateFamilyKey,
  rotationPending,
  setupEncryption,
  subscribeE2EE,
  switchToEncryptedOnly,
  verifyFromThisDevice,
} from "@/lib/e2ee/familyKeys";
import { normalizeRecoveryCode } from "@/lib/e2ee/crypto";
import PrivacyAnswers from "@/components/simple/PrivacyAnswers";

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

/**
 * What is protected how, right now, for this family: drawn from the real encryption state, so it
 * never promises more than the server actually holds.
 */
function ProtectionSummary({ e2ee }: { e2ee: E2EEState }) {
  const phase = "row" in e2ee ? e2ee.row.phase : null;
  return (
    <div className="s-e2ee-summary">
      <p className="s-label">
        <Icon name="lock" size={14} />{" "}
        {phase === "done"
          ? "מוצפן מקצה לקצה"
          : phase === "switching"
            ? "המעבר להצפנה מלאה התחיל ולא הסתיים"
            : phase === "copying"
              ? "בתהליך הצפנה"
              : "לא מוצפן מקצה לקצה"}
      </p>
      <ul className="s-e2ee-status">
        <li>
          <b>מוצפן מקצה לקצה עכשיו: </b>
          {phase === "done"
            ? `${WHAT}. בשרת נשמר רק טקסט מוצפן, והמפתח נמצא רק במכשירים שאושרו.`
            : phase === "switching"
              ? "עוד לא. הנתונים כבר נשמרים מוצפנים, אבל חלק מהעותקים הקריאים עדיין בשרת."
              : phase === "copying"
                ? "עוד לא. יש בשרת עותק מוצפן, אבל גם העותק הקריא עדיין שם."
                : "שום דבר."}
        </li>
        <li>
          <b>מוגן בהרשאות בלבד: </b>
          {phase === "done" ? "קניות, משימות ותורים, תקציב, טיולים ושאר התחומים" : "כל הנתונים של המשפחה"}. רק בני המשפחה
          רואים אותם באפליקציה, אבל מי שמנהל את השרת יכול לקרוא אותם.
        </li>
        <li>
          <b>קריאה ב־AI: </b>
          סריקת קבלה וייבוא תדפיס נשלחים, רק כשבוחרים בכך, דרך השרת של Nestly ל־Google Gemini. הקריאה עצמה לא מוצפנת
          מקצה לקצה. תמיד אפשר להזין ידנית במקום.
        </li>
      </ul>
    </div>
  );
}

/**
 * One sentence on what happens to what the family saves after an AI reading — the real state,
 * phase by phase (shown under scan, statement and trip imports).
 */
export function savedProtectionNote(e2ee: E2EEState, ai = true): string {
  const phase = "row" in e2ee ? e2ee.row.phase : null;
  const reading = ai ? " הקריאה ב־AI עצמה לא מוצפנת מקצה לקצה." : "";
  if (phase === "done") return `${reading} מה שתשמרו יישמר מוצפן מקצה לקצה.`;
  if (phase === "switching")
    return `${reading} המעבר להצפנה מלאה עוד לא הסתיים: מה שתשמרו יישמר מוצפן, אבל חלק מהעותקים הקריאים הישנים עדיין בשרת.`;
  if (phase === "copying")
    return `${reading} ההצפנה בהפעלה: מה שתשמרו יישמר מוצפן, אבל גם עותק קריא שלו יישאר בשרת עד שהמעבר יסתיים.`;
  return " מה שתשמרו יישמר בשרת של Nestly ומוגן בהרשאות בלבד, בלי הצפנה מקצה לקצה.";
}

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
  demo = false,
}: {
  open: boolean;
  onClose: () => void;
  isOwner: boolean;
  myUserId: string | null;
  demo?: boolean;
}) {
  const e2ee = useE2EE();
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const [note, setNote] = useState("");
  const [code, setCode] = useState("");
  const [codeTyped, setCodeTyped] = useState("");
  const [recoveryInput, setRecoveryInput] = useState("");
  const [devices, setDevices] = useState<Device[]>([]);
  const [mine, setMine] = useState<string | null>(null);
  // A device was revoked but the family key was not changed yet.
  const [keyOwed, setKeyOwed] = useState(false);
  // Approving a waiting device: its code is shown first; the key moves only after "same code".
  const [confirming, setConfirming] = useState<{ device: Device; code: string } | null>(null);

  const ready = e2ee.kind === "ready";
  const pending = e2ee.kind === "pending";
  useEffect(() => {
    if (!open || (!ready && !pending)) return;
    let alive = true;
    void (async () => {
      const list = ready ? await listDevices() : [];
      const own = pending ? await myPairingCode() : null;
      if (!alive) return;
      setDevices(list);
      setMine(own);
      const owed = ready ? await rotationPending().catch(() => false) : false;
      if (alive) setKeyOwed(owed);
    })();
    return () => {
      alive = false;
    };
  }, [open, ready, pending, e2ee]);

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
          : message === "e2ee-state"
            ? "המצב של המכשיר השתנה בינתיים. סגרו ופתחו שוב את המסך."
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
    setConfirming(null);
    onClose();
  }

  const row = e2ee.kind === "ready" || e2ee.kind === "pending" || e2ee.kind === "no-device" ? e2ee.row : null;
  const deviceId = e2ee.kind === "ready" || e2ee.kind === "pending" ? e2ee.deviceId : null;

  return (
    <Sheet open={open} title="פרטיות והצפנה" onClose={close}>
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
            <PrivacyAnswers e2ee={e2ee} demo={demo} />
            <ProtectionSummary e2ee={e2ee} />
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
                {e2ee.kind === "pending" && mine && (
                  <p className="s-hint">
                    קוד ההתאמה של המכשיר הזה: <b dir="ltr" className="s-e2ee-pair">{mine}</b>
                    <br />
                    המכשיר שמאשר יציג קוד לפני שהוא נותן מפתח. אשרו שם רק אם מופיע בדיוק הקוד הזה.
                  </p>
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
                                ? "חלק לא הושלם. שום דבר לא אבד — אפשר ללחוץ שוב, וממשיכים מאיפה שעצרנו."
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

                {row.phase === "switching" &&
                  (isOwner ? (
                    <button
                      type="button"
                      className="s-primary"
                      disabled={Boolean(busy)}
                      onClick={() =>
                        void run("ממשיכים את המעבר…", async () => {
                          const report = await switchToEncryptedOnly((text) => setBusy(text));
                          await refreshE2EE();
                          done(
                            report.problems.length
                              ? "חלק לא הושלם. שום דבר לא אבד — אפשר ללחוץ שוב, וממשיכים מאיפה שעצרנו."
                              : `הושלם: בשרת נשאר רק תוכן מוצפן (${report.photos} צילומים קריאים נמחקו).`
                          );
                        })
                      }
                    >
                      להמשיך את המעבר להצפנה מלאה
                    </button>
                  ) : (
                    <p className="s-hint">מנהל המשפחה צריך להשלים את המעבר מהמכשיר שלו.</p>
                  ))}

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

                {keyOwed && (
                  <div className="s-e2ee-status" role="alert">
                    <p>
                      <strong>החלפת מפתח המשפחה עוד לא הושלמה.</strong> הגישה של המכשיר שבוטל הוסרה, אבל עד שהמפתח
                      יוחלף, מכשיר ששמר את המפתח הישן עלול לפתוח גם מה שנשמר מעכשיו.
                      {isOwner ? "" : " רק מנהל המשפחה יכול להשלים את ההחלפה."}
                    </p>
                    {isOwner && (
                      <button
                        type="button"
                        className="s-primary"
                        disabled={Boolean(busy)}
                        onClick={() =>
                          void run("מחליפים את מפתח המשפחה…", async () => {
                            await rotateFamilyKey();
                            await refreshE2EE();
                            setKeyOwed(await rotationPending().catch(() => false));
                            done("המפתח הוחלף ✓");
                          })
                        }
                      >
                        להשלים את החלפת המפתח
                      </button>
                    )}
                  </div>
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
                        </span>
                        {device.status === "pending" && confirming?.device.id !== device.id && (
                          <button
                            type="button"
                            className="s-secondary-button"
                            disabled={Boolean(busy)}
                            onClick={() =>
                              void run("מכינים את קוד ההתאמה…", async () => {
                                const pairing = await pairingCodeFor(device);
                                if (pairing) setConfirming({ device, code: pairing });
                              })
                            }
                          >
                            לאשר
                          </button>
                        )}
                        {confirming?.device.id === device.id && (
                          <div className="s-e2ee-confirm" role="group" aria-label="השוואת קוד התאמה">
                            <p className="s-detail">
                              במכשיר החדש צריך להופיע הקוד: <b dir="ltr" className="s-e2ee-pair">{confirming.code}</b>
                            </p>
                            <p className="s-hint">המפתח יועבר רק אחרי שתאשרו שהקוד זהה.</p>
                            <button
                              type="button"
                              className="s-primary"
                              disabled={Boolean(busy)}
                              onClick={() =>
                                void run("מאשרים…", async () => {
                                  await approveDevice(device);
                                  setConfirming(null);
                                  done("המכשיר אושר וקיבל את המפתח ✓");
                                  await refreshE2EE();
                                })
                              }
                            >
                              הקוד זהה — לאשר
                            </button>
                            <button
                              type="button"
                              className="s-secondary-button"
                              disabled={Boolean(busy)}
                              onClick={() =>
                                void run("לא מאשרים…", async () => {
                                  setConfirming(null);
                                  if (isOwner || device.user_id === myUserId) {
                                    await rejectDevice(device);
                                    setDevices((list) => list.filter((d) => d.id !== device.id));
                                    done("לא אושר, והבקשה בוטלה. המכשיר לא קיבל מפתח.");
                                  } else {
                                    done("לא אושר. המכשיר לא קיבל מפתח. מנהל המשפחה יכול לבטל את הבקשה.");
                                  }
                                })
                              }
                            >
                              הקוד שונה — לא לאשר
                            </button>
                          </div>
                        )}
                        {device.status === "active" && device.id !== deviceId && (isOwner || device.user_id === myUserId) && (
                          <button
                            type="button"
                            className="s-text-button s-menu-danger"
                            disabled={Boolean(busy)}
                            onClick={() => {
                              if (!window.confirm("לבטל את הגישה של המכשיר הזה? המשפחה תעבור למפתח חדש, והמכשיר לא יוכל לפתוח מידע חדש.")) return;
                              void run("מבטלים גישה ומחליפים מפתח…", async () => {
                                const { rotated } = await revokeDevice(device.id, isOwner);
                                setDevices((list) => list.map((d) => (d.id === device.id ? { ...d, status: "revoked" } : d)));
                                await refreshE2EE();
                                setKeyOwed(!rotated);
                                done(
                                  rotated
                                    ? "הגישה בוטלה והמפתח הוחלף ✓"
                                    : isOwner
                                      ? "הגישה בוטלה, אבל החלפת המפתח לא הצליחה. נסו שוב בכפתור למעלה."
                                      : "הגישה בוטלה. מנהל המשפחה צריך עוד להשלים את החלפת המפתח."
                                );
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
            </details>
          </>
        )}
      </div>
    </Sheet>
  );
}
