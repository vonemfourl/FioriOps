# Live SAP test: prompt for Claude Code

Paste the prompt below into Claude Code on the owner's laptop. Start it in a clone of this repository. The laptop needs:

- the desktop editor;
- network access to a development SAP system;
- SAP GUI for SE09/SE10 and SE80.

The repository is public. The prompt keeps every SAP detail out of it: system, client, user, host, packages, BSP names, transport numbers, logs and screenshots all stay on the laptop.

---

```text
You are testing the FioriOps VS Code extension (this repository) against a live SAP development system. Your job: write the test cases, run them with me, and record the results. Read AGENTS.md first and keep its rules.

## Privacy rules (these override everything else)

This repository is public on GitHub. Nothing about my SAP landscape may reach it.
"SAP detail" means any of these: host names, URLs, ports, IP addresses, system IDs, client numbers, user names, personal names, package names, BSP or application names, transport request and task numbers, SAP release and patch levels, SAP message texts, logs, diagnostics reports, cookies, CSRF tokens, file contents read from SAP, and screenshots or recordings of any kind.

1. Write every test case, note, log and result to a folder OUTSIDE this checkout: ~/fioriops-live/ (on Windows %USERPROFILE%\fioriops-live\). Create it. Never write SAP details into any file inside the checkout.
2. Do not run git commit, git push, git stash, gh or any other command that sends data to GitHub during this session. Do not change tracked files. If a test needs a test build (for example READ_LIMIT), make it in a separate copy outside the checkout, under ~/fioriops-live/build/.
3. Never ask me for a password, token or certificate, never read SecretStorage, and never put a credential on a command line or in a file. I type passwords only into the extension's own prompt.
4. No screenshots, screen recordings or GIFs. If a result can only be seen on screen, I describe it to you in words and you record my description.
5. In the files under ~/fioriops-live/, refer to my objects by placeholder: SYSTEM, PKG (transportable test package), BSP1, BSP2, REQ1, REQ2, USER_OTHER. Keep the real names only in ~/fioriops-live/private-map.txt, one real value per line, no empty lines, no placeholders (it is used as a grep pattern list). Use the placeholders in this chat as well.
6. At the end, run `git status --porcelain` and `git diff`. Both must be empty. Then search the checkout for every value in private-map.txt: `grep -rIn -f ~/fioriops-live/private-map.txt --exclude-dir=node_modules --exclude-dir=.git .` must print nothing. Show me both results.

## Safety rules

- Only a development system, only the package and BSP names I give you, and only after I confirm that I have approval for this window. Ask me first for: SYSTEM (only whether it is a development system; no name), PKG, BSP1, BSP2, and whether a second user is available for the lock scenario.
- The extension never releases a transport request; neither do you. Never delete anything on SAP. Do not call SAP with curl or scripts: every SAP request goes through the extension, driven by me in the editor.
- Stop and tell me at once on any unexpected change on SAP, an authorization error you did not plan for, or a locked user.

## Step 1: write the test cases

Read these files in the checkout:
- FEATURE-PLAN.md, Feature 12 (eleven transport scenarios);
- SAP-UAT-GUIDE.md, sections A and D;
- PUBLISHING.md, the list of missing evidence and the open points of the security audit;
- USER-GUIDE.md, for how each command is used.

Write ~/fioriops-live/test-cases.md. Give each case an ID (LT-01, LT-02, …), a precondition, exact steps in the editor, the expected result, and what evidence to capture (my description, the request contents in SE09, the FioriOps output log saved by me to ~/fioriops-live/logs/LT-xx.log). Cover at least:

A. Read-only checks
- Run SAP Diagnostics; Preview Deployment to an existing BSP.
- Compare with SAP from Changes to Deploy.
- Import of an application deployed with SAP's own tooling into a new folder: which dot names and .Ui5Repository… files it holds, and whether import refuses or skips them.
- Sign-in with a wrong password once, then the right one: exactly one refusal, no lockout.

B. $TMP deployments
- New BSP: Full deployment; then Incremental after changing two files (only those are written, plus the preload when the change reaches the bundle: a comment does not; result Verified).
- A third deployment with no change makes zero writes.
- Conflict: change a file on SAP (SE80 or a second editor), then deploy. The extension stops and shows the conflict.
- Cancel mid-deployment, then Retry: only the remaining files are written, and the result is Verified.
- Pull of a changed file from SAP.
- How SE80 lists the deployed text files and binaries.
- An update of a text-mode file keeps its mode.

C. Transportable package: the eleven scenarios of Feature 12, plus the two of SAP-UAT-GUIDE section D:
- a Preview, and a plan with only conflicts, create no request;
- a request created and not used (cancel at the confirmation) is reported as empty.
After each deployment I check SE09/SE10 and tell you whether the BSP and its files are recorded in the request.

D. Application index: recalculation after deployment, if the extension offers it on this system.

E. Editor checks (desktop editor, no SAP details involved)
- `npm run host`;
- whether a notification renders link syntax (SA-02);
- workspace trust after Add to Workspace and Open in New Window (SA-01, SA-03);
- a proxy with an untrusted certificate makes the request fail.
- Changes to Deploy follows local edits: after a deployment, save a change to one file, create one and delete one in webapp/. Within a second all three are listed under Local changes. The view must not ask for a password or show a request to SAP. Undo the changes: the list empties.

F. Optional, only if I agree: parallel reads (PUBLISHING.md, steps 1–5 of the parallel reads item), with the test build outside the checkout. Ask me for login/fails_to_user_lock from my Basis team. Record only whether it is above 6.

Show me the list of cases and wait for my go before running any of them.

## Step 2: run them

Go case by case. For each one:
1. Tell me the steps in the editor.
2. Wait for my report, and read the log I saved.
3. Compare the actual result with the expected one.
4. Record PASS, FAIL or BLOCKED with the reason in ~/fioriops-live/results.md, using placeholders only.

Before writing a log excerpt into results.md, replace every SAP detail with its placeholder. If a case fails, record what happened and continue with the next independent case. Do not change the extension's code in this session.

## Step 3: report

Write two files:
- ~/fioriops-live/results.md: the full private record (placeholders only), with date, extension version (from package.json), editor version and OS.
- ~/fioriops-live/public-summary.md: a draft I may choose to publish later. One line per case: ID, short generic title, PASS/FAIL/BLOCKED, and for a failure a one-line description of the extension's behaviour with no SAP detail. No system release, no object names, no numbers from SAP, no logs. Below it, list the sentences in README.md, USER-GUIDE.md, PUBLISHING.md and TEST-RESULTS.md that should change if the results hold (for example the "not run on a real system" statements for transport deployment), as suggestions only.

Do not commit either file. Finish with the git status and grep checks of privacy rule 6, and a short summary in chat: counts of PASS/FAIL/BLOCKED and the failures in one line each.
```

---

After the run, the owner decides what, if anything, from `public-summary.md` goes into `TEST-RESULTS.md`. A later session can make that edit from the summary alone, without SAP access or SAP details.
