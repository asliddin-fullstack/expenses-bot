/** One stroke style for every icon: 24×24, 1.75 stroke, round caps and joins, currentColor. */
const PATHS: Record<string, string> = {
  // categories
  food: 'M7 3v8a2 2 0 0 0 2 2v8 M11 3v8a2 2 0 0 1-2 2 M9 3v6 M16 21V3c2.2 0 4 2.5 4 7s-1.8 5-4 5',
  groceries: 'M3 4h2.5l2.2 10.5a2 2 0 0 0 2 1.5h7.6a2 2 0 0 0 2-1.6L21 8H6.3 M10 20.5h.01 M17 20.5h.01',
  transport: 'M5 17V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v9 M5 12h14 M4 17h16 M7.5 20v-3 M16.5 20v-3 M8 14.5h.01 M16 14.5h.01',
  home: 'M3.5 11 12 4l8.5 7 M5.5 9.5V20h13V9.5 M10 20v-6h4v6',
  bills: 'M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21Z M9 8h6 M9 12h6 M9 16h3',
  health: 'M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.2 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z M9 11.5h6 M12 8.5v6',
  shopping: 'M5 8h14l-1 12H6Z M9 8V6.5a3 3 0 0 1 6 0V8',
  education: 'M2.5 9 12 4.5 21.5 9 12 13.5Z M6.5 11v4.5c0 1.5 2.5 3 5.5 3s5.5-1.5 5.5-3V11 M21.5 9v5.5',
  fun: 'M4 15.5V12a8 8 0 0 1 16 0v3.5 M4 15a2.5 2.5 0 0 1 2.5-2.5H8V19H6.5A2.5 2.5 0 0 1 4 16.5Z M20 15a2.5 2.5 0 0 0-2.5-2.5H16V19h1.5a2.5 2.5 0 0 0 2.5-2.5Z',
  gifts: 'M4 9h16v4H4Z M5.5 13v7h13v-7 M12 9v11 M12 9S10.5 4.5 8 5s-1.5 4 4 4Zm0 0s1.5-4.5 4-4 1.5 4-4 4Z',
  other: 'M12 12h.01 M7 12h.01 M17 12h.01 M3.5 12a8.5 8.5 0 1 0 17 0 8.5 8.5 0 0 0-17 0',
  salary: 'M3 7h18v10H3Z M12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5 M6.5 10v.01 M17.5 14v.01',
  freelance: 'M4 7h16v12H4Z M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7 M4 12.5h16 M11 12.5v1.5h2v-1.5',
  gift: 'M4 9h16v4H4Z M5.5 13v7h13v-7 M12 9v11 M12 9S10.5 4.5 8 5s-1.5 4 4 4Zm0 0s1.5-4.5 4-4 1.5 4-4 4Z',
  'other-income': 'M12 19V5 M6.5 10.5 12 5l5.5 5.5',
  // account kinds
  spending: 'M3.5 7.5A2.5 2.5 0 0 1 6 5h11.5v4 M3.5 7.5V17A2.5 2.5 0 0 0 6 19.5h14v-10H6a2.5 2.5 0 0 1-2.5-2 M16.5 14.5h.01',
  savings: 'M5 11.5c0-3.3 3.1-6 7-6s7 2.7 7 6c0 2-1.1 3.7-2.8 4.8L16 19h-2.5l-.5-1.5h-2l-.5 1.5H8l-.4-2.6C6 15.3 5 13.5 5 11.5Z M19 10.5h1.5 M10 9h4',
  investment: 'M4 19.5h16 M5.5 15l4.5-4.5 3 3 6-6 M15 7.5h4v4',
  // ui
  overview: 'M12 3.5a8.5 8.5 0 1 0 8.5 8.5H12Z M15 3.8A8.5 8.5 0 0 1 20.2 9H15Z',
  list: 'M8 6.5h12 M8 12h12 M8 17.5h12 M4 6.5h.01 M4 12h.01 M4 17.5h.01',
  wallet: 'M3.5 7.5A2.5 2.5 0 0 1 6 5h11.5v4 M3.5 7.5V17A2.5 2.5 0 0 0 6 19.5h14v-10H6a2.5 2.5 0 0 1-2.5-2 M16.5 14.5h.01',
  tag: 'M3.5 12.3V4.5a1 1 0 0 1 1-1h7.8l8.2 8.2a1.5 1.5 0 0 1 0 2.1l-6.7 6.7a1.5 1.5 0 0 1-2.1 0Z M8 8h.01',
  search: 'M10.5 17.5a7 7 0 1 0 0-14 7 7 0 0 0 0 14 M20.5 20.5l-5-5',
  edit: 'M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17Z M14.5 7.5l2.9 2.9',
  delete: 'M4.5 7h15 M9.5 7V4.5h5V7 M6.5 7l1 13h9l1-13 M10 11v5.5 M14 11v5.5',
  'chevron-left': 'M14.5 5.5 8 12l6.5 6.5',
  'chevron-right': 'M9.5 5.5 16 12l-6.5 6.5',
  plus: 'M12 5v14 M5 12h14',
  alert: 'M12 8.5v4.5 M12 16.5h.01 M10.3 4.3 2.8 17.5A2 2 0 0 0 4.5 20.5h15a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0Z',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  transfer: 'M4 8h14.5 M15 4.5 18.5 8 15 11.5 M20 16H5.5 M9 12.5 5.5 16 9 19.5',
  close: 'M6 6l12 12 M18 6 6 18',
  check: 'M4.5 12.5 9.5 17.5 19.5 7',
  more: 'M4 12a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0 M10.4 12a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0 M16.8 12a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0',
  'arrow-down': 'M12 5v14 M6.5 13.5 12 19l5.5-5.5',
  'arrow-up': 'M12 19V5 M6.5 10.5 12 5l5.5 5.5',
  calendar: 'M4.5 6.5h15v13h-15Z M4.5 10.5h15 M8.5 4v4 M15.5 4v4',
  lock: 'M6 11h12v9H6Z M8.5 11V8a3.5 3.5 0 0 1 7 0v3 M12 14.5v2',
  repeat: 'M17 3l3 3-3 3 M4 11V9.5A3.5 3.5 0 0 1 7.5 6H20 M7 21l-3-3 3-3 M20 13v1.5a3.5 3.5 0 0 1-3.5 3.5H4',
};

export const CATEGORY_ICONS = ['food', 'groceries', 'transport', 'home', 'bills', 'health', 'shopping', 'education', 'fun', 'gifts', 'salary', 'freelance', 'other-income', 'other'];

export function Icon({ name, size = 22 }: { name: string; size?: number }) {
  const d = PATHS[name];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {d ? <path d={d} /> : <circle cx="12" cy="12" r="7" />}
    </svg>
  );
}
