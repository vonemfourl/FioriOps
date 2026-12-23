DECISION: ACCEPT
RISK: high
SURFACES: code, security, ux

Reproduce the three reviewed failures on main at 4b62c36. Keep all SAP testing on the loopback mock. A live retry must not switch requests and a removed connection must prevent later mutations. Leave parallel reads gated.
