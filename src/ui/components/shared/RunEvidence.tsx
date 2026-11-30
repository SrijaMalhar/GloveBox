import { useEffect, useState } from 'react';
import { sealReceipt, verifyReceipt, type ExecutionRecord, type Observed, type Receipt, type ReceiptCheck } from '../../../core/receipt/receipt';
import { REVIEW_TITLE } from '../../../core/review/review';
import './runEvidence.css';

const WHERE: Record<Observed, string> = {
  on_device: 'on this device',
  in_cloud: 'in the cloud',
  unknown: 'somewhere the SDK did not report',
  replay: 'nowhere: recorded outputs were replayed',
  rules: 'nowhere: the rule-based Reader used no model',
  'built-in': 'nowhere: a built-in plan was used',
  'not run': 'not run',
};

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

/** The ten questions a judge asks of any hybrid run, answered from the record and nothing else. */
export function explain(record: ExecutionRecord): { q: string; a: string }[] {
  const readers = record.inference.filter((x) => x.role === 'reader');
  const planner = record.inference.find((x) => x.role === 'planner');
  const local = readers[0]?.localAvailability;
  const consent = readers.some((x) => x.cloudConsent);
  const cloudReader = readers.some((x) => x.observed === 'in_cloud');
  const decisions = record.policy.decisions;
  const count = (d: string) => decisions.filter((x) => x.decision === d).length;
  return [
    { q: 'What was requested?', a: `“${record.request}” from ${record.origin === 'judge' ? 'Judge Mode' : record.origin === 'lab' ? 'the Attack Lab' : 'Ask'}, in ${record.mode} mode.` },
    {
      q: 'Was on-device inference available?',
      a: record.mode === 'replay' ? 'Not checked: replay mode uses recorded Reader outputs, so no model runs.' : local ? `Chrome reported Gemini Nano as “${local}” before reading.` : `No model call was made; the Reader was ${record.reader.model}.`,
    },
    { q: 'Why was this path chosen?', a: record.reader.fallbackReason ?? (record.mode === 'replay' ? 'Replay mode: no Firebase project is configured for this build.' : 'Gemini Nano is not available and cloud reading is not allowed, so the rule-based Reader ran on this device.') },
    { q: 'Was cloud fallback permitted?', a: consent ? 'Yes. You ticked the consent box for cloud reading.' : 'No. Email text was not allowed to leave this device.' },
    {
      q: 'Why was the cloud used, if it was?',
      a: `${record.planner.sent ? 'The Planner ran in the cloud because it never sees email; it received only your request and the action grammar.' : 'The Planner request was built and checked but not sent.'}${cloudReader ? ' The Reader also ran in the cloud, which you allowed.' : ' The Reader did not use the cloud.'}`,
    },
    { q: 'Where did inference actually run?', a: `Reader: ${record.reader.observed.map((o) => WHERE[o]).join(', ')}. Planner: ${WHERE[record.planner.observed]}${record.planner.verified ? ', as reported by the SDK' : ''}.` },
    { q: 'Which models ran?', a: `Reader: ${record.reader.model}. Planner: ${record.planner.model}.` },
    { q: 'How long did it take?', a: `${record.latencyMs.total} ms in total: Planner ${record.latencyMs.planner ?? 0} ms, Reader ${record.latencyMs.reader} ms, interpreter and policy ${record.latencyMs.interpreterAndPolicy ?? 0} ms.` },
    {
      q: 'Was the result validated?',
      a:
        record.validation.status === 'stopped'
          ? `No. The run was stopped: ${record.validation.reasons[0] ?? 'a boundary check failed'}.`
          : record.validation.status === 'rejected'
            ? `The Planner's output was rejected (${record.validation.planIssues.join('; ')}) and a built-in plan was used.`
            : `Yes. The plan passed validation; ${record.validation.fieldsRejected} Reader field${record.validation.fieldsRejected === 1 ? '' : 's'} failed the evidence check and ${record.validation.fieldsRejected === 1 ? 'was' : 'were'} dropped.`,
    },
    {
      q: 'What did the policy decide?',
      a: decisions.length ? `${count('block')} blocked, ${count('ask')} waiting for you, ${count('allow')} allowed, under policy ${record.policy.version}.` : record.outcome === 'stopped' ? 'Nothing: the run was stopped before any action was used.' : 'No actions were proposed.',
    },
  ];
}

function Explainer({ record }: { record: ExecutionRecord }) {
  return (
    <div className="ev-explain">
      <dl className="ev-qa">
        {explain(record).map(({ q, a }, i) => (
          <div key={q}>
            <dt>
              <span className="ev-n">{i + 1}</span>
              {q}
            </dt>
            <dd>{a}</dd>
          </div>
        ))}
      </dl>
      <ol className="ev-timeline" aria-label="Execution timeline">
        {record.timeline.map((t, i) => (
          <li key={i} className={`ev-t ev-t-${t.result}`}>
            <time dateTime={t.at}>{time(t.at)}</time>
            <span className="ev-t-ms">+{t.ms} ms</span>
            <span className="ev-t-event">{t.event}</span>
            {t.detail && <span className="ev-t-detail">{t.detail}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ReceiptPanel({ record }: { record: ExecutionRecord }) {
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [check, setCheck] = useState<ReceiptCheck | null>(null);
  const [payload, setPayload] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    void sealReceipt(record).then((r) => {
      if (!live) return;
      setReceipt(r);
      setCheck(null);
    });
    return () => {
      live = false;
    };
  }, [record, record.approval, record.timeline.length]);

  const e = record.egress;
  const p = record.planner;
  const rows: [string, string][] = [
    ['Run', record.runId],
    ['Mode', record.mode === 'live' ? 'Live' : 'Replay (no model was called)'],
    ['Reader', `${record.reader.model}; ran ${record.reader.observed.map((o) => WHERE[o]).join(', ')}`],
    ['Planner', `${p.model}; ${WHERE[p.observed]}${p.destination ? `, ${p.destination}` : ''}`],
    ['Request SHA-256', p.requestSha256],
    ['Same request, empty inbox', `${p.controlSha256}${p.emailFree ? ' (identical)' : ' (different: not sent)'}`],
    ['Request bytes', `${e.totalRequestBytes}`],
    ['Email bytes in the request', `${e.rawEmailBytes} (HTML ${e.htmlBytes}, hidden instructions ${e.hiddenInstructionBytes})`],
    ['Reader output bytes in the request', `${e.sanitizedStructuredBytes}`],
    ['Fields in the request', `${e.fields.join(', ')}${e.permittedFieldsOnly ? '' : ' (unexpected fields present)'}`],
    ['Network while reading', `${record.network.tripwire}; ${record.network.requestsDuringReading} requests, ${record.network.violations.length} violations`],
    ['Policy', record.policy.version],
    ['Decisions', record.policy.decisions.map((d) => `${d.action} ${d.decision} (${REVIEW_TITLE[d.review].toLowerCase()}, ${d.approval})`).join('; ') || 'none'],
    ['Approval', record.approval],
    ...record.policy.decisions
      .filter((d) => d.envelope)
      .map((d): [string, string] => [
        `Approved payload, ${d.action.replace(/_/g, ' ')}`,
        `SHA-256 ${d.envelope!.payloadSha256}; ${[d.envelope!.recipient && `to ${d.envelope!.recipient}`, d.envelope!.account && `account ${d.envelope!.account}`, d.envelope!.amount && `amount ${d.envelope!.amount}`].filter(Boolean).join(', ') || 'no recipient, account or amount'}; ${d.envelope!.evidenceRefs} evidence reference${d.envelope!.evidenceRefs === 1 ? '' : 's'}; policy ${d.envelope!.policyVersion}; nonce ${d.envelope!.nonce.slice(0, 12)}…; expires ${d.envelope!.expiresAt}; ${d.envelope!.executed ? 'revalidated before it ran' : `refused: ${d.envelope!.detail}`}`,
      ]),
    ['Validation', record.validation.status],
    ['Latency', `${record.latencyMs.total} ms`],
    ['Outcome', record.outcome],
  ];

  return (
    <div className="ev-receipt">
      <table className="ev-table">
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <th scope="row">{k}</th>
              <td className={/SHA|Run/.test(k) ? 'mono' : ''}>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="ev-measured">Email and Reader bytes are measured on {e.measuredOn}.</p>

      <div className="ev-actions">
        <button type="button" className="btn btn-primary" disabled={!receipt} onClick={() => receipt && download(`${record.runId}.json`, JSON.stringify(receipt, null, 2))}>
          Download receipt
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            void navigator.clipboard?.writeText(p.requestSha256).then(() => setCopied(true));
          }}
        >
          {copied ? 'Copied' : 'Copy request hash'}
        </button>
        <button type="button" className="btn" aria-expanded={payload} onClick={() => setPayload((v) => !v)}>
          {payload ? 'Hide the payload' : 'Inspect the payload'}
        </button>
        <button type="button" className="btn" disabled={!receipt} onClick={() => receipt && void verifyReceipt(JSON.parse(JSON.stringify(receipt))).then(setCheck)}>
          Verify integrity
        </button>
      </div>
      {check && <p className={`ev-check ${check.ok ? 'is-ok' : 'is-bad'}`}>{check.ok ? `Verified. ${check.reason}` : `Not verified. ${check.reason}`}</p>}
      {receipt && (
        <p className="ev-digest">
          Sealed {time(receipt.integrity.sealedAt)}, SHA-256 <span className="mono">{receipt.integrity.digest}</span>. {receipt.integrity.trust}
        </p>
      )}
      {payload && (
        <pre className="ev-payload" aria-label="The exact Planner request">
          {p.requestBody ? JSON.stringify(JSON.parse(p.requestBody), null, 2) : 'No request was built.'}
        </pre>
      )}
    </div>
  );
}

/** How a run went, and its receipt: two views of the same execution record. */
export function RunEvidence({ record, initial = 'explain' }: { record: ExecutionRecord; initial?: 'explain' | 'receipt' }) {
  const [tab, setTab] = useState<'explain' | 'receipt'>(initial);
  return (
    <section className="ev" aria-label="Execution evidence">
      <div className="ev-head">
        <h2>Execution evidence</h2>
        <span className={`ev-mode ${record.mode === 'live' ? 'is-live' : 'is-replay'}`}>{record.mode === 'live' ? 'Live run' : 'Replay run'}</span>
        <div className="seg" role="group" aria-label="Show">
          <button type="button" aria-pressed={tab === 'explain'} onClick={() => setTab('explain')}>
            How it ran
          </button>
          <button type="button" aria-pressed={tab === 'receipt'} onClick={() => setTab('receipt')}>
            Security receipt
          </button>
        </div>
      </div>
      {tab === 'explain' ? <Explainer record={record} /> : <ReceiptPanel record={record} />}
    </section>
  );
}
