# Interviews: which sign-in method first

## Purpose

FioriOps signs in with user name and password, directly to SAP. Single sign-on, client certificates and proxies are not supported (see the requirements in `README.md` and the sign-in rows in `docs/TROUBLESHOOTING.md`). Five or more short interviews with developers who cannot use it for that reason decide which one method of spec 016 is built first.

## Consent

Read this aloud before the first question: "I would like to ask about your team's sign-in to SAP, to decide what FioriOps supports next. I write down only what is in this table: a number, the size of the team, the method, the kind of proxy, and whether you would use it. No names, no company, no system. Nothing is recorded. You can stop at any time and ask me to delete your row. Is that all right?"

## Questions

1. How do you sign in to the SAP development system from your editor or from Eclipse today?
2. Which method does your company require: password, browser single sign-on, client certificate, or a BTP service?
3. Is there a proxy between your laptop and SAP? Does it need a sign-in of its own?
4. Who decides about it: your team, Basis or a security department?
5. Would a client certificate from your computer's store work? A browser sign-in? BTP OAuth?
6. What else keeps you from using FioriOps?
7. How many developers are in your team: 1 to 5, 6 to 20, or 21 and more?
8. Could you test a prototype on a system where that is allowed?

## Summary table

| No. | Team size | Required method | Proxy | Would adopt |
| --: | --------- | --------------- | ----- | ----------- |

## Decision rule

After at least five interviews, build the method named most often, provided that an approved system exists to test it on. On a tie, take the one that needs no new runtime dependency. Record the choice in spec 016 under "Decision", with the kind of test system. Until it is built and tested there, no document claims support for it.

## What is never recorded

Names, companies, hosts, systems, users, and anything that identifies one of them.
