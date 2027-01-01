'use strict';
// Read only named members from the checked-in providers. No provider imports,
// constructors, decorator factories, app boot, worker startup or sockets.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {createHash} = require('node:crypto');
const {resolve} = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const dayjs = require('dayjs');
dayjs.extend(require('dayjs/plugin/utc'));
const striptags = require('striptags');
const mime = require('mime');
const capitalize = require('lodash/capitalize');
const upperFirst = require('lodash/upperFirst');
const lowerCase = require('lodash/lowerCase');

const root = resolve(__dirname, '../..');
const base = 'libraries/nestjs-libraries/src/integrations/';
const inputs = {};
const members = {};
function read(path) {
  const text = readFileSync(resolve(root, path), 'utf8').replace(/\r\n/g, '\n');
  inputs[path] = createHash('sha256').update(text).digest('hex');
  return ts.createSourceFile(path, text, ts.ScriptTarget.ES2022, true);
}
function declaration(file, name) {
  const found = file.statements.filter(ts.isVariableStatement)
    .flatMap(item => [...item.declarationList.declarations])
    .find(item => item.name.getText() === name);
  assert.ok(found, 'Missing declaration ' + name);
  return 'const ' + found.getText() + ';\n';
}
function extract(file, name, methods, parent = '') {
  const source = file.statements.find(item => ts.isClassDeclaration(item) && item.name.text === name);
  assert.ok(source, 'Missing class ' + name);
  members[name] = methods.split(' ');
  const body = members[name].map(key => {
    const node = source.members.find(item => item.name?.getText() === key &&
      (ts.isMethodDeclaration(item) || (['identifier','scopes','TIKTOK_MAX_SINGLE_CHUNK','TIKTOK_CHUNK_SIZE','X_UPLOAD_CHUNK_SIZE','YOUTUBE_CHUNK_SIZE','YOUTUBE_UPLOAD_BATCH_MS','YOUTUBE_PROCESSING_WAIT_MS'].includes(key) && ts.isPropertyDeclaration(item))));
    assert.ok(node, 'Missing member ' + name + '.' + key);
    const decorators = ts.getDecorators(node) || [];
    // Read the discovery method without evaluating its dashboard decorator.
    if (name === 'GmbProvider' && key === 'pages') {
      assert.deepEqual(decorators.map(d => d.getText()), ['@DashboardFunction()']);
      return file.text.slice(decorators[0].end, node.end);
    }
    assert.equal(decorators.length, 0);
    return node.getText();
  });
  return 'class ' + name + (parent ? ' extends ' + parent : '') + ' {\n' + body.join('\n') + '\n}\n';
}
const abstract = read(base + 'social.abstract.ts');
const extension = read('libraries/helpers/src/utils/has.extension.ts');
const common = declaration(abstract, 'stripQuery') + declaration(extension, 'hasExtension') +
  extract(abstract, 'SocialAbstract', 'assetBoolean fetch checkScopes toBreakdown runStreamedUpload');
const sources = {};
const constructorNames = {};
function register(id, methods, parent = 'SocialAbstract') {
  const filename = id === 'devto' ? 'dev.to' : id.replace('-', '.');
  const file = read(base + 'social/' + filename + '.provider.ts');
  const providers = file.statements.filter(node =>
    ts.isClassDeclaration(node) && node.name?.text.endsWith('Provider'));
  assert.equal(providers.length, 1, 'Expected one provider class in ' + filename);
  const name = providers[0].name.text;
  const prefix = id === 'linkedin-page' ? sources.linkedin :
    common + (id === 'x' ? declaration(file, 'OAUTH2_TOKEN_PREFIX') :
      id === 'instagram' ? declaration(read(base + 'social/facebook.provider.ts'), 'META_GRAPH_API_VERSION') :
      id === 'linkedin' ? declaration(file, 'LINKEDIN_API_VERSION') :
      id === 'facebook' ? declaration(file, 'META_GRAPH_API_VERSION') +
        declaration(read('libraries/nestjs-libraries/src/dtos/posts/providers-settings/facebook.dto.ts'),
          'FACEBOOK_PRESET_MAX_CHARS') : '');
  sources[id] = prefix + extract(file, name, 'identifier ' + methods, parent);
  constructorNames[id] = name;
}
register('dribbble','scopes refreshToken exchangeAuthorization shotId post');
register('slack','scopes checkValidity checkApiError sendMessage post comment');
register('devto','handleErrors post postAnalytics');
register('gmb','maxLength checkValidity handleErrors pages fetchPageInformation reConnect post formatDate formatTime analyticsDays analytics postAnalytics');
register('facebook',
  'handleErrors checkValidity postPending postNonStory checkPostStatus finalizePost analytics postAnalytics videoPostAnalytics');
register('threads',
  'handleErrors requireThreadId createTextContent createSingleMediaContent postPending checkContainerStatus checkPostStatus finalizePost threadPermalink analytics postAnalytics');
register('mastodon',
  'handleErrors dynamicPostPending checkPostStatus finalizePost dynamicPostAnalytics');
register('bluesky',
  'postPending checkPostStatus finalizePost uploadMediaForPost comment postAnalytics');
register('telegram',
  'post comment sendMessage sendMessageInternal processMedia chunkMedia');
register('linkedin',
  'handleErrors postPending processMediaForPosts mediaProcessingStatus checkPostStatus finalizePost createMainPost createLinkedInPostPayload buildPostContent fixText');
register('linkedin-page',
  'checkPageId postPending analytics postAnalytics', constructorNames.linkedin);

register('reddit',
  'handleErrors checkValidity findSubmittedPost completedResponse postPending checkPostStatus finalizePost post comment postAnalytics');
register('instagram',
  'handleErrors stripHandle igReceipt igContainerStatus igPublishedFailedMediaCreate igPermalink postPending checkPostStatus finalizePost post setTitle breakdownValues postAnalytics');

register('youtube',
  'YOUTUBE_CHUNK_SIZE YOUTUBE_UPLOAD_BATCH_MS YOUTUBE_PROCESSING_WAIT_MS checkValidity handleErrors youtubeReceipt youtubeOffset probeUploadSession youtubeProcessingStatus postPending checkPostStatus finalizePost analyticsDays analytics postAnalytics post youtubeSession');

register('x',
  'handleErrors authorization mediaProcessingStatus postPending checkPostStatus xReceipt finalizeArticle finalizePost post comment postAnalytics loadAllTweets analytics xCount uploadVideoInChunks xMediaId X_UPLOAD_CHUNK_SIZE');

register('discord','handleErrors mentionFormat discordId discordChannels sendMessageWithMedia assertChannelInGuild post comment');
register('pinterest',
  'checkValidity handleErrors postPending checkPostStatus finalizePost post analyticsDays analytics postAnalytics pinterestVideo pinterestNumber');
register('tiktok',
  'handleErrors checkValidity exchangeRefresh checkPostStatus postUrl parsePublishStatus contentPostingMethod postingMethod buildTikokPostInfoBody TIKTOK_MAX_SINGLE_CHUNK TIKTOK_CHUNK_SIZE tiktokChunkPlan uploadTikTokVideoBytes uploadTikTokChunk buildTikokSourceInfoBody postPending post resolveReleaseId releaseUrl analytics postAnalytics tiktokCount isTikTokVideo');

const scripts = {};
for (const [id, source] of Object.entries(sources)) {
  const result = ts.transpileModule(source + '\nnew ' + constructorNames[id] + '()', {
    compilerOptions: {target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None},
    reportDiagnostics: true,
  });
  assert.equal(result.diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error).length, 0);
  assert.doesNotMatch(result.outputText, /\b(?:import|require|process|global|module|eval|Function|WebSocket)\b\s*(?:[.(]|\[)/);
  scripts[id] = new vm.Script(result.outputText, {filename: id + '.extracted.js'});
}

class BadBody extends Error {
  constructor(identifier, payload, body, message) {
    super(message || 'provider rejected fixture');
    this.details = [{identifier, json:payload, body}];
  }
}
class RefreshToken extends Error {}
class Disconnect extends Error {}
const instant = '2030-04-18T12:00:00.000Z';
class FixedDate extends Date {
  constructor(...args) { super(...(args.length ? args : [instant])); }
  static now() { return Date.parse(instant); }
}
class RichText {
  constructor({text}) { this.text = text; this.facets = []; }
  async detectFacets() {}
}
function fixture(id, replies = [], options = {}) {
  const calls = [], delays = [], beats = [];
  const queue = [...replies];
  let syntheticId = 0;
  const transport = async (url, init = {}) => {
    calls.push({url: new URL(url), method: init.method || 'GET', headers: init.headers || {}, body: init.body, redirect: init.redirect});
    if (!queue.length) throw new Error('unscripted request');
    const next = queue.shift();
    if (next.error) throw new Error('synthetic connection lost');
    return new Response(next.raw ?? JSON.stringify(next.body ?? {}), {status: next.status || 200, headers: next.headers});
  };
  const context = vm.createContext(Object.assign(Object.create(null), {
    URL, URLSearchParams, FormData: options.formData || FormData, Headers, Blob, Date: FixedDate, capitalize, upperFirst, lowerCase, striptags,
    lookup: path=>mime.getType(path),
    mime: {getType: path => mime.getType(path), lookup: path => mime.getType(path)}, Buffer: {from: value => String(value)},
    mediaStorage: 'fixture', frontendURL: 'https://preview.invalid',
    dayjs: value => dayjs.utc(value ?? instant),
    makeId: () => 'id' + ++syntheticId, BadBody, RefreshToken, Disconnect, RichText, NotEnoughScopes: class extends Error {}, PublishedWithError: class extends Error {},
    console: {log() {}, error() {}, warn() {}}, fetch: transport,
    getSsrfSafeDispatcher: () => ({}), timer: async ms => { delays.push(ms); },
    setHeartbeatDetails: value => { beats.push(value); },
    uniqBy: require('lodash/uniqBy'),
    FormDataUpload:options.formDataUpload, safeStringify:JSON.stringify,
    clientAndYoutube: options.clientAndYoutube,
    telegramBot: options.telegramBot, getVideoJobStatus: options.getVideoJobStatus,
    startVideoUpload: options.startVideoUpload,
  }), {codeGeneration: {strings: false, wasm: false}});
  assert.equal(vm.runInContext('[typeof require,typeof process,typeof module,typeof WebSocket].join()', context),
    'undefined,undefined,undefined,undefined');
  const adapter = scripts[id].runInContext(context, {timeout: 1500});
  if (id==='discord') Object.assign(adapter,{
    botAuthorization:()=> 'Bot fixture-only', getSsrfSafeAxios:options.getSsrfSafeAxios,
    mediaSize:options.mediaSize, mediaStream:options.mediaStream,
  });
  if (id==='x') Object.assign(adapter,{
    mediaSize:options.mediaSize,mediaChunk:options.mediaChunk,
    getClient:options.getClient, uploadMediaEntries:options.uploadMediaEntries,
    uploadMedia:options.uploadMedia, toTweetText:text=>text, stripLinks:()=>false,
    articleContentState:options.articleContentState, analyticsDisabled:()=>!!options.analyticsDisabled, refreshRepeat:true,
  });
  if (id==='tiktok') Object.assign(adapter,{
    mediaSize:options.mediaSize, tiktokChunkStream:options.tiktokChunkStream, getImageDimensions:options.getImageDimensions,
  });
  if (options.getAgent) adapter.getAgent = options.getAgent;
  assert.equal(adapter.identifier, id);
  return {adapter, calls, beats, delays, done() {
    // Recheck the total even if the method deliberately swallowed a failed fetch.
    assert.equal(calls.length, replies.length);
    assert.equal(queue.length, 0);
    assert.ok(beats.every(value => !value.includes('?')));
  }};
}
module.exports = {fixture, BadBody, RefreshToken, Disconnect, inputs, members, instant};
