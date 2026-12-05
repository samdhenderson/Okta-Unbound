# Security policy

## Reporting a vulnerability

Please report a suspected vulnerability privately, through GitHub's private
vulnerability reporting. On the repository page, open the Security tab and choose
"Report a vulnerability", or go straight to
[the report form](https://github.com/samdhenderson/okta-unbound/security/advisories/new).
Please do not open a public issue for it.

A useful report names the affected version, the steps to reproduce, and what an
attacker gains. Use a fake org and fake users when you write it up. Do not include
real tokens, cookies, org URLs or personal data.

## Supported versions

The latest release is the only supported version.

## What is in scope

Unbound for Okta acts as the signed-in administrator, against that
administrator's own Okta org, inside their browser session. These are the areas
where a flaw matters most:

- **The Okta session.** Anything that exposes, persists, logs or sends on the
  XSRF token or session, or that lets a request reach an origin other than the
  signed-in Okta org.
- **Message passing.** A foreign sender, or a web page, that can make the
  background or the content script act, or that gets past the same-origin path
  guard, the path-normalisation guard or the HTTP-method allow-list.
- **Storage.** Credentials or session material in `chrome.storage` or IndexedDB,
  or cached personal data kept longer than its stated lifetime.
- **Exports.** CSV output that is not escaped, including formula injection.
- **Rendering and code execution.** Anything that turns data from an Okta
  response into script, markup or a dynamic code path.
- **The manifest.** A permission or host pattern broader than the extension needs.

## More detail

- [docs/security.md](./docs/security.md) describes the trust model, the threat
  model and the controls.
- [docs/security-risks.md](./docs/security-risks.md) lists the known residual
  risks and how to verify the posture yourself. A report that matches a listed
  risk is still welcome.
- [PRIVACY.md](./PRIVACY.md) says what the extension reads, writes and stores.
