# First-run study

How the owner watches people use FioriOps for the first time. Nothing in the extension measures anybody: there is no telemetry. No session has been held yet; results go to "First run" in [docs/TEST-RESULTS.md](TEST-RESULTS.md).

## Who

At least five developers who build or maintain SAPUI5 applications and have never used FioriOps. The owner runs the sessions until this protocol was used once.

## Before a session

- The participant's own computer, or one with a new VS Code profile, and the FioriOps version to be tested. No SAP system is needed.
- Read this out and wait for a clear yes:

  > I would like to watch you try a VS Code extension for about 15 minutes. I am testing the extension, not you. I note times, the steps you finish and what confuses you. I do not record your screen, voice or name. Only totals of all sessions are published. You can stop at any time, and I then delete my notes. Do you agree?

## The task

Give this text, and nothing else:

> Open the FioriOps view. Deploy the demo application. Then change it as the tutorial says and deploy the change.

Do not help or explain. If the participant is stuck for three minutes, ask what they expected, note the answer, and end the task as not completed.

## What to note, for each session

| Measure          | How                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------ |
| Time to verified | From the first look at the empty **Applications** view to the first "Verified" in **History**, seconds |
| Steps            | Which of the tutorial's seven steps were finished                                                      |
| Questions        | How many dialogs and prompts were answered, the workspace trust dialog included                        |
| Confusion        | What was misread, searched for or tried in vain. In your words, without names                          |

Keep the notes outside this repository. Never write down names, employers or SAP system details.

## One question for people who use it at work

Ask developers who deployed **their own project** with FioriOps, not people who only saw the demo: "Would you recommend FioriOps to a colleague? Yes or no." Note how many were asked and how many answered.

## Accessibility checklist

By hand, once for each release. Write passed, failed (with a note) or not run.

| Check                                                                         | Result  |
| ----------------------------------------------------------------------------- | ------- |
| Keyboard only: demo, preview, deploy, compare and **History** without a mouse | not run |
| A screen reader on one operating system reads each row's name and status      | not run |
| A high contrast theme: every icon and row can be told apart                   | not run |
| The side bar at 200 pixels: the start of each row still says what it is       | not run |
| Zoom at 200 percent: dialogs and views can be used                            | not run |

## What is published

- The time to verified as median and 90th percentile, and the completion rate, always with the number of sessions, their dates and who took part ("SAPUI5 developers new to FioriOps").
- With fewer than five sessions: only their number, and no rate.
- The answers to the question as "yes / answers", with how many were asked, and the dates.
- The confusion points as a list of issues, without who had them.
