"use client";

import { LinkButton } from "@/components/ui/Button";
import { useLanguage } from "@/i18n/useLanguage";

type PageHeroProps = {
  eyebrow: string;
  title: string;
  description: string;
  showBackHome?: boolean;
  backLabel?: string;
};

/**
 * Page intro. Deliberately quiet: a large title and one line of context, with
 * no card around it, so the page's real content starts above the fold on a
 * phone. The "back home" link only appears on desktop; on mobile the tab bar
 * already provides it.
 */
export default function PageHero({
  eyebrow,
  title,
  description,
  showBackHome = false,
  backLabel,
}: PageHeroProps) {
  const { language, direction } = useLanguage();
  const resolvedBackLabel =
    backLabel ?? (language === "en" ? "Back home" : "חזרה לבית");

  return (
    <section
      data-nestly-page-hero="true"
      className={[
        "nestly-page-hero mb-4 px-1 pt-1",
        direction === "rtl" ? "text-right" : "text-left",
      ].join(" ")}
    >
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="nestly-eyebrow hidden lg:block">{eyebrow}</p>
          <h1 className="nestly-large-title">{title}</h1>
          <p className="nestly-page-subtitle">{description}</p>
        </div>

        {showBackHome && (
          <LinkButton
            href="/"
            tone="ghost"
            size="sm"
            className="hidden w-fit shrink-0 lg:inline-flex"
          >
            {resolvedBackLabel}
          </LinkButton>
        )}
      </div>
    </section>
  );
}
