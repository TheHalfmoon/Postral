#!/usr/bin/env node
'use strict';
// Deliberately limited to read operations and drafts. No live delivery controls.
const {readFileSync} = require('node:fs');
const [op,...params]=process.argv.slice(2);
function usage(){
  console.log('postral me | connected | groups | media PAGE | media-status ID | channels | settings CHANNEL_ID | missing POST_ID | notifications PAGE | post-analytics POST_ID DAYS | clips PAGE | clip ID | analytics CHANNEL_ID DAYS | posts FROM_ISO TO_ISO | draft CHANNEL_ID PROVIDER DATE_ISO | upload FILE.png');
  console.log('Set POSTRAL_API_ORIGIN and POSTRAL_ACCESS_TOKEN privately. Pipe draft text on stdin.');
}
function time(s){
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(s)) throw Error();
  const value=new Date(s).toISOString();
  if(value!==s && value.replace('.000Z','Z')!==s) throw Error();
  return value;
}
async function main(){
  if(!op||op==='--help'){ usage();return; }
  const origin=process.env.POSTRAL_API_ORIGIN;
  const token=process.env.POSTRAL_ACCESS_TOKEN;
  if(!origin||!token||/\s/.test(token))throw Error();
  const url=new URL(origin);
  if(![url.origin,url.origin+'/'].includes(origin)||
    !(url.protocol==='https:' || (url.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname))))throw Error();
  const headers={Authorization:token,Accept:'application/json'};
  let path,body;
  if(op==='channels'&&!params.length)path='integrations';
  else if(['me','connected','groups'].includes(op)&&!params.length)path=op==='connected'?'is-connected':op;
  else if(op==='notifications'&&params.length===1&&/^(0|[1-9][0-9]{0,5})$/.test(params[0])){
    path='notifications?page='+params[0];
  }else if(['settings','missing'].includes(op)&&params.length===1&&/^[a-zA-Z0-9_-]{1,128}$/.test(params[0])){
    path=op==='settings'?'integration-settings/'+params[0]:'posts/'+params[0]+'/missing';
  }else if(op==='media'&&params.length===1&&/^[1-9][0-9]{0,5}$/.test(params[0])){
    path='media?page='+params[0];
  }else if(op==='media-status'&&params.length===1&&/^[a-zA-Z0-9_-]{1,128}$/.test(params[0])){
    path='media/'+params[0]+'/status';
  }else if(op==='clips'&&params.length===1&&/^[1-9][0-9]{0,5}$/.test(params[0])){
    path='clipping?page='+params[0];
  }else if(op==='clip'&&params.length===1&&/^[a-zA-Z0-9_-]{1,128}$/.test(params[0])){
    path='clipping/'+params[0];
  }else if(['analytics','post-analytics'].includes(op)&&params.length===2){
    const [channel,days]=params;
    if(!/^[A-Za-z0-9_-]{1,128}$/.test(channel)||!['1','7','30','90'].includes(days))throw Error();
    path=(op==='analytics'?'analytics/':'analytics/post/')+channel+'?date='+days;
  }else if(op==='posts'&&params.length===2){
    const [startDate,endDate]=params.map(time);
    if(startDate>=endDate)throw Error();
    path='posts?'+new URLSearchParams({startDate,endDate});
  }else if(op==='draft'&&params.length===3){
    const [id,provider,date]=params;
    if(!/^[\w-]+$/.test(id)||!/^[a-z0-9-]+$/.test(provider))throw Error();
    const content=readFileSync(0,'utf8');
    if(!content.trim())throw Error();
    path='posts';
    headers['Content-Type']='application/json';
    body=JSON.stringify({type:'draft',date:time(date),tags:[],shortLink:false,posts:[
      {integration:{id},settings:{__type:provider},value:[{content,image:[]}]}
    ]});
  }else if(op==='upload'&&params.length===1){
    const bytes=readFileSync(params[0]);
    if(!bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))throw Error();
    path='upload';
    body=new FormData();
    body.append('file',new Blob([bytes],{type:'image/png'}),'image.png');
  }else throw Error();
  const response=await fetch(url.origin+'/public/v1/'+path,{headers,body,method:body?'POST':'GET',
    signal:AbortSignal.timeout(30000),redirect:'error'});
  if(!response.ok){
    console.error('Postral HTTP '+response.status);
    process.exitCode=response.status===401||response.status===403?3:1;
    return;
  }
  const result=await response.json();
  if(op==='channels'){
    if(!Array.isArray(result))throw Error();
    console.log(JSON.stringify(result.map(({id,identifier,name,disabled})=>({id,identifier,name,disabled}))));
  }else console.log(JSON.stringify(result));
}
main().catch(()=>{
  console.error('Check the Postral origin, credentials, arguments and connection. Check saved state before resubmitting.');
  process.exitCode=2;
});
