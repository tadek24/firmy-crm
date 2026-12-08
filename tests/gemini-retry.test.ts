import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { closeTestDatabase } from '../lib/database';
import { upsertRegistry } from '../lib/store';
import { normalizeCeidg } from '../lib/registries';
import { aiStatus, geminiModels, GEMINI_MODEL, performAnalysis, requestAnalysis } from '../lib/ai-analysis';

const url='https://firma.example/';
const raw={summary:'Raport z modelu zapasowego',website:{url,identity:'potwierdzona',evidence:'NIP',findings:[{statement:'Oferta',sourceUrl:url}],improvements:[]},marketplaces:[],questions:[],limitations:[]};
const ok=()=>Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(raw)}]},urlContextMetadata:{urlMetadata:[{retrievedUrl:url,urlRetrievalStatus:'URL_RETRIEVAL_STATUS_SUCCESS'}]}}],usageMetadata:{promptTokenCount:1,candidatesTokenCount:1}});
const busy=()=>Response.json({error:{message:'This model is currently experiencing high demand.'}},{status:503});
const keys=['CRM_TEST_DB_PATH','GEMINI_API_KEY','CRM_GEMINI_FREE_TIER_CONFIRMED','GEMINI_RETRY_DELAY_MS','GEMINI_FALLBACK_MODELS'];

test('Overloaded Gemini model is retried, replaced by a free fallback and explained when all are busy', async () => {
  const directory=mkdtempSync(path.join(tmpdir(),'crm-retry-'));
  Object.assign(process.env,{CRM_TEST_DB_PATH:path.join(directory,'test.sqlite'),GEMINI_API_KEY:'test-key',CRM_GEMINI_FREE_TIER_CONFIRMED:'true',GEMINI_RETRY_DELAY_MS:'0',GEMINI_FALLBACK_MODELS:'zapasowy-model'});
  const originalFetch=globalThis.fetch; const called: string[]=[];
  try {
    assert.deepEqual(geminiModels(),[GEMINI_MODEL,'zapasowy-model']);
    const company=(await upsertRegistry([normalizeCeidg({id:'retry-test',nazwa:'Firma retry',status:'AKTYWNY',www:url})],'CEIDG'))[0];
    globalThis.fetch=async(endpoint)=>{ const model=decodeURIComponent(String(endpoint).split('/models/')[1].split(':')[0]); called.push(model); return model==='zapasowy-model' ? ok() : busy(); };
    const job=await requestAnalysis(company.id); await performAnalysis(company.id,job.task.taskId);
    const status=await aiStatus(company.id);
    assert.equal(status?.state,'completed'); assert.equal(status?.report?.model,'zapasowy-model');
    assert.deepEqual(called,[GEMINI_MODEL,GEMINI_MODEL,'zapasowy-model']);
    const busyCompany=(await upsertRegistry([normalizeCeidg({id:'busy-test',nazwa:'Firma busy',status:'AKTYWNY',www:url})],'CEIDG'))[0];
    globalThis.fetch=async()=>busy();
    const realNow=Date.now; Date.now=()=>realNow()+60000; // skip the 12-second throttle between runs
    const busyJob=await requestAnalysis(busyCompany.id); Date.now=realNow; await performAnalysis(busyCompany.id,busyJob.task.taskId);
    const failed=await aiStatus(busyCompany.id);
    assert.equal(failed?.state,'failed'); assert.match(String(failed?.error),/przeciążone/);
  } finally {
    globalThis.fetch=originalFetch; await closeTestDatabase();
    for(const key of keys) delete process.env[key];
    rmSync(directory,{recursive:true,force:true});
  }
});
