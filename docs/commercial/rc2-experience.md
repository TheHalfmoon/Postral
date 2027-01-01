# RC2 customer experience findings

[Hosted browser run](https://github.com/TheHalfmoon/Postral/actions/runs/53170997621) · [Driver](../../commercial/browser/journeys.cjs) · [Operator procedure](operations.md)

English and Arabic were exercised at 1366 and 375 pixels using fresh Chromium contexts, real Next and Nest servers, PostgreSQL and synthetic customer accounts. The Cloud workflow captures six screens per profile. The artifact lasts one day. Two inspected frames are preserved below. They contain no live account data.

## Discovery and setup

![English desktop landing screen](../../evidence/P20/en-1366-home.png)

The public [reference](https://postiz.com/) emphasizes agent workflows and scheduling. Its [pricing](https://postiz.com/pricing) advertised an entry price of $29 and a seven-day trial during this review. Postral presents its own illustrative offer and fourteen-day trial. The public-site check covered navigation, plan details and the sign-up handoff. Equivalence to private competitor screens has not been established.

The browser followed registration, duplicate handling, activation, language selection, workspace and account setup. A synthetic issuer then exercised upgrading, downgrading, grace, renewal, refund and cancellation. The subscription refresh now updates the workspace banner and usage after changes. Unavailable quotes cannot start a payment. Follow the [eligibility findings](../../commercial/payment/eligibility.md) before enabling a sandbox adapter.

## Approval and scheduling

![Arabic approval showing chronological UTC order](../../evidence/P20/ar-375-approval.png)

The [initial frame set](https://github.com/TheHalfmoon/Postral/actions/runs/53168775704) exposed a UTC timestamp rendered with the zone first on Arabic phones. The global RTL rule overrode explicit time direction. The [repair](https://github.com/TheHalfmoon/Postral/commit/d112fcb8) exempts time elements and the driver now checks computed direction. The new frame shows year, month, day, time and zone in reading order. Both reserved slots remain held. A reserved slot is never a publication receipt.

## Limits and follow-up

The full browser suite also exercises media conversion, draft recovery, team access, reviews, delivery history, Studio, analytics and operator permissions. Only the selected frames received visual inspection. Customer CLI and MCP require separate authorization evidence. A local language model protocol fixture does not establish generation quality. A granted social account, independent device testing, provider reconciliation and payment statements remain outstanding. The public marketing offer and authenticated preview still need a complete accessibility and product review before launch.
