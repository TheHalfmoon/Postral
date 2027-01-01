'use strict';
// Exercise the first collaborator boundary on an unchanged handler. No imports,
// real HTTP request, driver, provider, cookie or environment reach the VM.
const assert = require('node:assert/strict');

module.exports = async function boundaries({routes, invoked, before, classes, methods, ts}) {
  const checks = [];
  const json = x => JSON.parse(JSON.stringify(x, (_, value) =>
    value === undefined ? '<undefined>' : typeof value === 'function' ? '<callback>' : value));
  for (const [path, route] of Object.entries(routes)) {
    for (const endpoint of route.endpoints) {
      const handler = endpoint.split(' ').at(-1);
      const identity = path + '#' + handler;
      if (invoked[0].has(identity)) continue;
      const [cls, name] = handler.split('.');
      const target = classes(before, path).find(c => c.name?.text === cls);
      const member = target.members.find(m => ts.isMethodDeclaration(m) && m.name.getText() === name);
      const input = member.parameters.map(p => {
        const key = p.name.getText();
        if(p.type?.getText()==='string') return key+'-1';
        if (/^(org|organization)$/.test(key)) return { id:'org-1',name:'Fixture',subscription:{},users:[] };
        if (key === 'user') return {id:'user-1',email:'person@example.invalid',isSuperAdmin:true};
        if (/^(req|request)$/.test(key)) return {headers:{},cookies:{},query:{},body:{},ip:'192.0.2.2'};
        if (/^(res|response)$/.test(key)) return '<response>';
        if (p.type?.getText() === 'number') return 2;
        if (p.type?.getText() === 'boolean') return false;
        if (/^(body|dto|params|query|data|input|file)$/.test(key)) return {
          url:'https://fixture.invalid/test.png',id:key+'-1',name:'Fixture',email:'person@example.invalid',provider:'LOCAL',page:1,limit:10,
          integrationId:'channel-1',postId:'post-1',timezone:'UTC',type:'draft',posts:[],
        };
        return key+'-1';
      });
      class HttpError extends Error {
        constructor(message,status=400){super(String(message));this.status=status;this.detail=json(message);}
      }
      const env = {
        HttpException:HttpError,BadRequestException:HttpError,NotEnoughScopes:class extends Error {},
        getCookieUrlFromDomain:()=> 'fixture.invalid',pricing:{FREE:{channel:5}},
        extractBasicCredentials:()=>null, HttpStatus:{BAD_REQUEST:400},
        dayjs:()=>({subtract(){return this;},startOf(){return this;},endOf(){return this;},toDate:()=>new Date(0)}),
        Sentry:{metrics:{count(){}}}, URLSearchParams, URL,
        makeSecureId:()=> 'fixture-id',
        getSsrfSafeDispatcher:()=>'<dispatcher>',process:{env:{FRONTEND_URL:'https://fixture.invalid'}}, Date:class extends Date {
        constructor(...args){super(...(args.length ? args : [0]));} static now(){return 0;}
      }};

      async function run(index) {
        const fault = new Error('fixture unavailable');
        const calls = [], output = [];
        const service = key => new Proxy({}, {get: (_, operation) => (...args) => {
          calls.push([key + '.' + String(operation),json(args)]);
          throw fault;
        }});
        for (const key of ['FarcasterProvider','TelegramProvider','MoltbookProvider']) {
          env[key] = class {constructor(){return service(key);}};
        }
        env.fetch=service('http').fetch;
        env.AuthService=service('AuthService');
        env.handleR2Upload=service('storage').upload;
        env.ioRedis=service('redis');
        const receiver = new Proxy({}, {get: (_, key) => {
          if(key==='provider') return () => service('billingProvider');
          if(key==='assertSuperAdmin') return u => assert(u.isSuperAdmin);
          if(key==='getRequestUserId') return ()=>'user-1';
          if(['connectSocialInternal','verifyEnterpriseToken','generateImage','assertNoOtherSubscribedAccount'].includes(key)) return () => {calls.push([key]);throw fault;};
          return service(String(key));
        }});
        const response = {};
        for (const op of ['write','type','status','json','send','end','redirect','setHeader','header','cookie','clearCookie']) {
          response[op] = (...args) => { output.push([op,json(args)]); return response; };
        }
        const args = json(input).map(v=>v==='<response>'?response:v);
        let result;
        try {
          const value = await methods(path,cls,name,env).pair[index].apply(receiver,args);
          result = value===response?'<response>':json(value);
        } catch (error) {
          if (error===fault) result='<propagated>';
          else if(error instanceof HttpError) result={http:error.status,error:error.detail};
          else if(error.message==='Invalid state' && name==='saveProviderPage') result={error:error.message};
          else throw error;
        }
        if (!calls.length && !output.length) {
          if(handler==='PublicController.createAgent') assert.equal(result,'<undefined>');
          else if(name==='getActiveIntegrations') assert.deepEqual(result,{connected:true});
          else assert(result?.http || result?.error==='Invalid state','no effect');
        }
        return {calls,output,result};
      }
      try {
        const a = await run(0), b = await run(1);
        assert.deepEqual(a,b);
        assert.doesNotMatch(JSON.stringify(a), /is not defined|is not a function|Cannot read properties/);
        checks.push({handler, ...a});
      } catch(error) {
        throw new Error(handler + ': ' + error.message);
      }
    }
  }
  return checks;
};
