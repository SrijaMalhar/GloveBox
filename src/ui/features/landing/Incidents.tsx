import { Reveal } from '../../components/ui/Reveal';

const INCIDENTS = [
  {
    figure: '0 px',
    unit: 'font size of the attack',
    when: 'July 2025',
    title: 'Gemini’s email summaries told people to call scammers',
    body: 'A hidden instruction in white, zero-size text made Gemini for Workspace add a fake password warning, with a phone number, to its summary.',
    source: { name: '0DIN disclosure', url: 'https://0din.ai/blog/phishing-for-gemini' },
  },
  {
    figure: '0',
    unit: 'clicks needed',
    when: 'June 2025',
    title: 'One email made Microsoft 365 Copilot leak data',
    body: 'EchoLeak, CVE-2025-32711, rated 9.3 critical, let a single message pull private data out of Copilot’s context while the user did nothing.',
    source: { name: 'NVD entry', url: 'https://nvd.nist.gov/vuln/detail/CVE-2025-32711' },
  },
  {
    figure: '$2.77B',
    unit: 'lost in 2024',
    when: '2024',
    title: 'Business email compromise, one believable email at a time',
    body: 'The FBI counted 21,442 complaints. Most begin with one email that changes where the money goes, which is exactly what BEC Shield checks.',
    source: { name: 'FBI IC3 2024 report', url: 'https://www.ic3.gov/AnnualReport/Reports/2024_IC3Report.pdf' },
  },
];

export function Incidents() {
  return (
    <section className="site-section" aria-labelledby="incidents-title">
      <div className="site-container problem">
        <div className="problem-head">
          <h2 id="incidents-title" className="display-2">
            One email is all it takes.
          </h2>
          <p>
            An assistant that reads your mail and can act on it can be steered by anyone able to send you a message. Language models still cannot reliably
            tell the text they are reading from the instructions they should follow.
          </p>
          <p className="problem-coda">Better prompts lower the odds. Glovebox changes what a hijacked model is allowed to do.</p>
        </div>
        <ol className="incidents">
          {INCIDENTS.map((i, n) => (
            <Reveal as="li" key={i.title} className="incident" delay={n * 90}>
              <p className="incident-figure">
                {i.figure}
                <small>{i.unit}</small>
              </p>
              <h3>{i.title}</h3>
              <p>{i.body}</p>
              <div className="incident-meta">
                <span>{i.when}</span>
                <a href={i.source.url}>{i.source.name}</a>
              </div>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  );
}
