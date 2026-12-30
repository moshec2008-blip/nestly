"use client";

import SyncBadge from "@/components/simple/SyncBadge";
import StartOver from "@/components/simple/StartOver";
import EncryptionSheet, { EncryptionNotice, useE2EE } from "@/components/simple/EncryptionSheet";
import PeekBanner from "@/components/simple/PeekBanner";
import { PEEK_SCOPE, exitPeek } from "@/lib/peekMode";
import { OPEN_PRIVACY_EVENT } from "@/components/simple/privacy";
import { AdminUsers, usePresence } from "@/components/simple/AdminUsers";
import Link from "next/link";
import AppLockSetting from "@/components/settings/AppLockSetting";
import { Icon } from "@/components/simple/icons";
import { Sheet } from "@/components/simple/ui";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useFamily } from "@/components/auth/AuthSessionProvider";
import { FeedbackInbox, FeedbackSheet, useIsAppAdmin, useUnreadReplies } from "@/components/simple/Feedback";
import NotificationsSheet from "@/components/simple/NotificationsSheet";
import QuickAdd, { SCAN_EVENT, type QuickAddKind, type Saved } from "@/components/simple/QuickAdd";
import SavedStrip from "@/components/simple/SavedStrip";
import GuideVideo, { GUIDE_TRY_KEY, GUIDE_VIDEO_READY, openGuide } from "@/components/simple/GuideVideo";
import ScanReceipt from "@/components/simple/ScanReceipt";
import Tour, { resetTours, type TourId } from "@/components/simple/Tour";
import Welcome, { shouldWelcome } from "@/components/simple/Welcome";
import SeasonPromo, { shouldShowPromo } from "@/components/simple/SeasonPromo";
import { LoanAutopay } from "@/components/simple/WealthCard";
import { FixedAutopay } from "@/components/simple/FixedCard";
import { signOutEverywhere } from "@/lib/supabase/client";

const TABS: Array<{ href: string; label: string; icon: ReactNode }> = [
  {
    href: "/",
    label: "בית",
    icon: (
      <path d="M4 10.5L12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z" />
    ),
  },
  {
    href: "/finance",
    label: "כספים",
    icon: (
      <>
        <rect x="3.5" y="6" width="17" height="13" rx="2.5" />
        <path d="M3.5 10h17M15.5 14.5h2" />
      </>
    ),
  },
  {
    href: "/shopping",
    label: "קניות",
    icon: (
      <>
        <path d="M5 7h14l-1.4 11.2a2 2 0 0 1-2 1.8H8.4a2 2 0 0 1-2-1.8z" />
        <path d="M9 7V6a3 3 0 0 1 6 0v1" />
      </>
    ),
  },
  {
    href: "/tasks",
    label: "משימות",
    icon: (
      <>
        <rect x="4" y="5" width="16" height="15" rx="2.5" />
        <path d="M8 3.5v3M16 3.5v3M8.5 13l2.3 2.3L15.5 11" />
      </>
    ),
  },
];

function TabIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="25"
      height="25"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export default function SimpleShell({
  title,
  children,
  action,
  tour,
  tagline,
  wide,
}: {
  title: string;
  /** A short line under the title (the app slogan on a home with no family name). */
  tagline?: string;
  children: ReactNode;
  action?: ReactNode;
  tour?: TourId;
  /** On a computer, use the width of the screen (two columns). */
  wide?: boolean;
}) {
  const pathname = usePathname();
  const { session, membership } = useFamily();
  const [menuOpen, setMenuOpen] = useState(false);
  const [startOverOpen, setStartOverOpen] = useState(false);
  const [usersOpen, setUsersOpen] = useState(false);
  const [e2eeOpen, setE2eeOpen] = useState(false);
  // First visit: a short welcome, then the tour (null = not checked yet).
  const [welcome, setWelcome] = useState<boolean | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => setWelcome(shouldWelcome()), 0);
    return () => window.clearTimeout(timer);
  }, []);
  const e2ee = useE2EE();
  // Peeking (fictional family, no account): only what makes sense without an account.
  const peek = membership?.familyId === PEEK_SCOPE;
  // Coming from the guide's "try with a sample receipt": the sample receipt opens once the demo is up.
  useEffect(() => {
    if (!peek) return;
    try {
      if (window.sessionStorage.getItem(GUIDE_TRY_KEY) !== "1") return;
      window.sessionStorage.removeItem(GUIDE_TRY_KEY);
    } catch {
      return;
    }
    const timer = window.setTimeout(() => window.dispatchEvent(new Event(SCAN_EVENT)), 700);
    return () => window.clearTimeout(timer);
  }, [peek]);
  // A seasonal invitation, after the welcome and never over a first-visit tour.
  const [promo, setPromo] = useState(false);
  const welcomeSettled = welcome === false || (welcome !== null && peek);
  useEffect(() => {
    if (!welcomeSettled) return;
    const timer = window.setTimeout(() => setPromo(shouldShowPromo(pathname, tour)), 700);
    return () => window.clearTimeout(timer);
  }, [welcomeSettled, pathname, tour]);
  const unreadReplies = useUnreadReplies();
  usePresence();
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // The personal menu: first item focused on open, arrows move, Escape closes back to the button,
  // a tap outside closes it.
  useEffect(() => {
    if (!menuOpen) return;
    const items = () => Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const timer = window.setTimeout(() => items()[0]?.focus(), 0);
    function onKey(event: KeyboardEvent) {
      const list = items();
      const index = list.indexOf(document.activeElement as HTMLElement);
      if (event.key === "Escape") {
        event.preventDefault();
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        list[(index + step + list.length) % list.length]?.focus();
      } else if (event.key === "Home" || event.key === "End") {
        event.preventDefault();
        (event.key === "Home" ? list[0] : list[list.length - 1])?.focus();
      } else if (event.key === "Tab") {
        // Leaving the menu with Tab closes it.
        setMenuOpen(false);
      }
    }
    function onPointer(event: PointerEvent) {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !menuButtonRef.current?.contains(target)) setMenuOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [menuOpen]);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const isAdmin = useIsAppAdmin();

  // Opening a feedback notification lands on /?feedback=inbox.
  useEffect(() => {
    if (!isAdmin) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("feedback") === "inbox") {
      const timer = window.setTimeout(() => setInboxOpen(true), 0);
      window.history.replaceState(null, "", window.location.pathname);
      return () => window.clearTimeout(timer);
    }
  }, [isAdmin]);
  // "יש תגובה חדשה למשוב שלך" lands on /?feedback=mine: open the answers (anyone signed in).
  const [mineFirst, setMineFirst] = useState(false);
  useEffect(() => {
    if (!session) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("feedback") !== "mine") return;
    const timer = window.setTimeout(() => {
      setMineFirst(true);
      setFeedbackOpen(true);
    }, 0);
    window.history.replaceState(window.history.state, "", window.location.pathname);
    return () => window.clearTimeout(timer);
  }, [session]);
  const [lockOpen, setLockOpen] = useState(false);
  const [quickAdd, setQuickAdd] = useState<QuickAddKind | "choose" | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const hideSaved = useCallback(() => setSaved(null), []);

  // Screens can open the central add sheet on a specific form (e.g. from home).
  useEffect(() => {
    function onOpen(event: Event) {
      setQuickAdd((event as CustomEvent<QuickAddKind | "choose">).detail);
    }
    window.addEventListener("nestly:quick-add", onOpen);
    return () => window.removeEventListener("nestly:quick-add", onOpen);
  }, []);

  // The home screen's privacy line opens the privacy sheet.
  useEffect(() => {
    const onOpen = () => setE2eeOpen(true);
    window.addEventListener(OPEN_PRIVACY_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_PRIVACY_EVENT, onOpen);
  }, []);
  const name =
    (session?.user.user_metadata?.full_name as string | undefined) ||
    session?.user.email?.split("@")[0] ||
    "";
  const initial = name.trim().charAt(0).toUpperCase() || "☰";

  return (
    <div className="s-app" data-wide={wide ? "true" : undefined} dir="rtl" lang="he">
      <SyncBadge />
      <PeekBanner />
      <header className="s-topbar">
        <div className="s-topbar-inner">
          <div className="s-title-wrap">
            <h1 className="s-title">{title}</h1>
            {tagline && <p className="s-tagline">{tagline}</p>}
          </div>
          <div className="s-topbar-actions">
            {action}
            <button
              type="button"
              className="s-avatar"
              data-tour="menu"
              ref={menuButtonRef}
              onClick={() => setMenuOpen((value) => !value)}
              aria-label={unreadReplies > 0 ? "תפריט · יש תשובה חדשה להצעה שלך" : "תפריט"}
              data-unread={unreadReplies > 0 ? "true" : undefined}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-controls={menuOpen ? "s-personal-menu" : undefined}
            >
              {initial}
            </button>
          </div>
          {menuOpen && (
            <div className="s-menu" role="menu" id="s-personal-menu" aria-label="תפריט" ref={menuRef}>
              {session?.user.email && (
                <div className="s-menu-me">
                  <span aria-hidden="true">{initial}</span>
                  <p className="s-menu-name">{session.user.email}</p>
                </div>
              )}
              {!peek && (
                <div className="s-menu-part" role="group" aria-label="המשפחה">
                  {membership?.role === "owner" && (
                    <Link href="/permissions" className="s-menu-item" role="menuitem" onClick={() => setMenuOpen(false)}>
                      <Icon name="users" /> בני המשפחה והרשאות
                    </Link>
                  )}
                  <button
                    type="button"
                    className="s-menu-item"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      setNotificationsOpen(true);
                    }}
                  >
                    <Icon name="bell" /> התראות
                  </button>
                </div>
              )}
              {!peek && (
                <div className="s-menu-part" role="group" aria-label="אבטחה">
                  <button
                    type="button"
                    className="s-menu-item"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      setLockOpen(true);
                    }}
                  >
                    <Icon name="lock" /> נעילה עם זיהוי פנים
                  </button>
                  {membership && (
                    <button
                      type="button"
                      className="s-menu-item"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        setE2eeOpen(true);
                      }}
                    >
                      <Icon name="shield" /> פרטיות והצפנה
                    </button>
                  )}
                </div>
              )}
              <div className="s-menu-part" role="group" aria-labelledby="s-menu-help">
                <p className="s-menu-group" id="s-menu-help">
                  עזרה והדרכה
                </p>
                {GUIDE_VIDEO_READY && (
                  <button
                    type="button"
                    className="s-menu-item"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      openGuide();
                    }}
                  >
                    <Icon name="play" /> איך זה עובד? 30 שניות
                  </button>
                )}
                <button
                  type="button"
                  className="s-menu-item"
                  role="menuitem"
                  onClick={() => {
                    resetTours();
                    window.location.reload();
                  }}
                >
                  <Icon name="restart" /> הצגת ההדרכה מחדש
                </button>
                {!peek && (
                  <button
                    type="button"
                    className="s-menu-item"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      setFeedbackOpen(true);
                    }}
                  >
                    <Icon name="chat" /> הצעות ושיפורים
                    {unreadReplies > 0 && <span className="s-menu-badge">תשובה חדשה</span>}
                  </button>
                )}
                <Link href="/accessibility" className="s-menu-item" role="menuitem" onClick={() => setMenuOpen(false)}>
                  <Icon name="person" /> הצהרת נגישות
                </Link>
              </div>
              {isAdmin && (
                <div className="s-menu-part" role="group" aria-label="ניהול האתר">
                  <button
                    type="button"
                    className="s-menu-item"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      setUsersOpen(true);
                    }}
                  >
                    <Icon name="bars" /> משתמשים וכניסות
                  </button>
                </div>
              )}
              <div className="s-menu-part">
                <button
                  type="button"
                  className="s-menu-item"
                  role="menuitem"
                  onClick={() => (peek ? exitPeek() : void signOutEverywhere())}
                >
                  <Icon name="exit" /> {peek ? "יציאה מההדגמה" : "יציאה מהחשבון"}
                </button>
              </div>
              {membership?.role === "owner" && !peek && (
                <div className="s-menu-part">
                  <button
                    type="button"
                    className="s-menu-item s-menu-danger"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      setStartOverOpen(true);
                    }}
                  >
                    <Icon name="trash" /> איפוס האפליקציה
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      <Sheet open={lockOpen} title="נעילת האפליקציה" onClose={() => setLockOpen(false)}>
        <AppLockSetting />
      </Sheet>
      <StartOver open={startOverOpen} onClose={() => setStartOverOpen(false)} />
      <EncryptionSheet
        open={e2eeOpen}
        onClose={() => setE2eeOpen(false)}
        isOwner={membership?.role === "owner"}
        myUserId={session?.user?.id ?? null}
        demo={peek}
      />
      <EncryptionNotice onOpen={() => setE2eeOpen(true)} />
      {isAdmin && <AdminUsers open={usersOpen} onClose={() => setUsersOpen(false)} />}

      <main className="s-main" id="main-content">
        {children}
      </main>

      <nav className="s-tabbar" aria-label="ניווט ראשי" data-tour="tabs">
        <div className="s-tabbar-inner">
          {TABS.slice(0, 2).map((tab) => (
            <Link
              key={tab.href}
              href={tab.href}
              className="s-tab"
              aria-current={pathname === tab.href || (tab.href === "/finance" && (pathname === "/wealth" || pathname === "/loans" || pathname === "/trips")) ? "page" : undefined}
            >
              <TabIcon>{tab.icon}</TabIcon>
              <span>{tab.label}</span>
            </Link>
          ))}
          <button
            type="button"
            className="s-tab s-tab-add"
            data-tour="add"
            onClick={() => setQuickAdd("choose")}
            aria-label="הוספה"
          >
            <span className="s-tab-add-orb" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="28" height="28">
                <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
              </svg>
            </span>
            <span>הוספה</span>
          </button>
          {TABS.slice(2).map((tab) => (
            <Link
              key={tab.href}
              href={tab.href}
              className="s-tab"
              aria-current={pathname === tab.href || (tab.href === "/finance" && (pathname === "/wealth" || pathname === "/loans" || pathname === "/trips")) ? "page" : undefined}
            >
              <TabIcon>{tab.icon}</TabIcon>
              <span>{tab.label}</span>
            </Link>
          ))}
        </div>
      </nav>

      {welcome && !peek && (
        <Welcome
          onDone={() => setWelcome(false)}
          signedIn={Boolean(session)}
          encrypted={e2ee.kind === "ready" && e2ee.row.phase === "done"}
        />
      )}
      {tour && (welcome === false || (welcome && peek)) && <Tour id={tour} />}
      {promo && <SeasonPromo onDone={() => setPromo(false)} />}
      <LoanAutopay />
      <FixedAutopay />
      <NotificationsSheet open={notificationsOpen} onClose={() => setNotificationsOpen(false)} />
      <FeedbackSheet
        open={feedbackOpen}
        mineFirst={mineFirst}
        onOpenInbox={isAdmin ? () => setInboxOpen(true) : undefined}
        onClose={() => {
          setFeedbackOpen(false);
          setMineFirst(false);
        }}
      />
      {isAdmin && <FeedbackInbox open={inboxOpen} onClose={() => setInboxOpen(false)} />}
      <ScanReceipt className="s-scan-listener" listen />
      <GuideVideo />
      <QuickAdd mode={quickAdd} onClose={() => setQuickAdd(null)} onChoose={setQuickAdd} onSaved={setSaved} />
      <SavedStrip saved={saved} onHide={hideSaved} />
    </div>
  );
}
