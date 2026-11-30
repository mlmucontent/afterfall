import type { ResourceId } from "@afterfall/engine";
import type { ReactElement } from "react";

type IconName = ResourceId | "coins" | "storage" | "people" | "worker" | "home" | "settlement" | "economy" | "map" | "bell" | "user" | "hammer" | "close" | "rotate" | "plus" | "minus" | "target" | "clock";

const P: Record<IconName, ReactElement> = {
  wood: <><rect x="3" y="7" width="18" height="4" rx="2" /><rect x="3" y="13" width="18" height="4" rx="2" /><circle cx="19" cy="9" r="1" fill="var(--bg)" /><circle cx="19" cy="15" r="1" fill="var(--bg)" /></>,
  stone: <path d="M4 17 7 8l6-3 6 4 1 8-5 3H8z" />,
  iron: <path d="M3 15h18l-3 4H6zM6 10h12l-2 4H8z" />,
  gold_ore: <path d="M5 18 9 8h6l4 10zM10 11h4" />,
  raw_water: <path d="M12 3c3 5 6 8 6 12a6 6 0 0 1-12 0c0-4 3-7 6-12z" opacity=".55" />,
  clean_water: <path d="M12 3c3 5 6 8 6 12a6 6 0 0 1-12 0c0-4 3-7 6-12z" />,
  food: <path d="M12 3c-1 4-5 5-5 10a5 5 0 0 0 10 0c0-5-4-6-5-10zm0 8v9" />,
  coins: <><circle cx="12" cy="12" r="8" /><path d="M12 7v10M9 9.5h5a1.5 1.5 0 0 1 0 3h-4a1.5 1.5 0 0 0 0 3h5" stroke="var(--bg)" strokeWidth="1.6" fill="none" /></>,
  storage: <path d="M3 9 12 4l9 5v11H3zM7 13h10v7H7z" />,
  people: <><circle cx="9" cy="8" r="3" /><circle cx="16" cy="9" r="2.5" /><path d="M3 20c0-4 3-6 6-6s6 2 6 6zM14 14c3 0 6 2 6 6h-4" /></>,
  worker: <><circle cx="12" cy="7" r="3" /><path d="M6 20c0-4 3-7 6-7s6 3 6 7zM8 6h8l-1-3H9z" /></>,
  home: <path d="M3 11 12 4l9 7v9h-6v-6H9v6H3z" />,
  settlement: <path d="M2 20V10l5-4 5 4v10zM13 20V6l4-3 5 3v14zM5 14h3v6H5zM16 10h3v3h-3z" />,
  economy: <path d="M4 20V10h4v10zM10 20V4h4v16zM16 20v-7h4v7z" />,
  map: <path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14" fill="none" stroke="currentColor" strokeWidth="2" />,
  bell: <path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20h4" />,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-5 4-7 8-7s8 2 8 7z" /></>,
  hammer: <path d="M14 3l7 7-3 3-2-2-9 9-3-3 9-9-2-2z" />,
  close: <path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />,
  rotate: <path d="M20 12a8 8 0 1 1-3-6.3M20 4v5h-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />,
  plus: <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />,
  minus: <path d="M5 12h14" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />,
  target: <><circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" strokeWidth="2" /><circle cx="12" cy="12" r="2.5" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M12 7v5l3 2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></>,
};

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={"icon " + (className ?? "") + " icon-" + name} width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      {P[name]}
    </svg>
  );
}
