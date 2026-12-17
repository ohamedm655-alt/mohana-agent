# Security

This is a small, readable agent harness. It is not a hardened product and
nothing here is audited. This file says plainly what it protects and what it
does not.

## What it protects

- **The key stays where you put it.** The CLI reads the model key from the
  environment (`MOHANA_API_KEY`); the library takes the model call from you, so
  the key is wherever you keep it. Model calls go straight to the provider you
  configure. Nothing is proxied through a server of ours, and there is no
  account, no sign-in and no telemetry.
- **Nothing is written without a tap.** `notebook.save` only prepares a card.
  Writing it is a separate call the human makes. `notebook.read` is refused
  unless the consent gate says yes.
- **The agent is bounded.** A fixed list of three tools, a hard step cap (6 by
  default) and a stop switch checked before every step, so a misbehaving model
  costs a fixed number of calls and cannot loop forever.
- **The tools are local.** `calc` is a hand-written parser: no `eval`, no code
  execution, no network. Nothing in `harness/` opens a socket except the one
  provider client.

## What it does not protect

- **No sandbox.** The harness runs with the permissions of the process that
  started it. Anything it is asked to do is done with your user's rights.
- **The model can be wrong.** A wrong answer or a wrong tool input is possible,
  and the visible trace is what lets you catch it. Treat output as a draft.
- **Prompt injection is not solved.** Text the model reads (a task, a notebook
  entry, a file) can try to steer it. The tool list and the tap requirement
  limit the damage; they do not remove the risk.
- **The notebook is plain JSON on disk.** No encryption, no access control
  beyond the consent gate in the loop. Protect the file like any other.
- **This is not a review.** No audit, no threat model, no guarantee. Read
  `harness/agent.mjs` before you point it at anything you care about.

## Reporting a problem

Open an issue with what you did, what happened, and what you expected. If the
problem is a leaked key, revoke the key with your provider first, then open the
issue without pasting the key.
