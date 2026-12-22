# A changed project file outranks the remembered target once

## Decision

- The target values of `fdm.config.json` (`bsp`, `package`, `description`, `client`) are proposals. Order of values: what the user types or picks now, the choice remembered for the application, the file, the defaults.
- A remembered choice wins over the file only while the file still says what it said when the choice was made. The file's values are stored with each remembered selection for that comparison.
- When the file was changed afterwards and differs from the remembered choice, the row buttons and **Deploy N files** do not reuse the remembered target: a message says so and the dialog asks again, with the file's values proposed. The answer is remembered, so this happens once per change of the file.
- **Continue Deployment** and **Retry Interrupted Deployment** keep the remembered target in that case: a retry continues the interrupted run on its target. Since spec 024 that target is the one recorded in the history entry being continued.
- Whenever the target of a run differs from the file, the summary and the confirmation name the file's values.
- No value from the file answers a prompt, chooses the mode or skips a confirmation or a check.

## Why

- The file is committed so that a team shares one target. A colleague's change has to reach the others, but a deployment must never go to a target the user has not seen.
- Keeping the remembered choice silently would hide the change; taking the file's value silently would move a deployment to a target named by a file anyone can edit.
- A retry that asked for a new target could not finish the interrupted run, and could continue another one.

## Rejected

- **The file always wins.** A deliberate local choice would be lost on every run, and an edited file could redirect a deployment.
- **The remembered choice always wins.** The file would have no effect for anyone who deployed before.
