"""Supervise Chromium inside the isolated stack. Only fixed progress fields leave this process."""
from pathlib import Path
from datetime import datetime, timedelta, timezone
import hashlib
import json
import os
import re
import selectors
import subprocess as sp
from journey import WEB, request, api

TAGS = [f'{lang}-{width}' for lang in ('en', 'ar') for width in (1366, 375)]
PROGRESS = {
    'discovery': 'public links, prices, trial and limits',
    'account': 'registration, duplicate refusal, SMTP activation, trial replay and workspace reload',
    'contribution': 'private image assignment, matching WebP digest, frozen text and owner approval',
    'team': 'two accounts, seat refusal, single acceptance, removal and revoked invitation denial',
    'popup-import': 'offline popup, scoped import, rejection and explicit review',
    'revision': 'paired channels, two tabs, isolated edit and stale approval denial',
    'membership': 'revoked membership, refused cross-tenant enrollment and single audit',
    'closure': 'personal trial deletion, content removal, shared account refusal and stale session denied after restart',
    'preferences': 'personal name, bio and email settings, stale and revoked edits refused, one audit after restart',
    'persistence': 'two separate approvals, queue limit denial and retry, UTC holds, media digest, cookies and restart',
    'operator': 'persisted history, redacted diagnosis, durable incident, revoked access and no retry',
    'clients': 'two workspace switches, scoped drafts, 7 and 30 day reports from isolated Mastodon reads, zero and missing counts',
    'export': 'two downloaded workspace archives, scoped drafts and synthetic metrics, image digest and foreign data exclusion',
    'studio': 'loopback campaign response, explicit consent, workspace checks and edited draft without scheduling',
    'campaign': 'three reviewed proposals saved together, approval isolation, edit invalidation and zero dispatch',
    'studio-tools': 'consented prompt variants, readback, quota exhaustion and no implicit saves',
    'returning': 'returning login and trial expiry',
    'documents': 'issuer PDF invoice and receipt checks, amount, currency, ownership and digest',
    'analytics': 'Google Business and Threads account reads, daily pagination, history, CSV, reconnection and tenant scoping',
    'recovery': 'local mail recovery, concurrent reset, prior session and password invalidation',
    'billing-cycle': 'fixture upgrade, downgrade, grace, renewal, refund, cancellation, replay and statement check',
    'origins': 'browser HTTP origins restricted to loopback site, web and API',
}


def exercise(messages, other, sql, restart):
    assert os.getpid() == 1 and os.geteuid() != 0
    env = {key: os.environ[key] for key in ('PATH', 'LANG', 'HOME', 'TMPDIR', 'TZ')}
    expected = [(key, tag) for tag in TAGS for key in PROGRESS]
    observed = []
    personal = {}
    statements = {}
    with sp.Popen(['node', 'commercial/browser/journeys.cjs', '--isolated'],
                  stdout=sp.PIPE, stdin=sp.PIPE, bufsize=0, stderr=sp.DEVNULL, env=env) as child:
        try:
            with selectors.DefaultSelector() as ready:
                ready.register(child.stdout, selectors.EVENT_READ)
                while True:
                    if not ready.select(timeout=150):
                        raise TimeoutError('Browser step timeout')
                    raw = child.stdout.readline(1024)
                    if not raw:
                        break
                    op, *fields = json.loads(raw)
                    if op == 'checkpoint':
                        name, = fields
                        assert re.fullmatch('close-[a-z-]{1,26}', name)
                        print(f'Chromium step {name}', flush=True)
                        continue
                    if op == 'denied':
                        assert len(fields)==3 and all(re.fullmatch('[a-z-]{1,36}',v) for v in fields)
                        print('Browser destination check', *fields, flush=True)
                        continue
                    if op == 'failed':
                        step, status, line = fields
                        assert re.fullmatch('[a-z-]{1,32}', step)
                        assert type(status) is int and type(line) is int
                        print(f'Browser failed at {step}, HTTP error {status}, journeys.cjs line {line}')
                        raise AssertionError('Browser assertion')
                    if op == 'complete':
                        assert observed == expected
                        break
                    if op in PROGRESS:
                        lang, width = fields
                        tag = f'{lang}-{width}'
                        assert tag in TAGS
                        observed.append((op, tag))
                        print(f'PASS Chromium {tag} | {PROGRESS[op]}')
                        continue
                    tag, = fields
                    assert tag in TAGS
                    result = control(op, tag, messages, other, sql, restart, personal, statements)
                    child.stdin.write((json.dumps(result) + '\n').encode())
                    child.stdin.flush()
            assert child.wait(timeout=25) == 0
            assert observed == expected
            assert not statements
        finally:
            if child.poll() is None:
                child.kill()


def document_fixture(tag, kind):
    """One-page, synthetic issuer fixture for the isolated workflow only."""
    line = f'TEST ONLY - {kind} {tag} - USD 29.00 - no payment or tax value'
    stream = f'BT /F1 11 Tf 48 720 Td ({line}) Tj ET\n'
    objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R '
        '/Resources << /Font << /F1 5 0 R >> >> >>',
        f'<< /Length {len(stream)} >>\nstream\n{stream}endstream',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ]
    pdf = '%PDF-1.4\n'
    offsets = []
    for i, body in enumerate(objects, 1):
        offsets.append(len(pdf))
        pdf += f'{i} 0 obj\n{body}\nendobj\n'
    start = len(pdf)
    pdf += 'xref\n0 6\n0000000000 65535 f \n'
    pdf += ''.join(f'{offset:010d} 00000 n \n' for offset in offsets)
    pdf += f'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{start}\n%%EOF\n'
    return pdf.encode('ascii')


def issuer_steps(tag, docs):
    """The expected statement comes from a synthetic issuer, never a database query."""
    first_end = datetime.now(timezone.utc) + timedelta(days=30)
    paid = first_end.isoformat(timespec='milliseconds')
    renewed = (first_end + timedelta(days=30)).isoformat(timespec='milliseconds')
    account = 'activation-' + tag
    rows = [
        dict(kind='activate', plan='professional', cycle='monthly', ends=paid, **docs),
        dict(kind='change', plan='business', cycle='monthly', ends=paid),
        dict(kind='change', plan='creator', cycle='monthly', ends=paid),
        dict(kind='failed'),
        dict(kind='renew', plan='creator', cycle='monthly', ends=renewed),
        dict(kind='refund', amountCents=500),
        dict(kind='cancel_at_end'),
        dict(kind='resume'),
        dict(kind='cancel'),
    ]
    return [dict(id=account if i == 1 else f'{account}-{i}', details=dict(subscription=account, **row))
            for i, row in enumerate(rows, start=1)]


def issuer_event(sql, org, events, sequence):
    event = events[sequence-1]
    args = dict(org=org, eid=event['id'], seq=str(sequence), payload=json.dumps(event['details']))
    apply = """SELECT postral.apply_event(:'org','fixture',:'eid',:'seq'::bigint,:'payload'::jsonb);"""
    assert sql(apply, **args) == 'applied'
    assert sql(apply, **args) == 'duplicate'
    if sequence == 8:
        # Before immediate cancellation replaces the deadline with server time,
        # check a complete issuer statement and a second one with a wrong refund.
        compare = """SELECT postral.compare_statement(:'org','fixture',:'account',:'ends'::timestamptz,
                     'active','creator','monthly',:'events'::jsonb);"""
        terms = dict(org=org, account=events[0]['id'], ends=events[4]['details']['ends'])
        clean = dict(status='ok', contractMismatch=False, eventDifferences=0, documentDifferences=0)
        current = events[:sequence]
        assert json.loads(sql(compare, events=json.dumps(current), **terms)) == clean
        current[5] = dict(current[5], details=dict(current[5]['details'], amountCents=501))
        assert json.loads(sql(compare, events=json.dumps(current), **terms)) == dict(
            clean, status='review', eventDifferences=1)


def control(op, tag, messages, other, sql, restart, personal, statements):
    email = f'browser-{tag}@example.invalid'
    if op == 'reset-audit':
        assert sql("""SELECT count(*) FROM postral.audit a JOIN "User" u ON a.actor=u.id
          WHERE a.org='platform' AND a.action='password-changed' AND a.target IS NULL
            AND u.email=:'email' AND u."sessionsValidAfter" IS NOT NULL;""",email=email)=='1'
        if tag.endswith('-375'):
            assert sql("""WITH changed AS (UPDATE "UserOrganization" m SET disabled=false
              FROM "User" u WHERE m."userId"=u.id AND u.email=:'email' AND m.disabled
              AND m.role='SUPERADMIN' RETURNING m."organizationId")
              SELECT count(*) FROM changed;""",email=email)=='1'
        return True
    if op == 'reset-inbox':
        message, = [m for m in messages if m['To'] == email and m['Subject'] == 'Reset your password']
        html = message.get_body(preferencelist=('html',)).get_content()
        link, = re.findall(re.escape(WEB) + r'/auth/forgot/[^"]+', html)
        return link
    if op == 'guest-inbox':
        email = f'guest-{tag}@example.invalid'
    if op in ('personal-inbox', 'personal-target', 'personal-content'):
        email = f'personal-{tag}@example.invalid'
    if op in ('inbox', 'guest-inbox', 'personal-inbox'):
        message, = [m for m in messages if m['To'] == email and m['Subject'] == 'Activate your account']
        html = message.get_body(preferencelist=('html',)).get_content()
        link, = re.findall(re.escape(WEB) + r'/auth/activate/[^"]+', html)
        return link
    if op in ('suspend','reactivate'):
        # One synthetic owner. Membership is read again by the retained
        # authorization middleware even when a valid cookie predates revocation.
        disabled='true' if op=='suspend' else 'false'
        tenant, = sql("""UPDATE "UserOrganization" uo SET disabled=:'disabled'::boolean
          FROM "User" u WHERE u.id=uo."userId" AND u.email=:'email' AND uo.role='SUPERADMIN'
            AND uo.disabled<>:'disabled'::boolean RETURNING uo."organizationId";""",
            email=email,disabled=disabled).splitlines()
        assert tenant and tenant!=other[1]
        if op=='reactivate':
            request('/commercial/trial',cookie=other[0],action='trial',
                    body={'name':'Wrong workspace','expectedOrg':tenant},status=409)
            assert sql("SELECT count(*) FROM postral.space WHERE org=:'org';",org=tenant)=='1'
            assert sql("SELECT count(*) FROM postral.audit WHERE org=:'org' AND action='trial';",org=tenant)=='1'
            assert not api('/commercial/overview',cookie=other[0])['spaces']
        return True
    org, = sql("""SELECT uo."organizationId" FROM "UserOrganization" uo
        JOIN "User" u ON u.id=uo."userId" WHERE u.email=:'email' AND u.activated
        AND NOT uo.disabled AND uo.role='SUPERADMIN';""", email=email).splitlines()
    assert org and org != other[1]
    channel = 'offline-' + tag
    if op in ('team-enable', 'team-reset'):
        # The disposable trial has one seat. Change only its plan for the
        # collaboration checks. No payment event or subscription is simulated.
        before, after = ('creator', 'professional') if op == 'team-enable' else ('professional', 'creator')
        assert sql("""UPDATE postral.contract SET plan=:'after' WHERE org=:'org'
            AND plan=:'before' AND state='trial' AND cycle='trial' AND provider IS NULL
            RETURNING org;""", org=org, before=before, after=after) == org
        assert sql("""SELECT count(*) FROM "UserOrganization" WHERE "organizationId"=:'org';""", org=org) == '1'
        return True
    if op == 'failure':
        # A synthetic archived rejection for support lookup. It has no live
        # delivery or provider grant, and cannot be consumed by a worker.
        assert not api('/commercial/history',cookie=other[0])['items']
        return sql("""INSERT INTO postral.delivery_archive
          (job,org,post,revision,space,brand,channel,actor,reviewer,scheduled_by,status,
           publish_at,consented_at,sending_at,finished_at)
          SELECT gen_random_uuid(),org,'past-'||channel,revision,space,brand,'past-'||channel,
            actor,actor,actor,'rejected',now(),now(),now(),now()
          FROM postral.dispatch WHERE org=:'org' AND channel=:'channel' RETURNING job;""",
          org=org,channel=channel)
    if op == 'operator-usage':
        counts=sql("""SELECT
          (SELECT count(*) FROM postral.workspace_media),
          (SELECT coalesce(sum(length(payload)),0) FROM postral.workspace_media),
          (SELECT count(*) FROM "Integration" WHERE NOT disabled AND "deletedAt" IS NULL),
          (SELECT count(*) FROM "Integration" WHERE NOT disabled AND "deletedAt" IS NULL AND "refreshNeeded"),
          count(*),count(*) FILTER (WHERE completed_at IS NOT NULL),
          count(*) FILTER (WHERE failed_at IS NOT NULL)
          FROM postral.draft_attempt WHERE reserved_at>current_timestamp-interval '1 day'
          AND reserved_at<=current_timestamp""")
        files,size,enabled,refresh,attempts,completed,failed=map(int,counts.split('|'))
        return dict(storage=dict(files=files,bytes=size),channels=dict(enabled=enabled,refresh=refresh),
                    studio=dict(attempts=attempts,completed=completed,failed=failed))
    if op == 'operator-inbox':
        address = f'operator-{tag}@example.invalid'
        mail, = [m for m in messages if m['To'] == address and m['Subject'] == 'Activate your account']
        body = mail.get_body(preferencelist=('html',)).get_content()
        link, = re.findall(re.escape(WEB) + r'/auth/activate/[^"]+', body)
        return link
    if op in ('grant','revoke'):
        enabled = 'true' if op == 'grant' else 'false'
        actor, = sql('''UPDATE "User" u SET "isSuperAdmin"=:'enabled'::boolean
          WHERE email=:'operator' AND activated AND "isSuperAdmin"<>:'enabled'::boolean
            AND NOT EXISTS (SELECT FROM "UserOrganization" m
              WHERE m."userId"=u.id AND m."organizationId"=:'org') RETURNING id;''',
          operator=f'operator-{tag}@example.invalid',org=org,enabled=enabled).splitlines()
        assert sql('''SELECT count(*) FROM "User" WHERE email=:'email'
          AND id<>:'actor' AND NOT "isSuperAdmin";''',email=email,actor=actor)=='1'
        expected = '0' if op == 'grant' else '1'
        assert sql("""SELECT count(*) FROM postral.audit WHERE org='platform'
          AND actor=:'actor' AND action='inspect-operations' AND target IS NULL;""",actor=actor) == expected
        assert sql("""SELECT count(*) FROM postral.publication_incident i JOIN postral.audit a
          ON a.org=i.org AND a.actor=i.actor AND a.target=i.id::text
          WHERE i.actor=:'actor' AND i.org=:'org' AND i.observed='rejected'
            AND i.phase='closed' AND a.action='incident-opened'
            AND (SELECT array_agg(t.action ORDER BY t.id) FROM postral.audit t WHERE t.org=i.org
              AND t.target=i.id::text AND t.action<>'incident-read')=
                ARRAY['incident-opened','incident-reviewing','owner-hold-agreed','incident-closed']
            AND EXISTS (SELECT FROM postral.audit t JOIN "User" u ON u.id=t.actor
              WHERE t.org=i.org AND t.target=i.id::text AND t.action='owner-hold-agreed'
                AND t.actor<>i.actor AND u.email=:'email')
            AND (SELECT count(*) FROM postral.audit t WHERE t.org=i.org AND t.actor=i.actor
              AND t.target=i.id::text AND t.action='incident-reviewing')=1
            AND (SELECT count(*) FROM postral.audit t WHERE t.org=i.org AND t.actor=i.actor
              AND t.target=i.id::text AND t.action='incident-closed')=1;""",actor=actor,org=org,email=email)==expected
        assert sql("""SELECT count(*) FROM postral.audit a JOIN postral.delivery_archive h
          ON h.org=a.org AND h.job::text=a.target WHERE a.org=:'org' AND a.actor=:'actor'
          AND a.action='inspect-publication' AND h.status='rejected';""",actor=actor,org=org) == expected
        assert sql("SELECT count(*) FROM postral.delivery WHERE org=:'org';",org=org) == '0'
        return True
    if op == 'profile-audit':
        assert sql("""SELECT count(*) FROM postral.audit a JOIN "User" u ON u.id=a.actor
          WHERE u.email=:'email' AND a.org='platform' AND a.action='preferences-updated'
          AND a.target IS NULL;""",email=email)=='1'
        before = api('/commercial/preferences',cookie=other[0])
        current = sql("""SELECT p.revision FROM postral.account_preferences p JOIN "User" u USING(id)
          WHERE u.email=:'email';""",email=email)
        assert current and current!=before['revision']
        request('/commercial/preferences',cookie=other[0],action='preferences',status=409,
                body={**before,'expectedOrg':other[1],'name':'Unrelated account','revision':current})
        assert api('/commercial/preferences',cookie=other[0])==before
        return True
    if op == 'queue-limit':
        original = sql("SELECT version FROM postral.contract WHERE org=:'org';",org=org)
        assert original
        # The profile has one existing hold. Give only this tenant a
        # one-slot fixture for the following browser submission.
        assert sql("""WITH fixture AS (
          INSERT INTO postral.catalog(version,body)
            SELECT :'id',jsonb_set(body,'{plans,creator,limits,scheduled}','1') ||
                   jsonb_build_object('version',:'id'::text)
              FROM postral.catalog WHERE version=:'version' RETURNING version)
          UPDATE postral.contract SET version=fixture.version FROM fixture
            WHERE org=:'org' AND plan='creator' RETURNING org;""",
            org=org,id=channel,version=original)==org
        return True
    if op == 'queue-release':
        assert sql("""SELECT count(*) FROM postral.dispatch WHERE org=:'org';""",org=org)=='1'
        assert sql("""UPDATE postral.contract SET version=:'original' WHERE org=:'org' AND version=:'id' RETURNING org;""",
          org=org,id=channel,original=json.loads(Path('libraries/helpers/src/commercial/catalog.json').read_bytes())['version'])==org
        assert sql("DELETE FROM postral.catalog WHERE version=:'id' RETURNING version;",id=channel)==channel
        return True
    if op == 'fill':
        assert not api('/commercial/overview', cookie=other[0])['spaces']
        assert sql("SELECT count(*) FROM postral.audit WHERE org=:'org' AND action='trial';", org=org) == '1'
        # Leave exactly one byte free. The 2 GiB trial exceeds a single signed int.
        assert sql("""INSERT INTO "Media"(id,"organizationId",name,path,"fileSize","updatedAt")
            VALUES (:'id',:'org','quota fixture','fixture',
              (postral.capacity(:'org','storageGiB')::bigint * 1073741824 - 1)::int,now())
            RETURNING id;""", id=channel, org=org) == channel
        return True
    if op == 'free':
        assert sql("""DELETE FROM "Media" WHERE id=:'id' AND "organizationId"=:'org'
           AND path='fixture' RETURNING id;""", id=channel,org=org) == channel
        assert sql("SELECT count(*) FROM postral.workspace_media WHERE org=:'org';", org=org) == '0'
        return True
    if op in ('target', 'personal-target'):
        if op == 'personal-target':
            channel = 'personal-' + tag
        # A tokenless channel permits approval only. All social workers are excluded.
        assert 'threads' in os.environ['EXCLUDE_QUEUE'].split(',')
        assert sql("""SELECT count(*) FROM postral.space s JOIN postral.contract c USING(org)
            WHERE s.org=:'org' AND c.state='trial' AND c.trial_end=c.ends
            AND c.trial_end=c.starts+interval '14 days';""", org=org) == '1'
        media, = sql("SELECT media FROM postral.workspace_media WHERE org=:'org';", org=org).splitlines()
        request('/commercial/media/'+media, cookie=other[0], status=404)
        sql("""INSERT INTO "Integration"(id,"internalId","organizationId",name,
               "providerIdentifier",type,token,disabled,"refreshNeeded","inBetweenSteps")
               VALUES (:'channel',:'channel',:'org','Offline channel','threads','social','',false,false,false);""",
            channel=channel, org=org)
        if op == 'personal-target':
            return channel
        second = 'second-' + tag
        sql("""INSERT INTO "Integration"(id,"internalId","organizationId",name,
               "providerIdentifier",type,token,disabled,"refreshNeeded","inBetweenSteps")
               VALUES (:'second',:'second',:'org','Second channel','mastodon','social','',false,false,false);""",
            second=second, org=org)
        return [channel,second]
    if op == 'personal-content':
        # Save only the fixture identifiers across the restart. Check the
        # rejected attempts left all private data intact before allowing close.
        assert tag not in personal
        owner, = sql("""SELECT u.id FROM "User" u JOIN "UserOrganization" m ON u.id=m."userId"
          WHERE u.email=:'email' AND m."organizationId"=:'org' AND u."deletedAt" IS NULL;""",
          email=email,org=org).splitlines()
        assert sql("""SELECT count(*) FROM postral.workspace_media w
          JOIN "Media" m ON (w.org,w.media)=(m."organizationId",m.id)
          JOIN postral.text_draft d ON (w.org,w.space)=(d.org,d.space)
          WHERE w.org=:'org' AND w.digest=sha256(w.payload) AND d.content=:'text';""",
          org=org,text='Private draft '+tag)=='1'
        personal[tag]=(owner,org)
        return True
    if op == 'restart':
        restart()
        owner,closed = personal.pop(tag)
        assert closed != org
        assert sql("""SELECT count(*) FROM "User" u, "Organization" o
          WHERE u.id=:'owner' AND o.id=:'org' AND u."deletedAt" IS NOT NULL
          AND o."deletedAt" IS NOT NULL AND o.name='Deleted workspace'
          AND NOT u.activated AND u.password IS NULL AND u.email ~ '^deleted-[0-9a-f-]{36}@example[.]invalid$'
          AND NOT EXISTS (SELECT FROM "UserOrganization" WHERE "userId"=u.id OR "organizationId"=o.id)
          AND NOT EXISTS (SELECT FROM "Media" WHERE "organizationId"=o.id)
          AND NOT EXISTS (SELECT FROM "Post" WHERE "organizationId"=o.id)
          AND NOT EXISTS (SELECT FROM "Integration" WHERE "organizationId"=o.id)
          AND NOT EXISTS (SELECT FROM postral.contract WHERE org=o.id)
          AND NOT EXISTS (SELECT FROM postral.space WHERE org=o.id)
          AND NOT EXISTS (SELECT FROM postral.draft_request WHERE org=o.id)
          AND NOT EXISTS (SELECT FROM postral.workspace_media WHERE org=o.id);""",
          owner=owner,org=closed)=='1'
        assert sql("""SELECT action, actor=:'owner', target IS NULL FROM postral.audit
          WHERE org=:'org';""",org=closed,owner=owner)=='account-closed|t|t'
        assert api('/user/self',cookie=other[0])['orgId']==other[1]
        # The first invitation was accepted once and then removed. The second
        # was revoked before acceptance. Neither may become active after restart.
        assert sql("""SELECT count(*),count(accepted),count(revoked),postral.seats(:'org')
          FROM postral.workspace_invite WHERE org=:'org';""", org=org) == '2|1|2|1'
        assert sql("""SELECT count(*) FROM postral.audit WHERE org=:'org'
          AND action='team.accept';""", org=org) == '1'
        assert sql("""SELECT count(*) FROM postral.contribution c
          JOIN postral.workspace_invite i ON i.id=c.invite
          JOIN postral.workspace_media w ON (w.org,w.space,w.media)=(i.org,i.space,c.media)
          WHERE i.org=:'org' AND i.accepted IS NOT NULL AND i.revoked IS NOT NULL
            AND c.body=:'body' AND c.digest=w.digest AND w.digest=sha256(w.payload) AND c.decision;""",
            org=org, body='For review · للمراجعة '+tag) == '1'
        assert sql("""SELECT string_agg(a.action,',' ORDER BY a.id) FROM postral.audit a
          JOIN postral.contribution c ON a.target=c.id::text AND a.org=c.org
          WHERE a.org=:'org' AND a.action LIKE 'contribution.%';""",
            org=org) == 'contribution.assign,contribution.submit,contribution.approve'
        assert sql("""SELECT count(*) FROM postral.dispatch d
          JOIN "Post" p ON p.id=d.post AND p."organizationId"=d.org AND p."integrationId"=d.channel
          JOIN postral.review r USING(org,space,brand,channel,post,revision)
          WHERE d.org=:'org' AND d.channel IN (:'channel',:'second') AND r.decision AND d.status='held'
            AND d.publish_at=(p."publishDate" AT TIME ZONE 'UTC') AND p.state='QUEUE'
            AND p."releaseId" IS NULL AND p."releaseURL" IS NULL AND p."publishedAt" IS NULL;""",
                   org=org, channel=channel, second='second-'+tag) == '2'
        return True
    if op == 'client-fixture':
        # Synthetic history only. No delivery is queued, and neither channel
        # has a token or grant. Both clients belong to the same organization.
        assert 'mastodon' in os.environ['EXCLUDE_QUEUE'].split(',')
        prefix = str(8000 + TAGS.index(tag))
        clients = json.loads(sql("""
          BEGIN;
          INSERT INTO postral.space(org,name) VALUES(:'org','Client B');
          INSERT INTO postral.brand(org,space,name)
            SELECT org,id,name FROM postral.space WHERE org=:'org' AND name='Client B';
          INSERT INTO postral.member(org,space,actor,level)
            SELECT s.org,s.id,u.id,'owner' FROM postral.space s CROSS JOIN "User" u
            WHERE s.org=:'org' AND s.name='Client B' AND u.email=:'email';
          CREATE TEMP TABLE clients ON COMMIT DROP AS
            SELECT org,space,id AS brand,CASE WHEN name='Client B' THEN 'B' ELSE 'A' END AS label,
              :'prefix'||CASE WHEN name='Client B' THEN '2' ELSE '1' END AS account
            FROM postral.brand WHERE org=:'org';
          INSERT INTO "Integration"(id,"internalId","organizationId",name,
            "providerIdentifier",type,token,disabled,"refreshNeeded","inBetweenSteps")
            SELECT 'scope-'||account,account,org,'Fixture '||label,'mastodon','social','',false,false,false
            FROM clients;
          INSERT INTO postral.channel_brand(channel,org,space,brand)
            SELECT 'scope-'||account,org,space,brand FROM clients;
          CREATE TEMP TABLE samples ON COMMIT DROP AS
            SELECT c.*,m.actor,'scope-'||account AS channel,'sample-'||account||'-'||age AS post,
              account||age AS remote,age,now()-age*interval '24 hours' AS stamp
            FROM clients c JOIN postral.member m USING(org,space)
            CROSS JOIN unnest(ARRAY[1,14]) AS ages(age)
            WHERE label='B' OR age=1;
          INSERT INTO "Post"(id,state,"publishDate","organizationId","integrationId",content,"group",
            "updatedAt","releaseId","releaseURL","publishedAt")
            SELECT post,'PUBLISHED',stamp,org,channel,'Synthetic history',post,stamp,remote,
              'https://mastodon.social/statuses/'||remote,stamp FROM samples;
          INSERT INTO postral.review(org,space,brand,post,channel,revision,reviewer,decision,at)
            SELECT org,space,brand,post,channel,stamp-interval '1 hour',actor,true,stamp-interval '45 minutes'
            FROM samples;
          INSERT INTO postral.dispatch(org,space,brand,channel,post,revision,actor,publish_at,created_at)
            SELECT org,space,brand,channel,post,stamp-interval '1 hour',actor,stamp,stamp-interval '30 minutes'
            FROM samples;
          INSERT INTO postral.delivery(org,post,revision,actor,account,publish_at,body_hash,
            status,consented_at,sending_at,finished_at,remote_id)
            SELECT org,post,stamp-interval '1 hour',actor,account,stamp,sha256('Synthetic history'::bytea),
              'confirmed',stamp-interval '15 minutes',stamp,stamp,remote FROM samples;
          SELECT jsonb_object_agg(label,jsonb_build_object('channelId','scope-'||account,
            'spaceId',space,'brandId',brand,'recent','sample-'||account||'-1','old','sample-'||account||'-14'))
            FROM clients;
          COMMIT;
        """,org=org,email=email,prefix=prefix))
        # Keep the app and scheduler queues disabled. Exercise the production
        # receipt reader in a separate process with a read-only fake transport.
        env = {k: os.environ[k] for k in ('PATH','HOME','TZ','TMPDIR','LANG',
                                         'DATABASE_URL','POSTRAL_CLOUD_PREVIEW')}
        sp.run(['node','commercial/browser/storage.cjs','--isolated-snapshots',prefix],
               env=env, stdout=sp.DEVNULL, stderr=sp.DEVNULL, check=True, timeout=35)
        return clients
    if op == 'studio-proof':
        # Include rejected and replayed requests in the accounting check. Only
        # one attempt can have been reserved, with one matching unscheduled post.
        assert sql("""SELECT count(*) FROM postral.draft_attempt WHERE org=:'org';""",org=org)=='1'
        assert sql("""SELECT count(*) FROM postral.draft_attempt a
          JOIN postral.draft_request d ON (d.org,d.actor,d.space,d.request)=(a.org,a.actor,a.space,a.request_id)
          JOIN postral.text_draft p ON (p.org,p.space,p.channel,p.post)=(d.org,d.space,d.channel,d.post)
          WHERE a.org=:'org' AND a.completed_at IS NOT NULL AND a.failed_at IS NULL
          AND NOT EXISTS (SELECT FROM postral.review r WHERE (r.org,r.post)=(a.org,d.post))
          AND NOT EXISTS (SELECT FROM postral.dispatch q WHERE (q.org,q.post)=(a.org,d.post));
        """,org=org)=='1'
        return True
    if op == 'campaign-proof':
        assert sql("""SELECT count(*) FROM postral.draft_attempt WHERE org=:'org'
          AND completed_at IS NOT NULL AND failed_at IS NULL;""",org=org)=='2'
        assert sql("""SELECT count(*) FROM postral.text_draft d
          JOIN postral.draft_request r ON (r.org,r.post)=(d.org,d.post)
          WHERE d.org=:'org' AND r.campaign_id IS NOT NULL AND NOT EXISTS (
            SELECT FROM postral.dispatch q WHERE (q.org,q.post)=(d.org,d.post)
          );""",org=org)=='3'
        return True
    if op == 'analytics-fixture':
        index = TAGS.index(tag)
        sql("""INSERT INTO "Integration"(id,"internalId","organizationId",name,
          "providerIdentifier",type,token,disabled,"refreshNeeded","inBetweenSteps",scopes)
          VALUES (:'google',:'location',:'org','North','gmb','social','analytics-fixture',false,false,false,'[]'),
                 (:'threads',:'account',:'org','South','threads','social','analytics-fixture',false,false,false,'[]'),
                 (:'foreign',:'outside',:'other','Foreign','gmb','social','',false,false,false,'[]');""",
            google='google-'+tag,threads='threads-'+tag,foreign='foreign-'+tag,org=org,
            other=sql("""SELECT "organizationId" FROM "Integration" WHERE id='cw02-disconnected'"""),
            location=f'accounts/99/locations/991{index}1',account=f'992{index}',outside=f'accounts/99/locations/993{index}')
        return True
    if op == 'analytics-expire':
        expired = sql("""UPDATE "Integration" SET "tokenExpiration"=now()-interval '1 hour',
          "refreshNeeded"=true WHERE "organizationId"=:'org' AND id IN (:'google',:'threads')
          RETURNING id""",org=org,google='replacement-'+tag,threads='threads-'+tag).splitlines()
        assert sorted(expired)==["replacement-"+tag,"threads-"+tag]
        return True
    if op == 'analytics-reconnect':
        # Account identity is immutable. Disconnect the old channel, then admit its replacement.
        assert sql("""BEGIN;
          UPDATE "Integration" SET disabled=true,"deletedAt"=now()
            WHERE id=:'id' AND "organizationId"=:'org';
          INSERT INTO "Integration"(id,"internalId","organizationId",name,"providerIdentifier",type,token,scopes)
            SELECT :'replacement',:'location',"organizationId",name,"providerIdentifier",type,token,scopes
            FROM "Integration" WHERE id=:'id' AND "organizationId"=:'org' RETURNING id;
          COMMIT;""",replacement='replacement-'+tag,
          location=f'accounts/99/locations/991{TAGS.index(tag)}2',id='google-'+tag,org=org)=='replacement-'+tag
        return True
    if op == 'issuer-fixture':
        # Applied fixture events alone do not imply a payment or issue a file.
        files = {kind: document_fixture(tag, kind) for kind in ('invoice', 'receipt')}
        issued = '2020-01-01T00:00:00.000Z'
        docs = {kind: {'id': f'issuer-{tag}-{kind}', 'currency': 'USD', 'amountCents': 2900,
                       'issuedAt': issued, 'sha256': hashlib.sha256(pdf).hexdigest()}
                for kind, pdf in files.items()}
        assert tag not in statements
        statements[tag] = issuer_steps(tag, docs)
        issuer_event(sql, org, statements[tag], 1)
        expected = {}
        for kind, pdf in files.items():
            doc = docs[kind]
            key = sql("""SELECT postral.import_document(:'org','fixture',:'event',:'source',
                :'kind',:'issued'::timestamptz,'USD',2900,decode(:'pdf','hex'));""",
                org=org,event='activation-'+tag,source=doc['id'],kind=kind,issued=issued,pdf=pdf.hex())
            request('/commercial/billing-document',cookie=other[0],action='billing-document',
                    body={'expectedOrg':other[1],'documentId':key},status=404)
            expected[kind] = dict(id=key,digest=doc['sha256'])
        return expected
    if re.fullmatch(r'issuer-step-[2-9]', op):
        sequence = int(op[-1])
        issuer_event(sql, org, statements[tag], sequence)
        if sequence == len(statements[tag]):
            del statements[tag]
        return True
    assert op == 'expire'
    assert sql("""UPDATE postral.contract SET ends=starts WHERE org=:'org' AND state='trial'
        RETURNING org;""", org=org) == org
    assert sql("SELECT postral.capacity(:'org','scheduled');", org=org) == '0'
    return True
