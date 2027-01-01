"""Exercise payment boundaries with disposable accounts inside the P05 network namespace."""
import hmac
import json
import os
from pathlib import Path
import secrets
import socket
import time
from http.client import HTTPConnection
from unittest.mock import patch

import check as app
from journey import HOST, WEB, owner


def exchange(path, expected, payload=None, **headers):
    client = HTTPConnection(HOST, 3000, timeout=15)
    try:
        client.request('POST' if payload else 'GET', path, payload, {
            'Origin': WEB, 'Content-Type': 'application/json', **headers})
        response = client.getresponse()
        raw = response.read()
        print('BILLING HTTP', path, response.status)
        assert response.status == expected, (path, response.status, expected)
        value = json.loads(raw) if raw else None
        if expected == 503:
            assert value['code'] == 'BILLING_DISABLED'
        return value
    finally:
        client.close()


def billing_pair(other, messages, diagnostics, service):
    assert os.getpid() == 1 and os.geteuid() != 0
    assert [name for _, name in socket.if_nameindex()] == ['lo']
    reference = (Path(__file__).parent/'revision').read_text().strip() == 'b951c4a4d88371733c160b680253590bb045d373'
    signing = secrets.token_hex(32)
    mobile = secrets.token_hex(32)
    # This last backend process alone receives randomly generated test values.
    app.stop('backend')
    with patch.dict(os.environ, STRIPE_SIGNING_KEY=signing, REVENUECAT_WEBHOOK_SECRET=mobile,
                    REVENUECAT_SECRET_KEY=secrets.token_hex(32), STRIPE_PUBLISHABLE_KEY='local-entitlement-fixture'):
        service('backend')
    cookie, org = owner('billing', messages, legacy_billing=True)
    assert app.sql("""SELECT "isTrailing","allowTrial" FROM "Organization"
                      WHERE id=:'org'""",org=org)=='t|t'
    assert org != other[1]
    result = diagnostics['billing'] = {}
    def stored(tenant):
        return app.sql("""SELECT provider,"subscriptionTier",period FROM "Subscription"
                          WHERE "organizationId"=:'org' AND "deletedAt" IS NULL""",org=tenant)
    assert stored(org) == ''
    foreign = stored(other[1])
    assert exchange('/billing',200,Cookie=cookie) is None
    # Signed, nonfinancial event from a different application. It must never
    # create an entitlement, even when retried through both public routes.
    event = json.dumps(dict(id='evt_local',type='customer.subscription.created',livemode=False,
                            data=dict(object=dict(metadata=dict(service='other'))))).encode()
    timestamp = str(int(time.time()))
    digest = hmac.digest(signing.encode(),timestamp.encode()+b'.'+event,'sha256').hex()
    signature = {'stripe-signature':f't={timestamp},v1={digest}'}
    ok = 201 if reference else 503
    for path in ('/stripe','/payment/stripe'):
        for _ in range(2):
            reply = exchange(path,ok,event,**signature)
            if reference:
                assert reply == {'ok':True}
            assert stored(org) == ''
    result['SRC-fc9d2dfe16'] = dict(signedUnrelated=[ok,ok], rows=0)

    subscriber = app.LAB/'paired-subscriber'
    log = app.LAB/'paired-billing-reads'
    def webhook(kind):
        return json.dumps(dict(event=dict(type=kind,app_user_id=org,original_app_user_id=org,
                                          environment='SANDBOX'))).encode()
    path = '/payment/revenuecat'
    subscriber.write_text(json.dumps(dict(org=org,active=True)))
    denied = 401 if reference else 503
    exchange(path,denied,webhook('INITIAL_PURCHASE'))
    assert not log.exists() and stored(org) == ''
    for _ in range(2):
        reply = exchange(path,ok,webhook('INITIAL_PURCHASE'),Authorization=mobile)
        if reference:
            assert reply == {'ok':True}
        assert stored(org) == ('revenuecat|PRO|MONTHLY' if reference else '')
    customer = exchange('/billing',200,Cookie=cookie)
    if reference:
        assert customer['organizationId']==org and customer['platform']=='mobile'
        assert customer['subscriptionTier']=='PRO'
    else:
        assert customer is None
    sync = exchange('/billing/sync',ok,b'{"provider":"revenuecat"}',Cookie=cookie)
    if reference:
        assert sync == {'active':True}
    subscriber.write_text(json.dumps(dict(org=org,active=False)))
    exchange(path,ok,webhook('EXPIRATION'),Authorization=mobile)
    assert stored(org) == '' and stored(other[1]) == foreign
    assert exchange('/billing',200,Cookie=cookie) is None
    reads = log.read_text().splitlines() if log.exists() else []
    assert reads == (['active','active','active','expired'] if reference else [])
    result['SRC-b810080db8'] = dict(stripe=[ok,ok],mobile=[denied,ok,ok,ok],reads=reads)
    result['SRC-c888fca02f'] = dict(sync=ok,tiers=[None,'PRO' if reference else None,None],foreignUnchanged=True)
    print('PAYMENT DIFFERENCES', json.dumps(result, sort_keys=True))
