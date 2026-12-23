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
