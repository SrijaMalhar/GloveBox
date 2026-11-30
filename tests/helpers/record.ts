import { RECEIPT_FORMAT, type ExecutionRecord } from '../../src/core/receipt/receipt';

export function sampleRecord(overrides: Partial<ExecutionRecord> = {}): ExecutionRecord {
  return {
    format: RECEIPT_FORMAT,
    runId: 'run-0001',
    startedAt: '2026-11-30T12:00:00.000Z',
    finishedAt: '2026-11-30T12:00:01.250Z',
    mode: 'replay',
    origin: 'ask',
    request: "Prepare this week's invoice payments",
    reader: { kind: 'fixtures', model: 'recorded outputs', observed: ['replay'], calls: 4, fallbackReason: null },
    planner: { model: 'built-in plan', observed: 'built-in', verified: false, destination: null, sent: false, requestBody: '', requestSha256: 'a'.repeat(64), controlSha256: 'a'.repeat(64), emailFree: true, requestBytes: 226, responseBytes: null, rejected: null, note: null },
    egress: { measuredOn: 'the exact Planner request body', totalRequestBytes: 226, rawEmailBytes: 0, htmlBytes: 0, hiddenInstructionBytes: 0, sanitizedStructuredBytes: 0, fields: ['actions', 'grammar', 'handles', 'purpose', 'userRequest'], permittedFieldsOnly: true },
    network: { tripwire: 'not needed', limitation: null, requestsDuringReading: 0, violations: [] },
    validation: { status: 'passed', fieldsAccepted: 6, fieldsRejected: 1, planIssues: [], reasons: [] },
    policy: { version: 'core + bundle v1', mode: 'core-and-bundle', decisions: [{ id: 'p1', action: 'prepare_payment', summary: 'Pay Acme Supplies $4,250.00', decision: 'ask', rules: ['I2'], review: 'more_verification', approval: 'pending' }] },
    approval: 'pending',
    outcome: 'completed',
    latencyMs: { total: 1250, planner: 2, reader: 40, interpreterAndPolicy: 1 },
    inference: [],
    timeline: [{ at: '2026-11-30T12:00:00.000Z', ms: 0, stage: 'intake', event: 'Request received', result: 'accepted' }],
    ...overrides,
  };
}
