# Practice: how every ticket is worked

## On every ticket
1. Read the issue. Restate it in one line. Stop if it is outside spec.md.
2. Plan in 3 to 5 lines and name the files. Wait for approval.
3. Branch from an up-to-date main: `git checkout -b <issue number>-<short-name>`.
4. Build the smallest change that meets every "Done when" line.
5. Test: run all tests and add the ticket's test. Run the evals if the AI's instructions, tools or model changed. The model is faked in tests.
6. Docs: update spec.md or architecture.md if a decision changed.
7. Commit: "<what changed> (#<issue number>)".
8. Open a pull request with the test output pasted in (and the eval score and token count if evals ran). Merge only when the checks are green. A bug found on the way becomes a new issue labelled `bug`.

## Never
- Edit or commit `.env`, or put any key or password in the code.
- Push directly to main.
- Skip step 5, or delete a test to make it pass.
- Commit real family details. Examples use a made-up family.
- Invent a price, link or age limit.
- Show the app's text in any language other than Hebrew.

## The board
To do → In progress → Done. Every card is an issue. One ticket in progress at a time.

## Until tests exist
Step 5 starts once the test setup ticket is done.
