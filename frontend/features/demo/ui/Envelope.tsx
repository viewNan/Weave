/** The low-poly envelope and mailbox of the demo guestbook, in the homepage's warm facets. */
export function Envelope() {
  return <svg viewBox="0 0 34 23" aria-hidden="true">
    <path d="M0 2a2 2 0 0 1 2-2h30a2 2 0 0 1 2 2v19a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2z" fill="#FCEADF" />
    <path d="M0 2l17 11L0 22z" fill="#F3D3BE" /><path d="M34 2L17 13l17 9z" fill="#F8DCC8" />
    <path d="M1 .3L17 13.5V0H2a2 2 0 0 0-1 .3z" fill="#FFB78C" /><path d="M33 .3L17 13.5V0h15a2 2 0 0 1 1 .3z" fill="#FF9F6B" />
    <path d="M17 8.5l4 2.3v4.5l-4 2.3-4-2.3v-4.5z" fill="#FFFDF9" /><circle cx="17" cy="13" r="1.7" fill="#D2652E" />
  </svg>;
}

export function Mailbox() {
  return <svg viewBox="0 0 50 50" aria-hidden="true">
    <rect x="22" y="26" width="4" height="22" fill="#8A6A55" />
    <path d="M8 20a10 10 0 0 1 20 0v10H8z" fill="#FF9558" /><path d="M18 10h16a10 10 0 0 1 10 10v10H28V20a10 10 0 0 0-10-10z" fill="#D2652E" />
    <g className="gb-flag"><rect x="36" y="6" width="2" height="12" fill="#55635E" /><rect x="38" y="6" width="7" height="5" fill="#EBA23C" /></g>
  </svg>;
}

/** A pencil stroke on the paper: pull down. */
export function PaperArrow() {
  return <svg viewBox="0 0 24 26" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12.4 3c-1 5.4.8 11.2-.2 19" /><path d="M5.6 15.8c2.7 1.5 4.9 3.5 6.6 6.2 1.3-2.9 3.2-5.2 6-7" />
  </svg>;
}

/** Waits on the closed envelope and carries it to the mailbox. */
export function Dove() {
  return <svg viewBox="0 0 64 50">
    <path d="M30 37v8M36 37v8" stroke="#E8742F" strokeWidth="1.6" strokeLinecap="round" />
    <path d="M2 27l18-3 3 9z" fill="#D3B5A1" /><path d="M4 34l16-10 5 11z" fill="#E8CDBB" />
    <path d="M19 24l21-5 6 9-9 10-13-2z" fill="#FFFDF9" /><path d="M24 36l22-8-9 10z" fill="#DFC3B0" />
    <path d="M38 20l6-10 9 3 1 8-8 8z" fill="#FFFDF9" /><path d="M54 21l-8 8-6-9z" fill="#E8CDBB" />
    <path d="M53 13l8 4-7 3z" fill="#FF9558" /><circle cx="49" cy="15.5" r="1.4" fill="#1F2B27" />
    <g className="gb-wing"><path d="M40 23L20 25 12 5z" fill="#F3E1D5" /><path d="M40 23L12 5l15-1z" fill="#FFFDF9" /><path d="M20 25L12 5 7 14z" fill="#D3B5A1" /></g>
  </svg>;
}
