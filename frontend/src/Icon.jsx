import React from 'react';

const paths = {
  arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
  external: <path d="M6 18 18 6M8 6h10v10" />,
  bag: <><path d="M5 8h14l1 12H4L5 8Z" /><path d="M9 9V6a3 3 0 0 1 6 0v3" /></>,
  bed: <><path d="M3 19V7m0 8h18v4m0-4v-3a3 3 0 0 0-3-3h-6v6" /><path d="M6 11h3" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 10h18" /></>,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  confluence: <path d="M4 4c0 8 8 6 8 12v4m8-16c0 8-8 6-8 12" />,
  heart: <path d="M20.3 6.2a4.6 4.6 0 0 0-6.5 0L12 8l-1.8-1.8a4.6 4.6 0 0 0-6.5 6.5L12 21l8.3-8.3a4.6 4.6 0 0 0 0-6.5Z" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  pin: <><path d="M20 10c0 5-8 11-8 11s-8-6-8-11a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
  search: <><circle cx="10.5" cy="10.5" r="5.5" /><path d="m15 15 5 5" /></>,
  ticket: <path d="M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4V6Zm9 3v.5m0 2v.5m0 2v.5" />,
  utensils: <path d="M4 3v5a3 3 0 0 0 6 0V3M7 3v18m11-18c-2 2-3 5-3 8v2h4m0-10v18" />,
};

export default function Icon({ name }) {
  return (
    <svg className="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      {paths[name]}
    </svg>
  );
}
