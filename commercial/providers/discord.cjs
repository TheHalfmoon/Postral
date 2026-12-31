'use strict';
const assert = require('node:assert/strict');

// The multipart writer, media readers and Axios responder hold only markers.
// Provider methods choose the destination, build the payload and handle replies.
module.exports = async function discord({
  check,
  fake,
  profile,
  item,
  reply,
  eq,
  route,
  BadBody,
  message,
}) {
  const api = 'https://discord.com/api/';
  const guild = profile.internalId;
  const channel = '123456789012345678';
  const parent = '123456789012345679';
  const child = '123456789012345680';
  const room = { id: channel, guild_id: guild, type: 0, name: 'News' };
  const channels = reply([room]);
  const thread = { id: parent, parent_id: channel, guild_id: guild, type: 11 };
  const sent = { id: parent, channel_id: channel };
  const replied = { id: child, channel_id: parent };
  const auth = 'Bot ' + fake;
  const mediaPath =
    'https://media.invalid/a.png?sig=synthetic-detail&size=1200';
  const postItem = (props = {}) => item({ settings: { channel }, ...props });
  const post = (p, props) => p.post(guild, fake, postItem(props));
  const comment = (p, last) =>
    p.comment(guild, parent, last, fake, postItem(), profile);
  const expected = (postId, roomId) => [
    {
      id: 'draft-a',
      postId,
      releaseURL:
        'https://discord.com/channels/' + guild + '/' + roomId + '/' + postId,
      status: 'success',
    },
  ];
  const rejected = (error) =>
    error instanceof BadBody &&
    !JSON.stringify(error.details).includes('synthetic-detail');
  class Form {
    fields = [];
    append(...args) {
      this.fields.push(args);
    }
    getHeaders() {
      return { 'content-type': 'multipart/form-data; boundary=fixture' };
    }
  }
  async function test(name, reads, writes, run) {
    const uploads = [],
      streams = [];
    const axios = {
      post: async (url, form, config) => {
        const next = writes[uploads.length];
        uploads.push({ url, form, config });
        assert(next, 'Unexpected Discord create');
        if (next.lost) throw Error('lost receipt');
        if (next.status) throw { response: next };
        return { data: next };
      },
    };
    await check(
      'discord',
      name,
      reads,
      async (p, calls, delays) => {
        await run(p, calls, uploads, streams, delays);
        assert.equal(uploads.length, writes.length);
        for (const { form, config } of uploads) {
          assert(form instanceof Form);
          assert.equal(config.maxRedirects, 0);
          assert.equal(config.headers.Authorization, auth);
          assert.equal(
            config.headers['content-type'],
            form.getHeaders()['content-type']
          );
        }
        for (const call of calls)
          assert.equal(call.headers.Authorization, auth);
      },
      {
        formDataUpload: Form,
        getSsrfSafeAxios: () => axios,
        mediaSize: async () => 12,
        mediaStream: async (path, identifier) => {
          streams.push({ path, identifier });
          return { sequence: streams.length };
        },
      }
    );
  }
  const payload = (upload) => {
    const [name, json] = upload.form.fields[0];
    assert.equal(name, 'payload_json');
    return JSON.parse(json);
  };
  await test(
    'guild text post resolves member and role mentions with exact snowflake receipt',
    [channels],
    [sent],
    async (p, calls, uploads) => {
      const member = p.mentionFormat('@345', 'Member');
      const role = p.mentionFormat('&678', 'Role');
      assert.equal(p.mentionFormat('everyone', '@everyone'), '@everyone');
      eq(
        await post(p, { message: message + ' ' + member + ' ' + role }),
        expected(parent, channel)
      );
      route(calls[0], 'GET', api + 'guilds/' + guild + '/channels');
      assert.equal(uploads[0].url, api + 'channels/' + channel + '/messages');
      eq(payload(uploads[0]), { content: message + ' <@345> <@&678>' });
    }
  );
  await test(
    'signed attachment path stays out of filenames and respects alt text',
    [reply([{ ...room, type: 5 }])],
    [{ ...sent, attachments: [{ id: '101' }, { id: '102' }] }],
    async (p, calls, uploads, streams) => {
      const media = [
        { path: mediaPath, alt: message },
        { path: 'https://media.invalid/b.mp4#preview' },
      ];
      eq(await post(p, { media }), expected(parent, channel));
      eq(payload(uploads[0]), {
        content: message,
        attachments: [
          { id: 0, description: message, filename: 'a.png' },
          { id: 1, description: 'Picture 1', filename: 'b.mp4' },
        ],
      });
      eq(uploads[0].form.fields.slice(1), [
        ['files[0]', { sequence: 1 }, { filename: 'a.png', knownLength: 12 }],
        ['files[1]', { sequence: 2 }, { filename: 'b.mp4', knownLength: 12 }],
      ]);
      eq(
        streams,
        media.map((m) => ({ path: m.path, identifier: 'discord' }))
      );
    }
  );
  await test(
    'empty or malformed destination fails before guild lookup',
    [],
    [],
    async (p) => {
      for (const value of [
        '',
        0,
        '0',
        ' 123',
        '123/456',
        '18446744073709551616',
      ]) {
        await assert.rejects(
          post(p, { settings: { channel: value } }),
          BadBody
        );
      }
      await assert.rejects(p.post('bad', fake, postItem()), BadBody);
    }
  );
  for (const [reason, list] of [
    ['channel absent', []],
    ['different guild', [{ ...room, guild_id: '900' }]],
    ['forum requires a new thread', [{ ...room, type: 15 }]],
    ['voice channel', [{ ...room, type: 2 }]],
    ['malformed channel list', {}],
  ]) {
    await test(
      reason + ' blocks upload',
      [reply(list)],
      [],
      async (p, calls, uploads, streams) => {
        await assert.rejects(
          post(p, { media: [{ path: mediaPath }] }),
          BadBody
        );
        assert.equal(streams.length, 0);
      }
    );
  }
  for (const [reason, receipt] of [
    ['missing message ID', { channel_id: channel }],
    ['unsafe numeric ID', { ...sent, id: 1e18 }],
    ['zero receipt', { ...sent, id: '0' }],
    ['wrong message guild', { ...sent, guild_id: '900' }],
    ['wrong message channel', { ...sent, channel_id: '998' }],
    ['missing message channel', { id: parent }],
    ['conflicting error', { ...sent, code: 50013 }],
  ]) {
    await test(
      reason + ' never marks delivery successful',
      [channels],
      [{ ...receipt, private: 'synthetic-detail' }],
      async (p) => assert.rejects(post(p), rejected)
    );
  }
  await test(
    'duplicate attachment IDs cannot confirm two uploads',
    [channels],
    [{ ...sent, attachments: [{ id: '101' }, { id: '101' }] }],
    async (p) =>
      assert.rejects(
        post(p, { media: [{ path: mediaPath }, { path: mediaPath }] }),
        rejected
      )
  );
  await test(
    'missing requested attachments require reconciliation',
    [channels],
    [sent],
    async (p) =>
      assert.rejects(post(p, { media: [{ path: mediaPath }] }), rejected)
  );
  for (const [reason, failure] of [
    ['lost reply', { lost: true }],
    ['unknown server result', { status: 500, data: {} }],
    ['permission denial', { status: 403, data: { code: 50013 } }],
    ['missing bot token', { status: 401, data: {} }],
    ['attachment rejection', { status: 400, data: { code: 40005 } }],
  ]) {
    await test(
      reason + ' never replays the create',
      [channels],
      [failure],
      async (p, calls, uploads, streams, delays) => {
        await assert.rejects(post(p), rejected);
        eq(delays, []);
      }
    );
  }
  const limited = { status: 429, data: { code: 20028 } };
  await test(
    'explicit throttle reopens streams and rebuilds the multipart form',
    [channels],
    [limited, { ...sent, attachments: [{ id: '101' }] }],
    async (p, calls, uploads, streams, delays) => {
      eq(
        await post(p, { media: [{ path: mediaPath }] }),
        expected(parent, channel)
      );
      eq(delays, [5000]);
      assert.equal(streams.length, 2);
      assert.notEqual(uploads[0].form, uploads[1].form);
      eq(payload(uploads[0]), payload(uploads[1]));
      assert.equal(uploads[1].form.fields[1][1].sequence, 2);
    }
  );
  await test(
    'persistent throttle bounded to three retries',
    [channels],
    Array(4).fill(limited),
    async (p, calls, uploads, streams, delays) => {
      await assert.rejects(post(p), BadBody);
      eq(delays, [5000, 5000, 5000]);
    }
  );
  await test(
    'first comment creates one thread under the original message',
    [channels, reply(thread, 201)],
    [replied],
    async (p, calls, uploads) => {
      eq(await comment(p), expected(child, parent));
      assert.equal(calls[1].redirect, 'error');
      route(
        calls[1],
        'POST',
        api + 'channels/' + channel + '/messages/' + parent + '/threads'
      );
      eq(JSON.parse(calls[1].body), {
        name: 'Thread',
        auto_archive_duration: 1440,
      });
      assert.equal(uploads[0].url, api + 'channels/' + parent + '/messages');
      eq(payload(uploads[0]), { content: message });
    }
  );
  await test(
    'later comments verify and reuse the message thread instead of posting to its parent',
    [channels, reply({ ...thread, type: 10 })],
    [replied],
    async (p, calls, uploads) => {
      eq(await comment(p, '700'), expected(child, parent));
      route(calls[1], 'GET', api + 'channels/' + parent);
      assert.equal(uploads[0].url, api + 'channels/' + parent + '/messages');
    }
  );
  for (const [reason, body] of [
    ['missing thread', {}],
    ['other guild', { ...thread, guild_id: '900' }],
    ['mismatched original message', { ...thread, id: '800' }],
    ['wrong parent', { ...thread, parent_id: '900' }],
    ['non-thread channel', { ...thread, type: 0 }],
  ]) {
    await test(
      reason + ' aborts comment',
      [channels, reply(body)],
      [],
      async (p) => assert.rejects(comment(p, '700'), BadBody)
    );
  }
  await test(
    'lost thread creation result cannot trigger a second mutation',
    [channels, { error: true }],
    [],
    async (p) => assert.rejects(comment(p), BadBody)
  );
  await test(
    'reply receipt must belong to the thread',
    [channels, reply(thread)],
    [sent],
    async (p) => assert.rejects(comment(p), rejected)
  );
};
