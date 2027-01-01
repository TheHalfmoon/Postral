# Channel setup for authorized test accounts

[Founder actions](founder-actions.md) · [Interactive setup](founder-actions.html) · [Operation evidence](channels.json)

No live qualification or provider sandbox run is recorded. Each section lists the intended account, developer application, review and business checks, then the adapter's static declarations. Verify actual consent scopes and tenant eligibility at the linked portal before granting access. Conditional and dynamically requested permissions may differ. No webhook is authorized by these instructions. Configure none for the outbound test until a receiver, signature verification, replay policy and event requirements have been reviewed. Replace the origin placeholder with the exact HTTPS frontend origin. Verify callback variants for mobile and custom deployments. Leave unneeded optional keys unset. Never source this list wholesale.

Review of public documentation found [metered X access](https://docs.x.com/x-api/getting-started/pricing), [Google Business Profile prerequisites](https://developers.google.com/my-business/content/prereqs), [restricted unaudited YouTube uploads](https://developers.google.com/youtube/v3/docs/videos/insert), [TikTok posting review](https://developers.tiktok.com/doc/content-posting-api-get-started/), [Whop sandbox keys](https://dev.whop.com/) and [legacy Medium limitations](https://github.com/Medium/medium-api-docs). Other links include dynamic consoles and service entry points. Hashnode and VK portal access could not be verified. Review and fees marked unknown require first-party confirmation. Do not assume a free tier.

## bluesky

[PDS account and app password](https://docs.bsky.app/) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/bluesky.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-11 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Dedicated test handle, permitted PDS service and app password. Confirm actor DID and AppView visibility. Confirm PDS moderation policy.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **customFields**. Service, Identifier, Password.
- Callback **Verify connection method before registration**. Follow the common webhook policy above.
- Configuration **No direct adapter environment keys**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## devto

[Author API key](https://developers.forem.com/api/) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/dev.to.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-19 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Authorized test author API key and rights to the selected organization if publishing there. Validate organization publishing role.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **customFields**. API key.
- Callback **Verify connection method before registration**. Follow the common webhook policy above.
- Configuration **No direct adapter environment keys**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## discord

[Guild bot application](https://discord.com/developers/applications) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/discord.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-13 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Registered OAuth application and bot installed in a test server with access to the selected channel and attachment permissions. Check bot verification and privileged intents.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **generateAuthUrl**. identify, guilds.
- Callback **{FRONTEND_URL}/integrations/social/discord**. Follow the common webhook policy above.
- Configuration **DISCORD_BOT_TOKEN_ID, DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## dribbble

[Designer OAuth application](https://developer.dribbble.com/) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/dribbble.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-20 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Approved OAuth upload client and test designer with shot upload rights. Verify the credentials used on the authorization and exchange paths agree. Confirm upload access.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **generateAuthUrl**. public, upload.
- Callback **{FRONTEND_URL}/integrations/social/dribbble**. Follow the common webhook policy above.
- Configuration **DRIBBBLE_CLIENT_ID, DRIBBBLE_CLIENT_SECRET**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## facebook

[Page manager via Meta app](https://developers.facebook.com/docs/pages-api/) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/facebook.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-03 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Registered Meta app, authorized Page manager and selected Page token. Verify Page discovery, post management, engagement and insights permissions separately. Check advanced access and business verification.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **generateAuthUrl**. pages_show_list, business_management, pages_manage_posts, pages_manage_engagement, pages_read_engagement, read_insights.
- Callback **{FRONTEND_URL}/integrations/social/facebook**. Follow the common webhook policy above.
- Configuration **AUTOMATIONS_VERIFY_TOKEN, FACEBOOK_APP_ID, FACEBOOK_APP_SECRET**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## gmb

[Business Profile project](https://developers.google.com/my-business/content/prereqs) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/gmb.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-15 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Enabled Business Profile API project, OAuth client and a managed test location eligible for local posts. Request API access and verify business location.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **generateAuthUrl**. https://www.googleapis.com/auth/userinfo.profile, https://www.googleapis.com/auth/userinfo.email, https://www.googleapis.com/auth/business.manage.
- Callback **{FRONTEND_URL}/integrations/social/gmb**. Follow the common webhook policy above.
- Configuration **GOOGLE_GMB_CLIENT_ID, GOOGLE_GMB_CLIENT_SECRET, YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## hashnode

[Publication author token](https://apidocs.hashnode.com/) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/hashnode.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-18 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Authorized test author API key and writable publication ID. Check cover image reachability. Confirm publication membership.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **customFields**. API key.
- Callback **Verify connection method before registration**. Follow the common webhook policy above.
- Configuration **No direct adapter environment keys**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## instagram

[Professional account linked to Page](https://developers.facebook.com/docs/instagram-platform/) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/instagram.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-04 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Meta app with Instagram publishing access, a professional account linked to an authorized Page and externally retrievable test media. Review publishing scopes and business verification.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **generateAuthUrl**. instagram_basic, pages_show_list, pages_read_engagement, business_management, instagram_content_publish, instagram_manage_comments, instagram_manage_insights.
- Callback **{FRONTEND_URL}/integrations/social/instagram**. Follow the common webhook policy above.
- Configuration **FACEBOOK_APP_ID, FACEBOOK_APP_SECRET**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## instagram-standalone

[Professional account via Instagram Login](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/instagram.standalone.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-04 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Instagram login app, eligible professional account, business publishing grant and retrievable test media. Review advanced access and business verification.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **generateAuthUrl**. instagram_business_basic, instagram_business_content_publish, instagram_business_manage_comments, instagram_business_manage_insights.
- Callback **{FRONTEND_URL}/integrations/social/instagram-standalone**. Follow the common webhook policy above.
- Configuration **INSTAGRAM_APP_ID, INSTAGRAM_APP_SECRET**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## kick

[Channel OAuth application](https://dev.kick.com/) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/kick.provider.ts) · No paired worker receipt · Sandbox and live unqualified

- CP-12-20 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Registered application and a permitted broadcaster or chat identity on a controlled channel. Confirm chat permission and channel policy.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **generateAuthUrl**. chat:write, user:read, channel:read.
- Callback **{FRONTEND_URL}/integrations/social/kick**. Follow the common webhook policy above.
- Configuration **KICK_CLIENT_ID, KICK_SECRET**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## lemmy

[Instance user](https://join-lemmy.org/docs/) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/lemmy.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-20 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Approved instance, dedicated account and a test community accepting the requested submission type. Check community posting permissions.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **customFields**. Service, Identifier, Password.
- Callback **Verify connection method before registration**. Follow the common webhook policy above.
- Configuration **No direct adapter environment keys**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## linkedin

[Member OAuth application](https://www.linkedin.com/developers/apps) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/linkedin.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-01 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Registered OAuth app, test member and member post grant. Confirm member identity and separate analytics access. Enable Sign In and Share products.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **generateAuthUrl**. openid, profile, w_member_social, r_basicprofile, rw_organization_admin, w_organization_social, r_organization_social.
- Callback **{FRONTEND_URL}/integrations/social/linkedin**. Follow the common webhook policy above.
- Configuration **LINKEDIN_CLIENT_ID, LINKEDIN_CLIENT_SECRET**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## linkedin-page

[Company administrator OAuth application](https://www.linkedin.com/developers/apps) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/linkedin.page.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-02 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Registered OAuth app with organization posting entitlement and a test Page administrator. Verify the managed organization URN and statistics grant. Request Community Management access and organization verification.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **generateAuthUrl**. openid, profile, w_member_social, r_basicprofile, rw_organization_admin, w_organization_social, r_organization_social.
- Callback **{FRONTEND_URL}/integrations/social/linkedin-page**. Follow the common webhook policy above.
- Configuration **LINKEDIN_CLIENT_ID, LINKEDIN_CLIENT_SECRET**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## listmonk

[Instance API user](https://listmonk.app/docs/apis/apis/) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/listmonk.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-20 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Authorized test server, scoped user and isolated list. Block mail transport during qualification. Check campaign rights and consent.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **customFields**. URL, Username, Password.
- Callback **Verify connection method before registration**. Follow the common webhook policy above.
- Configuration **No direct adapter environment keys**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## mastodon

[Instance application](https://docs.joinmastodon.org/methods/apps/) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/mastodon.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-12 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Authorized test account on mastodon.social and a registered app granting profile and write:statuses. Obtain separate publication approval. Confirm instance rules and allowed redirect.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **generateAuthUrl**. write:statuses, profile, write:media.
- Callback **{FRONTEND_URL}/integrations/social/mastodon**. Follow the common webhook policy above.
- Configuration **MASTODON_CLIENT_ID, MASTODON_CLIENT_SECRET, MASTODON_URL**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## mastodon-custom

[Custom instance application](https://docs.joinmastodon.org/methods/apps/) · [Unregistered adapter](../../libraries/nestjs-libraries/src/integrations/social/mastodon.custom.provider.ts) · No paired worker receipt · Sandbox and live unqualified

- CP-12-12 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Adapter is unregistered. Review instance origin and egress controls before registration. Requires its own app and instance test user. Resolve disabled registration before onboarding.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **generateAuthUrl**. generateAuthUrl.
- Callback **Verify connection method before registration**. Follow the common webhook policy above.
- Configuration **MASTODON_URL**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## medium

[Existing author integration](https://github.com/Medium/medium-api-docs) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/medium.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-17 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Existing authorized integration token and author or publication rights. Verify current token availability before relying on this path. Confirm legacy access before offering connection.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **customFields**. API key.
- Callback **Verify connection method before registration**. Follow the common webhook policy above.
- Configuration **No direct adapter environment keys**.
- Sandbox **No sandbox documented by provider**. Cost **Confirm price and quota**.

## mewe

[Partner application](https://mewe.com/) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/mewe.provider.ts) · No paired worker receipt · Sandbox and live unqualified

- CP-12-20 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Authorized application, confirmed API host and test identity permitted to post at the chosen destination. Obtain current partner API terms.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **generateAuthUrl**. generateAuthUrl.
- Callback **{FRONTEND_URL}/integrations/social/mewe**. Follow the common webhook policy above.
- Configuration **MEWE_API_KEY, MEWE_APP_ID, MEWE_HOST**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## moltbook

[Registered agent](https://www.moltbook.com/skill.md) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/moltbook.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-20 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Authorized agent API key, confirmed claim status and access to the chosen community. Confirm owner verification and automated posting policy.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **isWeb3**. isWeb3.
- Callback **Verify connection method before registration**. Follow the common webhook policy above.
- Configuration **No direct adapter environment keys**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## nostr

[Isolated signing identity](https://github.com/nostr-protocol/nips) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/nostr.provider.ts) · No paired worker receipt · Sandbox and live unqualified

- CP-12-20 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Disposable test signer and an isolated authorized relay. Do not import a personal signing key. Check relay permissions and cost.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **customFields**. Nostr private key.
- Callback **Verify connection method before registration**. Follow the common webhook policy above.
- Configuration **No direct adapter environment keys**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## pinterest

[Business application](https://developers.pinterest.com/apps/) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/pinterest.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-09 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- OAuth app with board and pin grants, controlled writable board and authorized media. Review trial and standard access.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **generateAuthUrl**. boards:read, boards:write, pins:read, pins:write, user_accounts:read.
- Callback **{FRONTEND_URL}/integrations/social/pinterest**. Follow the common webhook policy above.
- Configuration **PINTEREST_CLIENT_ID, PINTEREST_CLIENT_SECRET**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## reddit

[Web OAuth application](https://developers.reddit.com/) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/reddit.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-10 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Registered OAuth client, dedicated account with submit access and a permitted test community. Verify flair rules. Obtain explicit commercial data access terms.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **generateAuthUrl**. read, identity, submit, flair, history.
- Callback **{FRONTEND_URL}/integrations/social/reddit**. Follow the common webhook policy above.
- Configuration **REDDIT_CLIENT_ID, REDDIT_CLIENT_SECRET**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## skool

[Community administrator](https://www.skool.com/) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/skool.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-20 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Compatible browser extension, signed-in test member and a controlled community with posting rights. Confirm supported posting API and agreement.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **isChromeExtension**. isChromeExtension.
- Callback **Verify connection method before registration**. Follow the common webhook policy above.
- Configuration **No direct adapter environment keys**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## slack

[Workspace application](https://api.slack.com/apps) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/slack.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-20 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Registered OAuth app installed on a test workspace with channel discovery and chat grants. Confirm bot membership. Check admin installation and distribution review.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **generateAuthUrl**. channels:read, chat:write, users:read, channels:join, chat:write.customize.
- Callback **{FRONTEND_URL}/integrations/social/slack**. Follow the common webhook policy above.
- Configuration **SLACK_ID, SLACK_SECRET**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## telegram

[Bot and channel administrator](https://core.telegram.org/bots/api) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/telegram.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-14 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Authorized bot and a dedicated chat or channel accepting bot messages. Confirm channel administrator and media permissions. Authorize posting to isolated channel.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **isWeb3**. isWeb3.
- Callback **Verify connection method before registration**. Follow the common webhook policy above.
- Configuration **TELEGRAM_TOKEN**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## threads

[Threads use case in Meta app](https://developers.facebook.com/docs/threads/) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/threads.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-05 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Registered Threads app, test profile and content publishing grant. Insights access and test media reachability require separate checks. Confirm app review and business verification.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **generateAuthUrl**. threads_basic, threads_content_publish, threads_manage_replies, threads_manage_insights, threads_profile_discovery.
- Callback **{FRONTEND_URL}/integrations/social/threads**. Follow the common webhook policy above.
- Configuration **THREADS_APP_ID, THREADS_APP_SECRET**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## tiktok

[Creator posting application](https://developers.tiktok.com/doc/content-posting-api-get-started/) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/tiktok.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-07 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Approved Content Posting API client, creator grant, current privacy options and upload rights. Check test visibility restrictions. Request Direct Post audit and review consent UX.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **generateAuthUrl**. video.list, user.info.basic, video.publish, video.upload, user.info.profile, user.info.stats.
- Callback **{FRONTEND_URL}/integrations/social/tiktok**. Follow the common webhook policy above.
- Configuration **TIKTOK_CLIENT_ID, TIKTOK_CLIENT_SECRET**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## tiktok-business

[Business API application](https://business-api.tiktok.com/portal) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/tiktok.business.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-07 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Separate business API application, eligible business identity and approved posting and reporting access. Confirm organic publishing approval and business identity.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **generateAuthUrl**. user.info.basic, user.info.username, user.info.stats, video.list, video.upload, video.publish, user.insights.
- Callback **{FRONTEND_URL}/integrations/social/tiktok-business/**. Follow the common webhook policy above.
- Configuration **TIKTOK_BUSINESS_CLIENT_ID, TIKTOK_BUSINESS_CLIENT_SECRET**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## tumblr

[Blog OAuth client](https://www.tumblr.com/oauth/apps) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/tumblr.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-20 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Registered OAuth client and a test blog writable by the selected identity. Confirm target blog rights.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **generateAuthUrl**. write, offline_access.
- Callback **{FRONTEND_URL}/integrations/social/tumblr**. Follow the common webhook policy above.
- Configuration **TUMBLR_CLIENT_ID, TUMBLR_CLIENT_SECRET**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## twitch

[Chat OAuth application](https://dev.twitch.tv/console/apps) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/twitch.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-20 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Registered application and test chat identity authorized for the selected broadcaster and requested moderation action. Confirm channel moderation and bot limits.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **generateAuthUrl**. user:write:chat, user:read:chat, moderator:manage:announcements.
- Callback **{FRONTEND_URL}/integrations/social/twitch**. Follow the common webhook policy above.
- Configuration **TWITCH_CLIENT_ID, TWITCH_CLIENT_SECRET**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## vk

[VK ID application](https://dev.vk.com/) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/vk.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-20 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Registered VK ID application, authorized test wall and granted wall posting permissions. Confirm wall posting rights and app moderation.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **generateAuthUrl**. vkid.personal_info, email, wall, status, docs, photos, video.
- Callback **{FRONTEND_URL}/integrations/social/vk**. Follow the common webhook policy above.
- Configuration **VK_ID**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## whop

[Whop application](https://dev.whop.com/) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/whop.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-20 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Registered app and authorized test experience with writable forum access. Review company permissions and distribution terms.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **generateAuthUrl**. openid, profile, email, forum:post:create, forum:read, company:basic:read.
- Callback **{FRONTEND_URL}/integrations/social/whop**. Follow the common webhook policy above.
- Configuration **WHOP_CLIENT_ID**.
- Sandbox **Sandbox documented**. Cost **Confirm price and quota**.

## wordpress

[Site author application password](https://developer.wordpress.org/rest-api/) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/wordpress.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-16 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Dedicated test site with REST enabled and an application password for a scoped author. Confirm media and post permissions. Confirm HTTPS and media capability.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **customFields**. Domain URL, Username, Password.
- Callback **Verify connection method before registration**. Follow the common webhook policy above.
- Configuration **No direct adapter environment keys**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## wrapcast

[Farcaster signer](https://docs.neynar.com/) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/farcaster.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-20 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Approved Farcaster test identity, configured Neynar app and authorized signer. Leave paid sponsorship disabled. Verify signer custody and service pricing.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **isWeb3**. isWeb3.
- Callback **Verify connection method before registration**. Follow the common webhook policy above.
- Configuration **NEYNAR_APP_FID, NEYNAR_APP_MNEMONIC, NEYNAR_CLIENT_ID, NEYNAR_SECRET_KEY, NEYNAR_SPONSOR_SIGNERS**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.

## x

[Developer project with user access](https://docs.x.com/x-api/getting-started/pricing) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/x.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-06 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Registered developer app and test user with write access for the selected OAuth version. Check media, analytics and no-cost API availability independently. Metered credits. Check write and media prices before use.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **generateAuthUrl**. tweet.read, tweet.write, users.read, media.write, like.read, offline.access.
- Callback **{FRONTEND_URL}/integrations/social/x**. Follow the common webhook policy above.
- Configuration **DISABLE_X_ANALYTICS, STRIP_LINKS_FROM_X_POSTS, X_API_KEY, X_API_SECRET, X_CLIENT_ID, X_CLIENT_SECRET, X_OAUTH_VERSION, X_URL**.
- Sandbox **Unconfirmed**. Cost **Metered credits**.

## youtube

[YouTube Data API project](https://developers.google.com/youtube/v3/docs/videos/insert) · [Registered adapter](../../libraries/nestjs-libraries/src/integrations/social/youtube.provider.ts) · Worker receipt verified offline · Sandbox and live unqualified

- CP-12-08 · CP-12-21 · CP-12-25 · CG10 · CG14 · CG15. Required only to offer this channel.
- Google OAuth project with Data API enabled, owned test channel and upload scope. Confirm processing quota and separate Analytics API access. Verify OAuth and upload audit for public visibility.
- Approve one disposable account for consent and revocation. Grant only the permissions being tested. Verify expiration, reconnection, isolated delivery, receipt ownership and dated metrics before requesting any live write. Keep credentials in the test host's secret manager. Use the offline harness until account and cost eligibility are confirmed.
- Method **generateAuthUrl**. https://www.googleapis.com/auth/userinfo.profile, https://www.googleapis.com/auth/userinfo.email, https://www.googleapis.com/auth/youtube, https://www.googleapis.com/auth/youtube.force-ssl, https://www.googleapis.com/auth/youtube.readonly, https://www.googleapis.com/auth/youtube.upload, https://www.googleapis.com/auth/youtubepartner, https://www.googleapis.com/auth/yt-analytics.readonly.
- Callback **{FRONTEND_URL}/integrations/social/youtube**. Follow the common webhook policy above.
- Configuration **YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET**.
- Sandbox **Unconfirmed**. Cost **Confirm price and quota**.
