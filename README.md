# mohana-agent

A small tool-using agent harness, in plain JavaScript. Node 18 or newer, no
dependencies, nothing to install.

The model plans. The harness runs one step at a time with a fixed set of local
tools, hands every step back to the caller as it happens, and never writes
anything itself: a card is only saved when the person makes a separate commit
call. It is deliberately small, and the whole loop fits in one file you can read
in a sitting.

## What it does

- **One model call per step.** The model answers with a single JSON step, the
  harness parses it, runs the tool, and feeds the result back. No native
  function calling required, so it works on providers that only offer plain chat
  completions.
- **Three tools, and that is the whole list.**
  - `calc` — dates and arithmetic. A hand-written parser: no `eval`, no code
    execution, nothing that reaches the network.
  - `notebook.read` — search the user's notebook. Refused unless a consent gate
    says yes.
  - `notebook.save` — prepares a card. It does not write it. Writing is a
    separate call the human makes.
- **A hard step cap** (6 by default) and a **stop switch** checked before each
  step. A misbehaving model costs a fixed number of calls.
- **A visible trace.** Every step is handed to the caller as it happens: which
  tool, with what input, and what came back.
- **A plain-plan fallback.** If the model replies with something that is not a
  valid step, the harness asks once for a plain-text plan and stops there
  instead of looping.

## Quick start

Needs Node 18 or newer. No dependencies.

```bash
export MOHANA_BASE_URL="https://generativelanguage.googleapis.com/v1beta/openai"
export MOHANA_API_KEY="your-key"
export MOHANA_MODEL="gemini-3.5-flash-lite"

node cli.mjs "احسبلي تاريخ بعد 14 يوم من النهاردة"
```

```
المهمة: احسبلي تاريخ بعد 14 يوم من النهاردة
الموديل: gemini-3.5-flash-lite · https://generativelanguage.googleapis.com/v1beta/openai

[1/6] calc · today + 14 days
   → 2026-12-31

بعد 14 يوم من النهاردة هو 2026-12-31.

(agent · 2 calls)
```

Any OpenAI-compatible endpoint works. Two that have a free tier and no card:

| Provider | Base URL | Model to start with |
| --- | --- | --- |
| Google AI Studio | `https://generativelanguage.googleapis.com/v1beta/openai` | `gemini-3.5-flash-lite` |
| Groq | `https://api.groq.com/openai/v1` | `llama-3.3-70b-versatile` |

Flags: `--lang en` for English values, `--limit 4` to lower the step cap,
`--notebook path.json` to point at a different notebook file. The notebook is a
plain JSON file on disk, and reading it asks you first.

## Use it as a library

```js
import { runAgent } from "./harness/agent.mjs";

const out = await runAgent({
  task: "احسبلي تاريخ بعد 14 يوم من النهاردة",
  callModel: async (messages) => myModel(messages),   // you own the provider call
  store: [],                                          // notebook entries
  consent: () => false,                               // may the agent read the notebook?
  onStep: (step) => console.log(step),                // the trace, as it happens
});
```

`runAgent` takes the model call, the notebook store and the consent gate as
inputs and returns the steps it ran plus the final answer. Nothing in it knows
where those come from, so you can run it in a terminal, in a browser page, or
inside another program.

## Layout

```
harness/agent.mjs      the loop: parse a step, run it, feed it back, stop
harness/tools.mjs      calc, notebook.read, notebook.save
harness/prompts.mjs    the planner prompt and the two nudge prompts
harness/provider.mjs   one OpenAI-compatible client, with readable errors
cli.mjs                run it from a terminal
test/                  the test suite, against a local mock provider
```

## Tests

```bash
npm test        # or: node test/run-tests.mjs
```

The suite runs against a mock provider on localhost, so it needs no key and no
network. It covers the step parser, the step cap, the consent gate, the
commit gate, the tools, and the provider's error messages.

## License

MIT. See `LICENSE`.
