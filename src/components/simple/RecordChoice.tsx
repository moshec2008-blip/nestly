import { Icon, type IconName } from "@/components/simple/icons";

/** One line of "מה קרה?": what happened, in a few words, and a tap to go on. */
export function RecordChoice({ icon, label, hint, active, onClick }: { icon: IconName; label: string; hint: string; active?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="b-choice" data-active={active ? "true" : undefined} onClick={onClick}>
      <Icon name={icon} size={28} />
      <span>
        <strong>{label}</strong>
        <small>{hint}</small>
      </span>
    </button>
  );
}
