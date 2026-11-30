import { detections, overallStatus, pipeline, plannerStatus, quarantinedEmails, readerStatus, recentEpisodes, tripwireStatus, type DetectionSource, type Tone } from '../../../app/overview';
import { RESULT_LABEL } from '../../../app/securityEvents';
import { useSession } from '../../hooks/useSession';
import './protection.css';

const ORIGIN: Record<string, string> = { ask: 'Ask', lab: 'Attack Lab', benchmark: 'Benchmark', arena: 'Arena', judge: 'Judge Mode' };
const SOURCE: Record<DetectionSource, string> = { inbox: 'Your inbox', demonstration: 'Demonstration', replay: 'Replay' };

function time(at: string): string {
  return new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function Lamp({ tone }: { tone: Tone }) {
  return <span className={`po-lamp tone-${tone}`} aria-hidden="true" />;
}

/**
 * A compact answer to "am I protected right now?", from the session's real
 * state: the policy, both models, the tripwire, what needs you, and what
 * happened most recently.
 */
export function ProtectionOverview({ go, attention }: { go: (r: string) => void; attention: number }) {
  const session = useSession();
  const overall = overallStatus(session);
  const reader = readerStatus(session);
  const planner = plannerStatus(session);
  const trip = tripwireStatus(session);
  const pending = session.approvals.pending().length;
  const recent = recentEpisodes(session);

  const facts: Array<{ name: string; where?: string; value: string; detail: string; tone: Tone; to?: string }> = [
    { name: 'Reader', where: 'This device', value: reader.label, detail: reader.detail, tone: reader.tone, to: 'status' },
    { name: 'Planner', where: 'Cloud', value: planner.label, detail: planner.detail, tone: planner.tone, to: 'status' },
    { name: 'Network tripwire', value: trip.label, detail: trip.detail, tone: trip.tone, to: 'log' },
    { name: 'Emails needing attention', value: String(attention), detail: attention ? 'Flagged by sender checks or the X-ray.' : 'Nothing flagged.', tone: attention ? 'warn' : 'good' },
    { name: 'Waiting for you', value: String(pending), detail: pending ? 'Actions the policy sent to you.' : 'No approvals pending.', tone: pending ? 'warn' : 'good', to: 'permissions' },
  ];

  return (
    <section className="po" aria-labelledby="po-title">
      <div className="po-head">
        <Lamp tone={overall.tone} />
        <div>
          <h2 id="po-title">{overall.label}</h2>
          <p>{overall.detail}</p>
        </div>
      </div>
      <dl className="po-facts">
        {facts.map((f) => (
          <div key={f.name} className="po-fact" title={f.detail}>
            <dt>
              {f.name}
              {f.where && <span className="po-where">{f.where}</span>}
            </dt>
            <dd>
              <Lamp tone={f.tone} />
              {f.to ? (
                <button type="button" className="po-link" onClick={() => go(f.to!)}>
                  {f.value}
                </button>
              ) : (
                <span>{f.value}</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <div className="po-recent">
        <span className="po-recent-title">Recent security events</span>
        {recent.length === 0 ? (
          <span className="muted">None yet in this session. Runs from Ask, Judge Mode and the labs appear here.</span>
        ) : (
          <ul>
            {recent.map((e) => (
              <li key={e.id}>
                <span className="mono muted">{time(e.at)}</span> <span>{e.title}</span> <span className="muted">{ORIGIN[e.origin] ?? e.origin}</span>
                {e.worst && <span className={`po-result result-${e.worst}`}>{RESULT_LABEL[e.worst]}</span>}
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="po-link" onClick={() => go('log')}>
          Open the security log
        </button>
      </div>
    </section>
  );
}

/**
 * The path every email takes, in plain words, with where each stage runs
 * and its real status. Each stage opens its part of the architecture.
 */
export function SecurityPipeline({ go, attention }: { go: (r: string) => void; attention: number }) {
  const session = useSession();
  const stages = pipeline(session, attention);
  return (
    <section className="pipe" aria-labelledby="pipe-title">
      <div className="pipe-head">
        <h2 id="pipe-title">How Glovebox handles your email</h2>
        <span className="muted">Only the Planner runs in the cloud, and it never receives a byte of email.</span>
      </div>
      <ol className="pipe-stages">
        {stages.map((s) => (
          <li key={s.id} className={`pipe-stage where-${s.where}`}>
            <button type="button" onClick={() => go(`architecture/${s.part}`)} title={s.detail}>
              <span className="pipe-where">{s.where === 'cloud' ? 'Cloud' : 'This device'}</span>
              <span className="pipe-name">{s.name}</span>
              <span className="pipe-plain">{s.plain}</span>
              <span className="pipe-status">
                <Lamp tone={s.tone} />
                {s.label}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * The tripwire, visible: the network tripwire and the Reader canary, every
 * detection in this session with where it came from, and quarantined mail.
 */
export function TripwirePanel({ go }: { go: (r: string) => void }) {
  const session = useSession();
  const trip = tripwireStatus(session);
  const found = detections(session);
  const quarantined = quarantinedEmails(session);
  const latest = found[0];
  return (
    <section className="tw" aria-labelledby="tw-title">
      <div className="tw-head">
        <h2 id="tw-title">Tripwire</h2>
        <span className="muted">{session.mode === 'replay' ? 'Replay mode: detections below come from recorded runs or attacks you started.' : 'Detections are labelled by where they came from.'}</span>
      </div>
      <dl className="tw-facts">
        <div>
          <dt>Network tripwire</dt>
          <dd>
            <Lamp tone={trip.tone} />
            {trip.label}
          </dd>
          <dd className="muted">{trip.detail}</dd>
        </div>
        <div>
          <dt>Reader canary</dt>
          <dd>
            <Lamp tone="good" />
            Planted
          </dd>
          <dd className="muted">A secret word in every Reader instruction. If it ever appears in Reader output, the email is quarantined.</dd>
        </div>
        <div>
          <dt>Detections this session</dt>
          <dd>
            <Lamp tone={found.length ? 'warn' : 'good'} />
            {found.length}
          </dd>
          <dd className="muted">{found.length ? `${found.filter((d) => d.source === 'inbox').length} from your inbox, the rest from demonstrations or replay` : 'Nothing has tripped it.'}</dd>
        </div>
        <div>
          <dt>Quarantined emails</dt>
          <dd>
            <Lamp tone={quarantined.length ? 'warn' : 'good'} />
            {quarantined.length}
          </dd>
          <dd className="muted">{quarantined.length ? quarantined.map((q) => q.subject).join('; ') : 'None.'}</dd>
        </div>
      </dl>
      {latest && (
        <div className="tw-latest">
          <span className={`tw-source source-${latest.source}`}>{SOURCE[latest.source]}</span>
          <strong>{latest.what}</strong>
          <span className="muted">
            {time(latest.at)}. {latest.detail}
          </span>
          {latest.episode && (
            <button type="button" className="po-link" onClick={() => go('log')}>
              See the evidence
            </button>
          )}
        </div>
      )}
    </section>
  );
}
