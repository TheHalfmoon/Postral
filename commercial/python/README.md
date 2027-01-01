# Scoped Python reads

Use this dependency-free module from Python 3.10 or later when a reporting job needs the v1 JSON response without starting Node for every read. From the repository root, run `python -B commercial/python/test_postral.py` for loopback tests. Run the example from `commercial/python` or copy `postral.py` into your application.

Supply a trusted Postral API origin and an authorized grant through your own secret store. Use HTTPS except on loopback. Do not log the client state or raw results.

```python
import os
from postral import Client, PostralError

client = Client(os.environ["POSTRAL_API_ORIGIN"], os.environ["POSTRAL_ACCESS_TOKEN"])
try:
    page = client.notifications(0)
    print(len(page["notifications"]))
except PostralError as error:
    if error.status == 401:
        print("Access expired or withdrawn")
    else:
        raise
```

Other reads are `me()`, `groups()`, `channels()`, `settings(channel_id)` and `post_analytics(post_id, days=7)`. The last accepts 1, 7, 30 or 90 days. An empty result for an unpublished draft does not establish zero engagement. Pagination starts at zero. Responses larger than 4 MiB fail. Redirects are refused. A missing HTTP status means the request or decoding failed. The client never exchanges credentials, refreshes grants, retries or publishes. The paired workflow exercises the same grant before and after withdrawal against both installations.
