# Contributing / المشاركة

Arabic or English, both are fine. Issues and pull requests are welcome in either.

## The rules this project keeps

These are the reasons the harness is small, and a patch that breaks one of them
needs a very good argument:

1. **No tool that reaches the outside world.** The tool set is `calc`,
   `notebook.read`, `notebook.save`. No web, no code execution, no shell, no
   file writes. `calc` is a hand-written parser; `eval` and `new Function` are
   never the answer.
2. **Nothing writes without a tap.** A tool may prepare. Committing is a
   separate call the human makes. Keep that split.
3. **Reading the notebook is gated.** The read tool asks for consent first. Do
   not add a path that skips the gate.
4. **A hard step cap and a stop switch.** A model that misbehaves must cost a
   fixed number of calls, never a loop.
5. **No dependencies.** The harness is plain ESM on Node 18+ and in browsers.
   A PR that adds a package to `harness/` will be asked to justify it.
6. **Say what failed.** A quota error, a bad key or a dead provider gets a plain
   sentence in the user's language, not a silent failure.

## Running the tests

```bash
node test/run-tests.mjs
```

The tests run against a local mock provider, so they need no key and no internet.
If you change the loop, add a case there first.

## Style

The code is ES5-flavoured JavaScript in ES modules, Arabic comments where the
logic is about the Arabic side of things. Match the file you are editing rather
than reformatting it.
