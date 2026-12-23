# User interface

FioriOps uses VS Code's own views, prompts, notifications and output. How to use them is in `docs/USER-GUIDE.md`; the review of 1.0 is in `docs/reviews/1.0-ux.md`.

| View, from the top | Shows                                                                                         |
| ------------------ | --------------------------------------------------------------------------------------------- |
| SAP Connections    | The saved systems; the default one is marked                                                  |
| Applications       | Each application found in the workspace, its state, its target and its last transport request |
| Changes to Deploy  | The files of the last preview or local edit in groups, with the actions each allows           |
| History            | Every deployment with its result and transport request                                        |
| Transports         | The user's modifiable requests and what FioriOps sent into them, read-only                    |

- A preview comes first and changes nothing on SAP. Every deployment asks once, and the question names the target.
- A question that would overwrite a file changed on SAP does not have the overwriting button as its default.
- Applications and Changes to Deploy always state the same thing. A comparison that is out of date says so and offers no deployment.
- Simulation is named wherever it is used. Icons always come with text, and every action is also in the Command Palette.
- VS Code remembers a view that the user moved, so a new order in the extension does not move it back.
