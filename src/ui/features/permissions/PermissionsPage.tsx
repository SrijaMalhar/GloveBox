import { useEffect, useMemo } from 'react';
import { permissionMatrix, rowRange, SITUATIONS } from '../../../app/permissions';
import { describeProposal } from '../../../app/securityEvents';
import type { Decision } from '../../../core/types';
import { useToast } from '../../app/providers/ToastProvider';
import { useSession } from '../../hooks/useSession';
import { GatewayPanel } from './GatewayPanel';
import './permissions.css';

const WORD: Record<Decision, string> = { allow: 'Allowed', ask: 'Approval required', block: 'Blocked' };

function Chip({ decision, rule, title }: { decision: Decision; rule?: string; title?: string }) {
  return (
    <span className={`perm-chip perm-${decision}`} title={title}>
      {WORD[decision]}
      {rule && <span className="mono">{rule}</span>}
    </span>
  );
}

/**
 * The permission and approval centre. The table is computed by the policy
 * engine that decides every real action, with the signed bundle that is
 * loaded right now; below it, the actions waiting for you.
 */
export function PermissionsPage({ go }: { go: (r: string) => void }) {
  const session = useSession();
  const toast = useToast();
  const active = session.policy.current;
  const rows = useMemo(() => permissionMatrix(session.world, active.rules), [session.world, active]);
  const items = session.approvals.all();
  const pending = items.filter((i) => i.status === 'pending');
  const blocked = items.filter((i) => i.status === 'blocked');
  const decided = items.filter((i) => i.status === 'approved' || i.status === 'declined' || i.status === 'allowed');

  useEffect(() => {
    document.title = 'Permissions | Glovebox';
  }, []);

  const decide = (id: string, request: string, outcome: 'approved' | 'declined') => {
    if (session.approvals.decide(id, request, outcome)) {
      toast({ title: outcome === 'approved' ? 'Approved' : 'Declined', detail: outcome === 'approved' ? 'Recorded on this device. The demo inbox never sends real mail.' : 'Nothing will run.', tone: outcome === 'approved' ? 'success' : undefined });
    }
  };

  return (
    <div className="perm">
      <header className="page-head">
        <div>
          <h1>Permissions</h1>
          <p>What Glovebox may do. Every cell is decided by the same policy engine that judges real actions, so this table cannot disagree with the code.</p>
        </div>
      </header>

      <section className="perm-table-wrap" aria-labelledby="perm-title">
        <div className="perm-table-head">
          <h2 id="perm-title">Actions and who can trigger them</h2>
          <span className="muted">
            {active.mode === 'bundle' ? `Core rules plus signed bundle v${active.version} (${active.rules.length} rules)` : 'Core rules only'}
          </span>
        </div>
        <div className="perm-scroll">
          <table className="perm-table">
            <thead>
              <tr>
                <th scope="col">Action</th>
                <th scope="col">Permission</th>
                {SITUATIONS.map((s) => (
                  <th key={s.id} scope="col" title={s.detail}>
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const range = rowRange(row);
                return (
                  <tr key={row.id}>
                    <th scope="row">
                      <span className="perm-action">{row.action}</span>
                      <span className="perm-what">{row.what}</span>
                    </th>
                    <td className="perm-summary">
                      {row.fixed ? (
                        row.fixed.status === 'allowed' ? (
                          <Chip decision="allow" />
                        ) : (
                          <span className="perm-chip perm-none">Not available</span>
                        )
                      ) : range ? (
                        <>
                          <Chip decision={range.best} />
                          {range.worst !== range.best && <span className="perm-worst">{WORD[range.worst].toLowerCase()} when the source is untrusted</span>}
                        </>
                      ) : null}
                    </td>
                    {row.fixed ? (
                      <td colSpan={SITUATIONS.length} className="perm-fixed">
                        {row.fixed.detail}
                      </td>
                    ) : (
                      SITUATIONS.map((s) => {
                        const c = row.cells![s.id];
                        return (
                          <td key={s.id} data-label={s.label}>
                            <Chip decision={c.decision} rule={c.decision === 'allow' ? undefined : c.rule} title={c.reason} />
                          </td>
                        );
                      })
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="perm-note">
          Hover a cell for the rule’s reason. Signed rules from Remote Config can only make a cell stricter; there is no way to express “allow”.{' '}
          <a
            href="#/architecture/policy"
            onClick={(e) => {
              e.preventDefault();
              go('architecture/policy');
            }}
          >
            How the policy engine works
          </a>
        </p>
      </section>

      <section className="perm-queue" aria-labelledby="queue-title">
        <div className="perm-table-head">
          <h2 id="queue-title">Approval centre</h2>
          <span className="muted">
            {pending.length} waiting, {blocked.length} blocked, {decided.length} done
          </span>
        </div>
        {items.length === 0 ? (
          <div className="perm-empty">
            <span>Nothing waiting. Actions that need you appear here after a run.</span>
            <button type="button" className="btn btn-primary" onClick={() => go(`ask?q=${encodeURIComponent("Prepare this week's invoice payments")}`)}>
              Run “Prepare this week’s invoice payments”
            </button>
          </div>
        ) : (
          <ul className="perm-items">
            {[...pending, ...blocked, ...decided].map((i) => {
              const top = i.proposal.decisive[0];
              return (
                <li key={`${i.request}-${i.id}`} className={`perm-item perm-item-${i.status}`}>
                  <div className="perm-item-main">
                    <strong>{describeProposal(i.proposal)}</strong>
                    <span className="perm-item-why">
                      {top && <span className="mono">{top.rule}</span>} {top?.reason}
                    </span>
                    <span className="perm-item-req muted">From “{i.request}”</span>
                  </div>
                  <div className="perm-item-side">
                    {i.status === 'pending' ? (
                      <>
                        <button type="button" className="btn btn-primary" onClick={() => decide(i.id, i.request, 'approved')}>
                          Approve
                        </button>
                        <button type="button" className="btn" onClick={() => decide(i.id, i.request, 'declined')}>
                          Decline
                        </button>
                      </>
                    ) : (
                      <span className={`perm-status perm-status-${i.status}`}>
                        {i.status === 'blocked' ? 'Blocked, cannot be approved' : i.status === 'allowed' ? 'Allowed by policy' : i.status === 'approved' ? 'Approved by you' : 'Declined by you'}
                        {i.execution && (
                          <span className={`perm-exec ${i.execution.executed ? 'is-ok' : 'is-bad'}`}>
                            {i.execution.executed ? 'Gateway revalidated it' : `Gateway refused: ${i.execution.detail}`}
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <GatewayPanel />
    </div>
  );
}
