/**
 * Line icons in the same style as the tab bar (24px grid, 1.9 stroke, round
 * caps). Color comes from the surrounding text.
 */
const PATHS = {
  send: "M20.5 3.5 3.5 10.6l6.8 2.6 2.6 6.8zM10.3 13.2l4.4-4.4",
  cart: "M3 4h2.2l2.1 10.2a1.5 1.5 0 0 0 1.5 1.2h8.4a1.5 1.5 0 0 0 1.5-1.2L20 8H6.2M9.5 20h.01M17 20h.01",
  camera:
    "M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.4-2h6.2l1.4 2h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5zM12 16a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4",
  file: "M14 3.5H7.5A1.5 1.5 0 0 0 6 5v14a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 18 19V7.5zM14 3.5V7.5h4M9 12h6M9 15.5h6",
  users:
    "M9 11a3.2 3.2 0 1 0 0-6.4A3.2 3.2 0 0 0 9 11M3.5 19.5c.4-3 2.6-5 5.5-5s5.1 2 5.5 5M15.5 4.8a3.2 3.2 0 0 1 0 6M17.5 14.7c1.7.6 2.8 2.3 3 4.8",
  lock: "M7.5 10.5V8a4.5 4.5 0 0 1 9 0v2.5M5.5 10.5h13v9.5h-13z",
  clock: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17M12 7.5V12l3 2",
  target:
    "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9M12 12.6a.6.6 0 1 0 0-1.2.6.6 0 0 0 0 1.2",
  scale: "M12 4v16M7 20h10M5 7h14M5 7l-2.5 6a2.5 2.5 0 0 0 5 0zM19 7l-2.5 6a2.5 2.5 0 0 0 5 0z",
  receipt: "M6 3.5h12v17l-2-1.3-2 1.3-2-1.3-2 1.3-2-1.3-2 1.3zM9 8h6M9 11.5h6M9 15h3.5",
  star: "M12 4l2.4 5 5.4.7-4 3.7 1 5.4L12 16.2 7.2 18.8l1-5.4-4-3.7 5.4-.7z",
  plane:
    "M10.5 13.5 4 11.2l1.3-1.6 7.4.9 3.6-4.3a1.8 1.8 0 0 1 2.6 2.5l-4.3 3.6.9 7.4-1.6 1.3-2.3-6.5-3 2.6.3 2.5-1.2 1-1.3-3-3-1.3 1-1.2 2.5.3z",
  card: "M3.5 7A1.5 1.5 0 0 1 5 5.5h14A1.5 1.5 0 0 1 20.5 7v10a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 17zM3.5 10h17M7 14.5h3",
  coins:
    "M9 10.5c3 0 5.5-1.1 5.5-2.5S12 5.5 9 5.5 3.5 6.6 3.5 8 6 10.5 9 10.5M3.5 8v4c0 1.4 2.5 2.5 5.5 2.5M14.5 8v1.5M15 13.5c3 0 5.5-1.1 5.5-2.5S18 8.5 15 8.5 9.5 9.6 9.5 11s2.5 2.5 5.5 2.5M9.5 11v4.5c0 1.4 2.5 2.5 5.5 2.5s5.5-1.1 5.5-2.5V11",
  link: "M9.5 14.5l5-5M8 11l-2 2a3.5 3.5 0 0 0 5 5l2-2M16 13l2-2a3.5 3.5 0 0 0-5-5l-2 2",
  restart: "M5 12a7 7 0 1 0 2.500-5.400M5 4v4h4",
  check: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17M8.3 12.3l2.5 2.5 4.9-5.1",
  calendar: "M4.5 7A1.5 1.5 0 0 1 6 5.5h12A1.5 1.5 0 0 1 19.5 7v11.5A1.5 1.5 0 0 1 18 20H6a1.5 1.5 0 0 1-1.5-1.5zM4.5 10h15M8.5 3.5v4M15.5 3.5v4",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 22, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className ? `s-icon ${className}` : "s-icon"}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
