# Security policy

Gannet stores health records, so please report vulnerabilities privately: use **Report a vulnerability** on the repository's [Security tab](https://github.com/seouri/gannet/security). Please don't open a public issue for them.

Fixes go into the latest release only. Gannet's security model is described in the README's [Your data](README.md#your-data) section: a local server with one bearer token and no TLS. Exposing it to a network without a TLS proxy is outside that model.
