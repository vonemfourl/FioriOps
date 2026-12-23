# Corporate setup

Ask Basis for the approved HTTPS origin, client, account, CA chain, ADT and Gateway service routing, and a read-only test scope. Confirm the actual support packages and system alias. No service activation or role changes are performed here.

Use Add SAP Connection. Enter a unique label, canonical HTTPS origin without path or trailing slash, three-digit client, optional SID, user, timeout in milliseconds (1000–120000), optional absolute PEM path and password. Enter credentials only in the password field. Manage SAP Connections supports edit, deletion, reauthentication, active selection and capability refresh. Test SAP Connection and Run SAP Diagnostics perform the same read-only probes.

Confirm least-privilege ADT resource access, Gateway service access and object display permissions with Basis. Verify authorization traces for any denial. No static role template or broad privileges are assumed. Direct Basic authentication must be permitted. Corporate proxy, interactive SSO and reverse-proxy path prefixes are unverified. Mock identifiers SIM and ZFIORI have no assumed SAP meaning.
