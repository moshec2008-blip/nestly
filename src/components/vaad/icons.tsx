const HANDSET = "M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.1-8.7A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z";

export const PhoneIcon = () => <svg className="v-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={HANDSET} fill="currentColor" /></svg>;

export const WhatsappIcon = () => (
  <svg className="v-icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3 21l1.4-4.6A9 9 0 1 1 7.8 19.8z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    <path d={HANDSET} fill="currentColor" transform="translate(6.9 6.9) scale(.43)" />
  </svg>
);

/** On the first card of both sides, in the same corner. */
export const DirectoryChip = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="s-chip v-with-icon" onClick={onClick}><PhoneIcon />אלפון דיירים</button>
);

/** The directory's row among the committee's neighbours: a green handset is found before it is read. */
export function DirectoryRow({ sub, onClick }: { sub: string; onClick: () => void }) {
  return (
    <section className="s-card">
      <button type="button" className="s-row s-row-button" onClick={onClick}>
        <span className="v-row-icon"><PhoneIcon /></span>
        <span className="s-row-main"><span className="s-row-title">אלפון דיירים</span><span className="s-row-sub">{sub}</span></span>
      </button>
    </section>
  );
}
