const INCIDENTS = [
  {
    when: 'July 2025',
    title: 'Gemini’s email summaries told people to call scammers',
    body: 'A hidden instruction in white, zero-size text made Gemini for Workspace add a fake password warning, with a phone number, to its summary.',
    source: { name: '0DIN disclosure', url: 'https://0din.ai/blog/phishing-for-gemini' },
  },
  {
    when: 'June 2025',
    title: 'One email made Microsoft 365 Copilot leak data, with no clicks',
    body: 'EchoLeak, rated 9.3 critical, let a single message pull private data out of Copilot’s context while the user did nothing.',
    source: { name: 'CVE-2025-32711', url: 'https://nvd.nist.gov/vuln/detail/CVE-2025-32711' },
  },
  {
    when: '2024',
    title: '$2.77 billion lost to business email compromise',
    body: 'The FBI counted 21,442 complaints. Most begin with one believable email that changes where the money goes.',
    source: { name: 'FBI IC3 2024 report', url: 'https://www.ic3.gov/AnnualReport/Reports/2024_IC3Report.pdf' },
  },
];

export function Incidents() {
  return (
    <section className="site-section" aria-labelledby="incidents-title">
      <div className="site-container">
        <div className="section-head">
          <h2 id="incidents-title">One email is all it takes.</h2>
          <p>
            An assistant that reads your mail and can act on it can be steered by anyone able to send you a message. Language models still cannot reliably
            tell the text they are reading from the instructions they should follow.
          </p>
        </div>
        <div className="incident-grid">
          {INCIDENTS.map((i) => (
            <article key={i.title} className="incident">
              <p className="incident-when">{i.when}</p>
              <h3>{i.title}</h3>
              <p>{i.body}</p>
              <a href={i.source.url}>{i.source.name}</a>
            </article>
          ))}
        </div>
        <p className="section-coda">Better prompts lower the odds. Glovebox changes what a hijacked model is allowed to do.</p>
      </div>
    </section>
  );
}
