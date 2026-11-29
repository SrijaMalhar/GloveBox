const ROWS = [
  { label: 'Runs', planner: 'In the cloud, pinned with ONLY_IN_CLOUD', reader: 'On your device, Gemini Nano with ONLY_ON_DEVICE' },
  { label: 'Sees', planner: 'Your request and the list of actions it may use', reader: 'The visible text of one email at a time' },
  { label: 'Never sees', planner: 'Any email, sender or subject', reader: 'Your request, other emails, any tool' },
  { label: 'Can', planner: 'Write a plan in a small, checked language', reader: 'Fill in fields, each with the words it read them from' },
  { label: 'Cannot', planner: 'Read your data', reader: 'Choose an action, a recipient or an account' },
];

/** Why each model runs where it does, on Firebase AI Logic's hybrid inference. */
export function WhereItRuns() {
  return (
    <section className="site-section" aria-labelledby="where-title">
      <div className="site-container">
        <div className="section-head">
          <h2 id="where-title">Each model runs where it should.</h2>
          <p>
            Planning needs a strong model but none of your data, so it runs in the cloud. Reading needs your data but no authority, so it runs on your
            device. The limits of an on-device model, with no tools and a fixed output shape, are exactly what a reader you cannot fully trust should have.
          </p>
        </div>
        <div className="where-table" role="table" aria-label="Planner and Reader compared">
          <div className="where-row where-head" role="row">
            <span role="columnheader" />
            <span role="columnheader">
              <span className="lamp lamp-blue" aria-hidden="true" /> Planner
            </span>
            <span role="columnheader">
              <span className="lamp lamp-green" aria-hidden="true" /> Reader
            </span>
          </div>
          {ROWS.map((r) => (
            <div key={r.label} className="where-row" role="row">
              <span role="rowheader">{r.label}</span>
              <span role="cell">{r.planner}</span>
              <span role="cell">{r.reader}</span>
            </div>
          ))}
        </div>
        <figure className="where-diagram">
          <img src="./architecture.svg" alt="Architecture: the cloud Planner sees only your request; on the device, sender trust, the X-ray scanner, the Reader and an evidence check feed an interpreter and a signed policy that produce decision cards." width="1200" height="720" loading="lazy" decoding="async" />
        </figure>
      </div>
    </section>
  );
}
