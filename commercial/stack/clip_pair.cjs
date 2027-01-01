'use strict';
// Disposable service boundary. All application routes, repositories, metering,
// selection rules and Temporal activities run from the checked-out application.
const assert=require('node:assert/strict');
const os=require('node:os');
const fs=require('node:fs');
const path=require('node:path');
const Module=require('node:module');
const {execFileSync}=require('node:child_process');
const home=os.homedir();
assert.match(home,/^\/tmp\/postral-cloud\.[a-zA-Z0-9]{8}$/);
assert.deepEqual(Object.keys(os.networkInterfaces()),['lo']);
assert.notEqual(process.getuid(),0);
assert.equal(process.env.STORAGE_PROVIDER,'local');
assert.equal(process.env.TEMPORAL_ADDRESS,'127.0.0.1:7233');
assert(!process.env.OPENAI_API_KEY);
const dir=path.join(home,'clip-lab');
const mark=value=>fs.appendFileSync(path.join(dir,'calls'),value+'\n');
function file(key){
  assert.match(key,/^[a-zA-Z0-9_-]+\.(?:json|mp4|ogg|jpg)$/);
  return path.join(dir,key);
}
const ff=(...args)=>execFileSync('ffmpeg',['-nostdin','-loglevel','error','-y',...args],{timeout:25000});
function processor(type){
  return {
    async submit(job){
      assert.equal(job.type,type);
      assert.equal(job.version,1);
      assert.equal(job.source.url,fs.readFileSync(path.join(dir,'input'),'utf8'));
      const id=job.reference;
      mark(type);
      let result;
      if(type==='ingest'){
        assert(job.limits.max_duration_seconds>=15);
        ff('-i',file(job.source.url),'-vn','-c:a','libopus',file(job.audio.url));
        result={status:'completed',source:{duration_seconds:15},audio:job.audio};
      }else{
        const [clip]=job.clips;
        assert.equal(job.clips.length,1);
        assert.deepEqual([clip.start_seconds,clip.end_seconds],[1,13]);
        assert.equal(job.captions.words[0].text,'Sample');
        if(!fs.existsSync(path.join(dir,'retried'))){
          fs.writeFileSync(path.join(dir,'retried'),id);
          result={status:'failed',failure:{retryable:true}};
        }else{
          assert.equal(fs.readFileSync(path.join(dir,'retried'),'utf8'),id);
          const output=file(clip.output.url);
          ff('-ss','1','-i',file(job.source.url),'-t','12','-vf','scale=1080:1920','-threads','1',
             '-c:v','libx264','-preset','ultrafast','-c:a','aac',output);
          ff('-i',output,'-frames:v','1','-threads','1',file(clip.thumbnail.url));
          result={status:'completed',clips:[{reference:clip.reference,status:'completed',thumbnail:clip.thumbnail}]};
        }
      }
      const key=type+'-'+id;
      fs.writeFileSync(file(key+'.json'),JSON.stringify(result));
      return key;
    },
    async status(id){
      mark('poll-'+type);
      return {status:'completed',result:JSON.parse(fs.readFileSync(file(id+'.json')))};
    },
  };
}
const load=Module._load;
Module._load=function(name,...args){
  const exports=load.call(this,name,...args);
  if(/upload\.factory(?:\.js)?$/.test(name)&&exports.UploadFactory){
    const factory=exports.UploadFactory;
    factory.createIngestProcessor=()=>processor('ingest');
    factory.createClipProcessor=()=>processor('clip');
    if(!factory.fixtureStorage){
      const create=factory.createStorage.bind(factory);
      factory.fixtureStorage=true;
      factory.createStorage=()=>Object.assign(create(),{
        signDownloadUrl:key=>key,signUploadUrl:key=>key,
        publicUrl:key=>'http://127.0.0.1:4200/uploads/'+key,
        writeFile:(key,value)=>fs.writeFileSync(file(key),value),
        readFile:key=>fs.readFileSync(file(key),'utf8'),
        removeFile:key=>fs.rmSync(file(path.basename(key)),{force:true}),
      });
    }
  }
  if(/deepgram\.service(?:\.js)?$/.test(name)&&exports.DeepgramService){
    exports.DeepgramService.prototype.transcribeUrl=async url=>{
      assert(fs.statSync(file(url)).size>100);
      mark('speech');
      return {language:'en',segments:[{text:'Sample',start:1,end:13}],words:[{text:'Sample',start:2,end:3}],word_level:true};
    };
  }
  if(/openai\.service(?:\.js)?$/.test(name)&&exports.OpenaiService){
    exports.OpenaiService.prototype.pickClips=async (title,language,segments,max)=>{
      assert.equal(language,'en');
      assert.equal(max,1);
      assert.equal(segments[0].text,'Sample');
      mark('selection');
      return [{from:0,to:0,title:'Sample',content:'Clip'}];
    };
  }
  return exports;
};
