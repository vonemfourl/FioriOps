# SAP's answer decides whether the transport request is asked for

Date: 2026-12-23. The owner reported it from a live run; the fix is tested with SAP service mocks only.

## Context

A repeated deployment reused the request of the last one as long as that request was open. The owner took an application out of its request in SE09. Every following deployment went back into it without a question.

## Decision

- SAP's transport check says in which request the application is. That one is used and nothing is asked.
- When SAP names none, the user is asked once. The earlier request is listed first.
- Whoever chooses the earlier request again is not asked a second time while it stays open: some systems may not report where the application is.
- Continue Deployment stays in the request of the run it continues.
- Applications says "last sent to" before a request, because it comes from History and not from SAP.

## Why

- A question too many costs a click. The wrong request can move an unfinished application to the next system.

## Rejected

- **A button in the confirmation to change the request.** The wrong request stayed the default.
- **Asking every time.** The owner does not want it, and SAP's answer makes it unnecessary.

## Amendment for spec 052

A retry with a recorded transport must stop if SAP names another lock or no longer offers the original request. Do not open the ordinary request picker or create a replacement during that retry. The user can reconcile the objects in SE09 or SE10 and start a separate deployment.
