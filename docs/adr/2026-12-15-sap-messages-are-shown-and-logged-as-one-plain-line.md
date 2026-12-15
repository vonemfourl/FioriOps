# SAP messages are shown and logged as one plain line

## Decision

- The message SAP returns for a refused request (the ADT exception text of a failed write, the texts of the transport check) may reach the output channel and an error notification, but only after `plain()` in `src/names.ts` has reduced it to one bounded line: no line breaks, no control or format characters, no square brackets, and `://` written as `: //`. That is what "no link syntax" in principle V means: a bracket link cannot form in a notification, and the output view does not turn an address into a link.
- Everything else from a response body stays out of messages and logs, as before.
- Principle V of the constitution says this in so many words (version 1.0.1). Before, it said only "raw server output is never shown or logged", while the code logged up to 300 characters of the ADT message with its line breaks (audit finding SA-06).

## Why

- SAP's message is often the only place that says why a write was refused: a lock held by another user, a missing authorization object, a file stored in the other mode. Without it the user sees "HTTP 500" and has to search the SAP logs.
- One bounded plain line cannot forge further log lines and cannot form a link in a notification.

## Rejected

- **Log the status only.** It matches the old wording without a change to the constitution, but removes the one hint that makes a refused write understandable. The transport check texts were already shown in cleaned form, so the wording needed the clarification either way.
- **Leave the wording and the code as they were.** The rule and the code disagreed.
