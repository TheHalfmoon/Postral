# Founder action center

[Offline bilingual dashboard](founder-actions.html) · [Channel setup](provider-setup.md) · [Gates](readiness.md)

Each decision below is mandatory only for the indicated launch scope. Development with local fixtures may continue. No provider or payment write is authorized. Keep proof of authority, identity documents and settlement details in a restricted company record. Share only a redacted decision, scope and expiry with engineering. Use a secret manager and short-lived test grants. Never put secrets in GitHub issues, commits, dashboard fields or screenshots. Rotate test credentials after the exercise.

| Dependency | Required before | Founder decision and purpose | Remaining engineering | Cost and alternative |
| --- | --- | --- | --- | --- |
| [Social accounts](provider-setup.md) | Per channel | Select release channels and authorize separate test tenants and minimum scopes | Validate consent, revocation, worker receipts and recovery | Provider fees vary. Local contracts are free |
| [Payment eligibility](https://docs.moyasar.com/) | Paid plans | Check merchant and settlement eligibility and authorize test keys only | Reconcile signed sandbox events and portal changes | Check processing terms. Start with local ledger at no cost |
| [Legal entity](https://stripe.com/global) | Paid plans | Identify the contracting country, entity and tax owner privately | Set invoice, retention and privacy rules for that jurisdiction | Jurisdiction dependent. No substitute for legal eligibility |
| [Hosting](https://www.hetzner.com/cloud/) | Hosted launch | Approve primary and independent recovery regions and a budget cap | Test sustained load and restore on a separate host | See measured model. Local rehearsal is free |
| [Domain](https://lookup.icann.org/) | Hosted launch | Choose a controlled domain and DNS administrator for trusted redirects | Verify TLS, cookies and callbacks against published hosts | Registrar quote or existing subdomain |
| [Transactional email](https://aws.amazon.com/ses/pricing/) | Hosted launch | Choose a verified sending domain and responsible mailbox for activation | Check SPF, DKIM, DMARC, bounces and recovery delivery | Volume pricing. Local mail capture is free |
| [Mobile distribution](https://developer.apple.com/programs/) | Mobile only | Provide evidence of source rights, device access and store ownership | Build and test pairing, permissions and revocation on devices | Check store fees. Emulators cover development only |
| [Application signing](https://learn.microsoft.com/en-us/windows/apps/develop/smart-app-control/code-signing-for-smart-app-control) | Binary release | Designate signing authority and protected CI identities | Validate installer trust, updates and rollback | Certificate quote. Unsigned internal tests are free |
| [Support](support.md) | Hosted launch | Name an on-call owner and private escalation channel for incidents | Rehearse response, customer notification and closure | Staff time. Reuse an approved private mailbox |
| [Release authorization](readiness.md) | All public releases | Approve exact revision, scope and rollback owner after evidence review | Recheck every gate and corresponding source before release | No approval fee. Keep testing privately |

See [provider eligibility and request boundaries](../../commercial/payment/eligibility.md). For Saudi merchant evaluation, check [Moyasar test support](https://docs.moyasar.com/) and obtain a written eligibility decision. Confirm the actual contracting country against each provider's onboarding rules. A supported currency alone cannot establish eligibility. Also check [Android distribution](https://support.google.com/googleplay/android-developer/answer/6112435) and [Apple signing](https://developer.apple.com/support/certificates/). Support and release decisions are internal. See the [official repository](https://github.com/TheHalfmoon/Postral) for evidence only.
