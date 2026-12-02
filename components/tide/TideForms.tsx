"use client";

import { useActionState, useState } from "react";
import { connectTideRepoAction, rotateTideKeyAction, untrackTideRepoAction, type TideKeyResult } from "@/app/actions/tide";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";

/**
 * TIDE 2's connect flow (docs/TIDE.md). The key arrives in the server
 * action's result and lives only in this component's state: it is shown once,
 * with the two repository secrets and the workflow file, and is gone when the
 * page is left or reloaded. TIDE stores only its hash.
 */
export type SetupInfo = { tideUrl: string; tideUrlReachable: boolean; workflow: string | null; workflowPath: string };

function CopyButton({ text, label, testId }: { text: string; label: string; testId?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="btn text-xs"
      data-testid={testId}
      onClick={() => {
        navigator.clipboard?.writeText(text).then(
          () => setCopied(true),
          () => setCopied(false),
        );
      }}
    >
      {copied ? "Copied" : label}
    </button>
  );
}

export function WorkflowFile({ setup }: { setup: SetupInfo }) {
  if (!setup.workflow)
    return (
      <p className="text-sm text-bad" data-testid="tide-checker-missing">
        The checker the Action downloads is not built on this server, so no workflow can be pinned to it. Run <code className="font-mono">npm run tide:checker</code> (<code className="font-mono">npm run build</code> does it), then reload.
      </p>
    );
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span>
          Add this file to the repository as <code className="font-mono">{setup.workflowPath}</code>:
        </span>
        <CopyButton text={setup.workflow} label="Copy workflow" />
      </div>
      <pre className="max-h-80 overflow-auto rounded bg-surface-2 p-2 font-mono text-xs" data-testid="tide-workflow">
        {setup.workflow}
      </pre>
    </div>
  );
}

/** TIDE 5: the optional Claude review, turned on by the repository's own secret (docs/TIDE.md). */
export function ClaudeReviewNote() {
  return (
    <p className="mt-1 text-xs text-muted" data-testid="tide-claude-review-note">
      Optional: add an <code className="font-mono">ANTHROPIC_API_KEY</code> repository secret (your own Anthropic API key) to have Claude review each pull request&apos;s governance-relevant changes inside the Action, from its diff with secret-like values redacted and the check&apos;s findings. The review is added to the comment and shown here, labelled model-generated; it never changes the check&apos;s result. A repository variable <code className="font-mono">TIDE_MODEL</code> picks the model: <code className="font-mono">claude-sonnet-5-5</code> (default) or <code className="font-mono">claude-opus-5-5</code>. Without the secret nothing is sent to Anthropic.
    </p>
  );
}

function KeyReveal({ result, setup }: { result: TideKeyResult & { key: string; fullName: string }; setup: SetupInfo }) {
  const secretsUrl = `https://github.com/${result.fullName}/settings/secrets/actions`;
  return (
    <div className="mt-3 space-y-3 rounded border border-rule p-3 text-sm" data-testid="tide-key-reveal">
      <p className="font-medium text-ok" role="status">
        {result.message}
      </p>
      <ol className="list-decimal space-y-3 pl-5">
        <li>
          In <a className="link" href={secretsUrl} rel="noreferrer noopener" target="_blank">{result.fullName} → Settings → Secrets and variables → Actions</a>, add two repository secrets:
          <dl className="mt-2 grid grid-cols-[max-content_1fr] items-center gap-x-3 gap-y-2">
            <dt className="font-mono text-xs">TIDE_URL</dt>
            <dd className="flex flex-wrap items-center gap-2">
              <code className="break-all font-mono text-xs" data-testid="tide-url">{setup.tideUrl}</code>
              <CopyButton text={setup.tideUrl} label="Copy" />
            </dd>
            <dt className="font-mono text-xs">TIDE_KEY</dt>
            <dd className="flex flex-wrap items-center gap-2">
              <input readOnly className="input w-full max-w-xl font-mono text-xs" value={result.key} data-testid="tide-key" aria-label={`Key for ${result.fullName}`} onFocus={(e) => e.currentTarget.select()} />
              <CopyButton text={result.key} label="Copy key" />
            </dd>
          </dl>
          {setup.tideUrlReachable ? null : (
            <p className="mt-1 text-xs text-bad">This address is local: GitHub cannot reach it. Use the hosted copy&apos;s https address (docs/DEPLOY_RAILWAY.md) as TIDE_URL.</p>
          )}
          <p className="mt-1 text-xs text-muted">The key is shown only now. If it is lost, rotate it on this page and replace the secret.</p>
          <ClaudeReviewNote />
        </li>
        <li>
          <WorkflowFile setup={setup} />
        </li>
        <li>Open or update a pull request: the Action comments the check on it and its result appears here.</li>
      </ol>
    </div>
  );
}

const revealed = (s: TideKeyResult | null): s is TideKeyResult & { key: string; fullName: string } => !!s?.ok && !!s.key && !!s.fullName;

export function ConnectRepoForm({ setup }: { setup: SetupInfo }) {
  const [state, formAction] = useActionState(connectTideRepoAction, null);
  return (
    <div className="card max-w-3xl" data-testid="tide-connect">
      <form action={formAction} className="space-y-3">
        <div className="grid gap-3 md:grid-cols-3">
          <div className="md:col-span-2">
            <label className="label" htmlFor="tide-fullName">GitHub repository (owner/repo)</label>
            <input id="tide-fullName" name="fullName" className="input font-mono" placeholder="owner/repo" required pattern="[A-Za-z0-9][A-Za-z0-9\-]{0,38}/[A-Za-z0-9._\-]{1,100}" />
          </div>
          <div>
            <label className="label" htmlFor="tide-defaultBranch">Default branch</label>
            <input id="tide-defaultBranch" name="defaultBranch" className="input font-mono" defaultValue="main" />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="tide-label">Label (optional)</label>
          <input id="tide-label" name="label" className="input" placeholder="defaults to owner/repo" />
        </div>
        <SubmitButton pendingLabel="Connecting…">Connect and issue a key</SubmitButton>
      </form>
      {state && !state.ok ? (
        <p role="status" className="mt-2 text-sm text-bad">
          {state.message}
        </p>
      ) : null}
      {revealed(state) ? <KeyReveal result={state} setup={setup} /> : null}
    </div>
  );
}

export function RotateKeyForm({ repoId, fullName, setup }: { repoId: number; fullName: string; setup: SetupInfo }) {
  const [state, formAction] = useActionState(rotateTideKeyAction, null);
  return (
    <div>
      <form action={formAction}>
        <input type="hidden" name="repoId" value={repoId} />
        <SubmitButton primary={false} pendingLabel="Rotating…" data-testid={`tide-rotate-${repoId}`} title={`Issues a new key for ${fullName}; the current key stops working at once`}>
          Rotate key
        </SubmitButton>
      </form>
      {state && !state.ok ? (
        <p role="status" className="mt-2 text-sm text-bad">
          {state.message}
        </p>
      ) : null}
      {revealed(state) ? <KeyReveal result={state} setup={setup} /> : null}
    </div>
  );
}

export function UntrackForm({ repoId, fullName }: { repoId: number; fullName: string }) {
  return (
    <ActionForm action={untrackTideRepoAction} className="flex flex-wrap items-center gap-2 text-sm">
      <input type="hidden" name="repoId" value={repoId} />
      <label className="flex items-center gap-1 text-xs">
        <input type="checkbox" name="confirm" value="yes" required data-testid={`tide-untrack-confirm-${repoId}`} /> revoke {fullName}&apos;s key
      </label>
      <SubmitButton primary={false} pendingLabel="Removing…" data-testid={`tide-untrack-${repoId}`}>
        Stop tracking
      </SubmitButton>
    </ActionForm>
  );
}
