'use strict';
const assert = require('node:assert/strict');

module.exports = async ({check, fake, item, reply, eq, route, bearer, message, BadBody, RefreshToken, day}) => {
  const slack = (...args) => check('slack', ...args);
  const base = 'https://slack.com/api/';
  const channel = 'C101';
  const ts = '1893330001.124501';
  const permalink = 'https://postral-fixture.slack.com/archives/C101/p1893330001124501';
  const icon = 'https://media.invalid/profile.png';
  const name = 'Fixture';
  const profile = {name, picture: icon};
  const media = [{path:'https://media.invalid/cover.png?size=1280'}, {path:'https://media.invalid/photo.jpg'}];
  const drafts = item({settings:{channel}, media});
  const join = reply({ok:true});
  const sent = reply({ok:true, channel, ts});
  const link = reply({ok:true, permalink});
  const expected = [{id:'draft-a', postId:ts, releaseURL:permalink, status:'posted'}];
  const send = p => p.post('team', fake, drafts, profile);
  const comment = (p,last) => p.comment('team', 'root', last, fake, drafts, profile);
  const blocks = [{type:'section',text:{type:'mrkdwn', text:message}},
    ...media.map(m=>({type:'image', image_url:m.path, alt_text:''}))];
  function verify(calls, thread) {
    const [write, read] = calls.slice(-2);
    calls.forEach(bearer);
    assert.equal(write.redirect,'error');
    route(write,'POST',base+'chat.postMessage');
    assert.equal(write.headers['Content-Type'],'application/json');
    eq(JSON.parse(write.body), {channel, username:name, icon_url:icon, blocks, ...(thread ? {thread_ts:thread} : {})});
    route(read,'GET',base+'chat.getPermalink',{channel, message_ts:ts});
  }
  await slack('join channel then send ordered blocks and retrieve timestamp-bound link',
    [join,sent,link],async (p,calls) => {
      eq(await send(p), expected);
      route(calls[0],'POST',base+'conversations.join');
      eq(JSON.parse(calls[0].body), {channel});
      verify(calls);
    });
  for (const last of [undefined,'prior']) {
    await slack('thread reply with '+(last?'previous reply':'root')+' reference', [sent,link], async (p,calls) => {
      eq(await comment(p,last), expected);
      verify(calls,last || 'root');
    });
  }
  for (const error of ['invalid_auth','token_revoked','token_expired','account_inactive']) {
    await slack('HTTP success with '+error+' requires renewed access', [join,reply({ok:false,error})],
      async p => assert.rejects(send(p), RefreshToken));
  }
  await slack('thread rejection preserves provider error details and stops before permalink',
    [reply({ok:false,error:'invalid_blocks',errors:['image unavailable']})], async p =>
      assert.rejects(comment(p), e=>e instanceof BadBody && e.message==='invalid_blocks: image unavailable'));
  await slack('rate refusal raised without repeating message creation', [join,reply({ok:false,error:'ratelimited'},429)],
    async p => assert.rejects(send(p), /ratelimited/));
  const uncertain = (request,provider)=>assert.rejects(request,e=>{
    assert(e instanceof BadBody);
    assert.match(e.message, /uncertain/);
    assert.deepEqual(e.details,[{identifier:provider,json:'{}',body:'{}'}]);
    return true;
  });
  await slack('lost write acknowledgement fails closed without a second mutation', [join,{error:true}],
    async p => uncertain(send(p),'slack'));
  for (const [label, response] of [
    ['unreadable body',{raw:'not-json'}],
    ['missing timestamp',reply({ok:true,channel})],
    ['malformed timestamp',reply({ok:true,channel,ts:'123bad'})],
    ['timestamp as float',reply({ok:true,channel,ts:123.0001})],
    ['missing channel',reply({ok:true,ts})],
    ['wrong channel',reply({ok:true,channel:'C202',ts})],
    ['inconsistent timestamp',reply({ok:true,channel,ts,message:{ts:'1985224401.000001'}})],
    ['missing acknowledgement',reply({channel,ts})],
    ['contradictory success',reply({ok:true,channel,ts,error:'invalid_auth'})],
    ['failed HTTP status',reply({ok:true,channel,ts},503)],
    ['conflicting rejection and receipt',reply({ok:false,channel,ts,error:'invalid_auth'})],
  ]) {
    await slack('message receipt fails closed - '+label,[join,response],async p=>uncertain(send(p),'slack'));
    await slack('reply receipt fails closed - '+label,[response],async p=>uncertain(comment(p),'slack'));
  }
  for (const [label,response] of [
    ['transport lost',{error:true}],
    ['malformed response',{raw:'not-json'}],
    ['untrusted host',reply({ok:true,permalink:permalink.replace('slack.com','slack.com.invalid')})],
    ['wrong channel',reply({ok:true,permalink:permalink.replace('C101','C202')})],
    ['wrong timestamp',reply({ok:true,permalink:permalink+'9'})],
    ['link lookup rejected',reply({ok:false,permalink})],
  ]) {
    await slack('keep confirmed reply without link - '+label,[sent,response],async p=>
      eq(await comment(p,'prior'), [{...expected[0],releaseURL:''}]));
  }
  await slack('unavailable permalink keeps the message timestamp', [join,sent,reply({ok:false,error:'message_not_found'})],
    async p => eq(await send(p), [{...expected[0],releaseURL:''}]));
  await slack('channel list scope excludes private groups', [], async p=>{
    assert(p.scopes.includes('channels:read'));
    assert(!p.scopes.includes('groups:read'));
  });
  await slack('video rejection considers later items in the batch', [], async p=>{
    assert.equal(await p.checkValidity([media]), true);
    assert.match(await p.checkValidity([media,[{path:'https://media.invalid/clip.mp4'}]]), /No video/);
  });

  const dev = (...args) => check('devto', ...args);
  const api = 'https://dev.to/api/';
  const id = '813';
  const url = 'https://dev.to/fixture/example';
  const title = 'Fixture article';
  const canonical = 'https://example.invalid/original';
  const tags = [{label:'dev'}, {label:'web'}];
  const settings = {title, organization:52, main_image:media[0], canonical, tags};
  const post = (p,options) => p.post('author', fake, item({settings:options}), profile);
  for (const full of [true,false]) {
    await dev('article creation for '+(full?'organization with metadata':'personal profile'),
      [reply({id:813,url},201)], async (p,calls)=>{
        eq(await post(p, full ? settings : {title}), [{id:'draft-a',status:'completed',postId:id,releaseURL:url}]);
        const [request] = calls;
        assert.equal(request.redirect,'error');
        route(request,'POST',api+'articles');
        assert.equal(request.headers['api-key'],fake);
        eq(JSON.parse(request.body), {article:{title, body_markdown:message, published:true,
          ...(full ? {main_image:media[0].path, organization_id:52, canonical_url:canonical, tags:['dev','web']} : {})}});
      });
  }
  for (const [label,response] of [
    ['lost acknowledgement',{error:true}],
    ['malformed response',{raw:'not-json'}],
    ['missing ID',reply({url})],
    ['fractional ID',reply({id:123.5,url})],
    ['zero ID',reply({id:0,url})],
    ['unsafe integer',reply({id:Number.MAX_SAFE_INTEGER+1,url})],
    ['missing link',reply({id:813})],
    ['untrusted link',reply({id:813,url:'https://dev.to.invalid/fixture/example'})],
    ['insecure link',reply({id:813,url:'http://dev.to/fixture/example'})],
    ['draft returned',reply({id:813,url,published:false})],
    ['wrong author',reply({id:813,url,user:{user_id:'other'}})],
    ['wrong organization',reply({id:813,url,organization:{id:21}})],
    ['embedded refusal',reply({id:813,url,error:'private-detail'})],
    ['failed HTTP status',reply({id:813,url},503)],
  ]) {
    await dev('article receipt fails closed - '+label,[response],async p=>uncertain(post(p,settings),'devto'));
  }
  await dev('author, selected organization and published status agree',
    [reply({id:813,url,user:{user_id:'author'},organization:{id:52},published:true})],
    async p=>eq(await post(p,settings),[{id:'draft-a',status:'completed',postId:id,releaseURL:url}]));
  await dev('expired author grant stops before a second mutation',[reply({error:'unauthorized'},401)],
    async p=>assert.rejects(post(p,settings),RefreshToken));
  await dev('duplicate canonical URL is a content rejection', [reply({error:'Canonical url has already been taken'},422)],
    async p=>assert.rejects(post(p,settings), e=>e instanceof BadBody && e.message==='Canonical URL already exists'));
  for (const [label, response, totals] of [
    ['separate reactions from bookmarks',reply({page_views:{total:40}, reactions:{total:8,readinglist:3},comments:{total:2}}), {Views:'40',Reactions:'5',Bookmarks:'3',Comments:'2'}],
    ['preserve measured zeroes',reply({page_views:{total:0}, reactions:{total:0},comments:{total:0}}), {Views:'0',Reactions:'0',Comments:'0'}],
    ['omit absent measures',reply({reactions:{readinglist:4}}), {Bookmarks:'4'}],
    ['unavailable totals',reply({}), {}],
    ['author-only totals refused',reply({error:'forbidden'},403), {}],
    ['transport interrupted',{error:true}, {}],
  ]) {
    await dev('lifetime totals - '+label,[response],async(p,calls)=>{
      const reference = '813&other=ignored';
      const rows = await p.postAnalytics('author', fake, reference, 7);
      eq(rows,Object.entries(totals).map(([label,total])=>({label,percentageChange:0,data:[{total,date:day}]})));
      route(calls[0],'GET',api+'analytics/totals',{article_id:reference});
      assert.equal(calls[0].headers['api-key'],fake);
    });
  }
};
