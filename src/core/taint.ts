/**
 * Compile-time taint tracking.
 *
 * Anything derived from email content is typed as Tainted<T>. The egress
 * firewall's request builder only accepts Clean<T>, so passing email-derived
 * data to the cloud Planner is a type error before it is a runtime error.
 */
declare const taintBrand: unique symbol;

export type Tainted<T> = T & { readonly [taintBrand]: true };

/** Resolves to `never` for tainted types, so they cannot be passed where Clean<T> is required. */
export type Clean<T> = T extends { readonly [taintBrand]: true } ? never : T;

/** Marks a value as email-derived. A no-op at runtime; the brand exists only for the type checker. */
export function taint<T>(value: T): Tainted<T> {
  return value as Tainted<T>;
}

/**
 * Removes the brand. Only the interpreter may call this, and only to place a
 * value into a sink the policy core has already approved.
 */
export function declassifyForApprovedSink<T>(value: Tainted<T>): T {
  return value as T;
}
