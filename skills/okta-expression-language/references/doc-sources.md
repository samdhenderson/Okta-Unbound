# Documentation sources

Topic → official URL, for anything this skill does not carry. Links only — no
restated content, so this file can't drift from the references.

## Fetching notes

Learned while building this skill (2026-10-05):

- **The developer.okta.com reference pages are generated from markdown on GitHub.**
  The raw file is the most reliable fetch and has every table:
  `https://raw.githubusercontent.com/okta/okta-developer-docs/master/packages/@okta/vuepress-site/docs/<path>/index.md`
  — e.g. `<path>` = `reference/okta-expression-language` or
  `guides/customize-tokens-static/main`.
- **`/docs/api/openapi/…` pages are client-rendered** and return an empty shell.
  Read the spec YAML instead:
  `https://raw.githubusercontent.com/okta/okta-management-openapi-spec/master/dist/current/management-minimal.yaml`
  (schemas `GroupRule`, `ProfileMapping`, `OAuth2Claim`, `SamlAttributeStatement*`,
  `FederatedClaim`). Policy schemas (`AccessPolicyRuleCustomCondition`,
  `IdpPolicyRuleAction`) were read from the copy published in the Go SDK:
  `https://raw.githubusercontent.com/okta/okta-sdk-golang/master/okta/api/openapi.yaml`.
- **help.okta.com pages paraphrase badly through a summarising fetch.** Fetch the
  HTML directly (e.g. `curl -s <url>`) and read the text when exact wording matters.
- **support.okta.com articles** are official but knowledge-base; tag facts from them
  `[kb]` and quote them as paraphrase unless the exact text was read.
- System Log event names and descriptions:
  `https://raw.githubusercontent.com/okta/okta-developer-docs/master/packages/@okta/vuepress-site/data/event-types.json`

## Expression language references

| Topic                                        | URL                                                                                                        |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Okta Expression Language (Classic)           | https://developer.okta.com/docs/reference/okta-expression-language/                                        |
| — time zone codes appendix                   | https://developer.okta.com/docs/reference/okta-expression-language/#appendix-time-zone-codes               |
| EL in Identity Engine                        | https://developer.okta.com/docs/reference/okta-expression-language-in-identity-engine/                     |
| Joda time pattern letters (used by `Time.*`) | https://www.joda.org/joda-time/key_format.html                                                             |
| SpEL collection projection (`.![ ]`)         | https://docs.spring.io/spring-framework/reference/core/expressions/language-ref/collection-projection.html |

## Group rules

| Topic                                       | URL                                                                                                |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| About group rules                           | https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-about-group-rules.htm    |
| Create group rules                          | https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-create-group-rules.htm   |
| Edit group rules                            | https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-edit-group-rules.htm     |
| Group rule best practices (cascading rules) | https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-group-rules-best.htm     |
| Manually managed vs rule-managed members    | https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-group-users-manually.htm |
| Rule limitations (KB)                       | https://support.okta.com/help/s/article/okta-group-rule-limitations-and-restrictions               |
| Rule exceptions (KB)                        | https://support.okta.com/help/s/article/Group-Rule-Exceptions                                      |
| Group rule lifecycle and API calls          | the `okta-api` skill → `references/groups-and-rules.md`                                            |

## Profile mappings and usernames

| Topic                                                  | URL                                                                                                                          |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| Mapping expressions (bindings per direction)           | https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-attribute-mappings-expressions.htm                 |
| About attribute mappings                               | https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-about-attribute-mappings.htm                       |
| Map attributes                                         | https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-map-attributes.htm                                 |
| Map attributes for provisioning (types, enum failures) | https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-map-attributes-provisioning.htm                    |
| Selective profile push (create vs create-and-update)   | https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-about-selective-profile-push.htm                   |
| Attribute-level sourcing                               | https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-about-attribute-sourcing.htm                       |
| Profile sourcing                                       | https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-about-profile-sourcing.htm                         |
| Profile attributes and reserved names                  | https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-about-profiles.htm                                 |
| Custom uniqueness                                      | https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-about-custom-uniqueness.htm                        |
| Username expressions and overrides                     | https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-about-expressions.htm                              |
| Override an app username                               | https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-override-app-username.htm                          |
| Auto-update app usernames                              | https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-auto-update-app-username.htm                       |
| Override mapping at assignment (EA)                    | https://help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-override-app-mapping.htm                           |
| AD field mappings                                      | https://help.okta.com/oie/en-us/content/topics/directory/directory_ad_field_mappings.htm                                     |
| Workday provisioning and mappings                      | https://help.okta.com/oie/en-us/content/topics/provisioning/workday/workday-provisioning.htm                                 |
| IdP profile mappings                                   | https://help.okta.com/oie/en-us/content/topics/security/idp-config-ud-mappings.htm                                           |
| Smart Card IdP username expressions                    | https://help.okta.com/en-us/content/topics/security/idp-smart-card-expre-lang.htm                                            |
| External IdP concepts (JIT, account link)              | https://developer.okta.com/docs/concepts/identity-providers/                                                                 |
| IdP null attribute handling (KB)                       | https://support.okta.com/help/s/article/user-attribute-value-is-not-cleared-when-idp-sends-null-or-empty-value-for-attribute |

## Claims and tokens

| Topic                                                | URL                                                                                       |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Customize tokens returned from Okta                  | https://developer.okta.com/docs/guides/customize-tokens-returned-from-okta/main/          |
| Groups claim (org and custom AS; thin vs fat tokens) | https://developer.okta.com/docs/guides/customize-tokens-groups-claim/main/                |
| Dynamic allowlist (`Groups.*`)                       | https://developer.okta.com/docs/guides/customize-tokens-dynamic/main/                     |
| Static allowlist (`getFilteredGroups`)               | https://developer.okta.com/docs/guides/customize-tokens-static/main/                      |
| Authorization server: claims, scopes, Token Preview  | https://developer.okta.com/docs/guides/customize-authz-server/main/                       |
| OAuth claims concepts                                | https://developer.okta.com/docs/concepts/oauth-claims/                                    |
| Federated claims (new app claims, OIE EL)            | https://developer.okta.com/docs/guides/federated-claims/main/                             |
| Federated claims overview (help)                     | https://help.okta.com/oie/en-us/content/topics/apps/federated-claims-overview.htm         |
| SAML attribute statements                            | https://help.okta.com/en-us/content/topics/apps/define-attribute-statements.htm           |
| SAML group attribute statements                      | https://help.okta.com/oie/en-us/content/topics/apps/define-group-attribute-statements.htm |
| Authentication context (`session.amr`) in SAML       | https://help.okta.com/en-us/content/topics/apps/pass-authn-context.htm                    |
| OIDC app integration (groups claim filter)           | https://help.okta.com/oie/en-us/content/topics/apps/apps_app_integration_wizard_oidc.htm  |
| Token inline hook (modifying claims outside EL)      | https://developer.okta.com/docs/guides/token-inline-hook/main/                            |

## Identity Engine policies

| Topic                                                                | URL                                                                                                                                                                                                                  |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Add an app sign-in policy rule                                       | https://help.okta.com/oie/en-us/content/topics/identity-engine/policies/add-app-sign-on-policy-rule.htm                                                                                                              |
| Device attributes in custom expressions                              | https://help.okta.com/oie/en-us/content/topics/identity-engine/devices/el-device-attributes.htm                                                                                                                      |
| Custom expressions with FastPass                                     | https://help.okta.com/oie/en-us/content/topics/identity-engine/devices/el-add-to-asop.htm                                                                                                                            |
| EDR vendor signals                                                   | https://help.okta.com/oie/en-us/content/topics/identity-engine/devices/edr-integration-available-signals.htm                                                                                                         |
| Behavior detection in policy rules                                   | https://help.okta.com/oie/en-us/Content/Topics/security/behavior-detection/about-behavior-policy-rule.htm                                                                                                            |
| Device context guide                                                 | https://developer.okta.com/docs/guides/device-context/main/                                                                                                                                                          |
| Okta account management policy                                       | https://developer.okta.com/docs/guides/okta-account-management-policy/main/                                                                                                                                          |
| — enrollment / recovery / first phishing-resistant / password expiry | https://help.okta.com/oie/en-us/content/topics/identity-engine/policies/oamp-configure-enroll.htm (siblings: `oamp-configure-account-recovery`, `oamp-configure-first-pr-enrollment`, `oamp-enable-password-expiry`) |
| Dynamic IdP routing rules                                            | https://help.okta.com/oie/en-us/content/topics/security/dynamic-routing-rules.htm                                                                                                                                    |
| Office 365 custom client filter (`request.userAgent`)                | https://help.okta.com/oie/en-us/content/topics/apps/office365/custom-client-filter.htm                                                                                                                               |

## Okta Identity Governance

| Topic                                    | URL                                                                                                     |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Access certification expression examples | https://help.okta.com/en-us/content/topics/identity-governance/access-certification/iga-el-examples.htm |
| Entitlement policy rule examples         | https://help.okta.com/oie/en-us/content/topics/identity-governance/em/policy-rule-el-examples.htm       |
| Create an entitlement policy             | https://help.okta.com/en-us/content/topics/identity-governance/em/create-entitlement-policy.htm         |

## Not covered by this skill (link only)

| Topic                                                 | URL                                                                        |
| ----------------------------------------------------- | -------------------------------------------------------------------------- |
| Event hook filters (a SpEL-style filter, not Okta EL) | https://developer.okta.com/docs/concepts/event-hooks/                      |
| Okta Workflows (its own function cards, not EL)       | https://help.okta.com/wf/en-us/content/topics/workflows/workflows-main.htm |
