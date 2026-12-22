# Git HEAD is accepted as the deployed version of a file, by digest

Date: 2026-12-22. Status: accepted as the recommended default. The owner asked for all versions up to 1.0.0 to be built and will review each branch; merging this branch confirms the decision.

A deployment of selected files rebuilds the preload with every other changed file as last deployed. The baseline holds digests only. The content is taken, in this order, from the local file, a stored common version (spec 039) and `git cat-file blob HEAD:./webapp/<file>`; each is used only when its digest is the one in the baseline. Otherwise the selection is refused and names the file.

The command is **Preview Selected Files…** on the Upload group. The Deploy wizard gets no further question.

Rejected: reading the file from SAP (code from SAP would enter a local build), and going ahead without the file (the preload would lack it).
