"use client";

import { useState } from "react";
import { getSyncedFamilyId } from "@/lib/familySync/syncEngine";
import { archiveReceipt, type ScannedReceipt } from "@/components/simple/data";
import { formatFriendlyDate } from "@/components/simple/format";
import { Original } from "@/components/simple/ReceiptView";
import { findPhotosWithoutReceipt, removeReceiptPhotos, type LostPhoto } from "@/components/simple/receiptPhotos";
import { tripOn, useTrips } from "@/components/simple/trips";
import { Sheet } from "@/components/simple/ui";

/** Photos kept in the family's store whose receipt is not in the list (deleted, or never finished saving). */
export default function LostPhotos({ receipts }: { receipts: ScannedReceipt[] }) {
  const { trips } = useTrips();
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<LostPhoto[] | "failed" | null>(null);
  const [note, setNote] = useState("");

  async function search() {
    setOpen(true);
    setFound(null);
    setNote("");
    const familyId = getSyncedFamilyId();
    try {
      setFound(familyId ? await findPhotosWithoutReceipt(familyId, receipts.map((receipt) => receipt.id)) : []);
    } catch {
      setFound("failed");
    }
  }
  const drop = (id: string) => setFound((current) => (Array.isArray(current) ? current.filter((item) => item.id !== id) : current));

  function restore(photo: LostPhoto) {
    const trip = tripOn(trips, photo.date);
    if (!archiveReceipt({ id: photo.id, merchant: "קבלה ששוחזרה", date: photo.date, total: 0, items: [], photos: photo.paths, ...(trip ? { tripId: trip.id } : {}) })) {
      setNote("השמירה נכשלה. נסו שוב.");
      return;
    }
    drop(photo.id);
    setNote(`הקבלה חזרה ל״הקבלות שלנו״${trip ? ` ולטיול ${trip.name}` : ""}. פותחים אותה כדי להשלים שם וסכום.`);
  }

  async function erase(photo: LostPhoto) {
    if (!window.confirm("למחוק את הצילום לתמיד?")) return;
    try {
      await removeReceiptPhotos(photo.paths);
      drop(photo.id);
      setNote("הצילום נמחק.");
    } catch {
      setNote("המחיקה נכשלה. בדקו את החיבור ונסו שוב.");
    }
  }

  return (
    <>
      <button type="button" className="s-text-button s-center" onClick={() => void search()}>
        חסרה קבלה? חיפוש צילומים שנשמרו
      </button>
      <Sheet open={open} title="צילומים בלי קבלה" onClose={() => setOpen(false)}>
        {open && (
          <div className="s-form">
            {note && <p className="s-detail" role="status">{note}</p>}
            {found === null && <p className="s-calm" role="status">מחפשים…</p>}
            {found === "failed" && <p className="s-detail" role="alert">לא הצלחנו לחפש. בדקו את החיבור לאינטרנט ונסו שוב.</p>}
            {Array.isArray(found) && (
              <p className="s-hint">
                {found.length ? "אלה צילומים שהקבלה שלהם נמחקה, או שהשמירה שלה לא הושלמה. אפשר להחזיר אותם לרשימה." : "אין צילומים נוספים. כל מה שנשמר מופיע ברשימת הקבלות."}
              </p>
            )}
            {Array.isArray(found) &&
              found.map((photo) => (
                <section key={photo.id} className="td-box" aria-label={`צילום מ${formatFriendlyDate(photo.date)}`}>
                  <p className="s-label">צולם: {formatFriendlyDate(photo.date)}</p>
                  {photo.paths.map((path, index) => (
                    <Original key={path} path={path} index={index} count={photo.paths.length} />
                  ))}
                  <button type="button" className="s-primary" onClick={() => restore(photo)}>להחזיר לקבלות</button>
                  <button type="button" className="s-text-button s-text-danger" onClick={() => void erase(photo)}>מחיקת הצילום</button>
                </section>
              ))}
          </div>
        )}
      </Sheet>
    </>
  );
}
