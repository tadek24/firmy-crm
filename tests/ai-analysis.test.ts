import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { closeTestDatabase } from '../lib/database';
import { upsertRegistry, updateCrm, getCompany } from '../lib/store';
import { normalizeCeidg } from '../lib/registries';
import { extractJson, geminiBodies, aiProvider, aiStatus, aiUsage, performAnalysis, publicProfile, publicUrl, readGeminiReport, requestAnalysis } from '../lib/ai-analysis';

const site = 'https://firma.example/';
const report = {
  summary:'Dopasowanie usług WWW',
  verification:{checks:[{item:'NIP',result:'zgodne',note:'NIP w stopce',sourceUrl:site},{item:'Miejscowość',result:'rozbieżne',note:'Inny adres',sourceUrl:'https://invented.example/'},{item:'Nazwa',result:'zgodne',note:'Nazwa w nagłówku',sourceUrl:site}]},
  potential:{level:'wysoki',score:140,reasons:['Aktywna firma','Brak sklepu'],nextStep:'Zadzwoń i zapytaj o sprzedaż online'},
  website:{url:site,identity:'potwierdzona',evidence:'NIP w źródle',findings:[{statement:'Oferta usług',sourceUrl:site},{statement:'Niepoparty fakt',sourceUrl:'https://invented.example/'}],improvements:[{action:'Formularz zapytań',benefit:'Ułatwienie kontaktu',basis:'fakt',sourceUrl:'https://invented.example/'}]},
  marketplaces:[{channel:'Allegro',country:'Polska',potential:'wysoki',reason:'Hipoteza',offer:'Integracja',requirements:['Sprawdzić asortyment'],sourceUrl:'https://invented.example/'}],
  questions:['Jaki jest asortyment?'],limitations:['Nie mierzono wydajności'],
};
const gemini = (body: unknown = report, retrieved = true) => ({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(body)}]},urlContextMetadata:{urlMetadata:retrieved ? [{retrievedUrl:site,urlRetrievalStatus:'URL_RETRIEVAL_STATUS_SUCCESS'}] : []}}],usageMetadata:{promptTokenCount:100,candidatesTokenCount:50}});

test('Agent validation keeps only sourced facts, scores verification and clamps potential', () => {
  assert.equal(aiProvider(),'gemini');
  const result = readGeminiReport(gemini(), site);
  assert.equal(result.website.findings.length,1); assert.equal(result.website.improvements[0].basis,'hipoteza');
  assert.equal(result.marketplaces[0].potential,'brak danych');
  assert.equal(result.verification?.checks[1].result,'nie sprawdzono'); assert.equal(result.verification?.status,'zgodne');
  assert.equal(result.potential?.score,100); assert.equal(result.potential?.level,'wysoki');
  const unsourced = readGeminiReport(gemini(report,false), site);
  assert.equal(unsourced.verification?.status,'brak danych'); assert.ok(unsourced.verification?.checks.every(v => v.result === 'nie sprawdzono'));
  const noPotential = readGeminiReport(gemini({...report,potential:{level:'nieznany',score:5,reasons:[],nextStep:''}}), site);
  assert.equal(noPotential.potential,undefined);
  assert.equal(publicUrl('http://127.0.0.1/test'),''); assert.equal(publicUrl('https://user:password@firma.example'),'');
});
test('Agent budget reservation, repeated clicks, saved reports, privacy, failures and import preservation', async () => {
  const directory=mkdtempSync(path.join(tmpdir(),'crm-ai-')); process.env.CRM_TEST_DB_PATH=path.join(directory,'test.sqlite');
  process.env.GEMINI_API_KEY='test-only-not-a-real-key'; process.env.CRM_GEMINI_FREE_TIER_CONFIRMED='true'; process.env.CRM_AI_DAILY_LIMIT='2';
  const originalFetch=globalThis.fetch; let calls=0;
  try {
    const fixture=normalizeCeidg({id:'ai-test',nazwa:'Usługi testowe',status:'AKTYWNY',telefon:'123456789',email:'private@example.com',www:site,rokPkd:'2007',pkdGlowny:{kod:'62.01.Z',nazwa:'Oprogramowanie'}});
    const company=(await upsertRegistry([fixture],'CEIDG'))[0];
    const edited=await updateCrm(company.id,{note:'Prywatne ustalenia',assignee:'Basia',tags:['Pilne'],crmRevision:company.crmRevision || '0'});
    const profile=publicProfile(edited); const serialized=JSON.stringify(profile);
    assert.equal(profile.hasRegistryPhone,true); assert.equal(profile.hasRegistryEmail,true);
    for (const privateValue of ['Prywatne ustalenia','Basia','Pilne','private@example.com','123456789','test-only-not-a-real-key']) assert.ok(!serialized.includes(privateValue));
    globalThis.fetch=async (url,options) => {
      calls++; assert.match(String(url),/^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-3\.8-flash:generateContent$/);
      const body=JSON.parse(String(options?.body)); assert.equal(body.store,undefined); assert.equal(body.contents[0].parts[0].text,serialized);
      assert.equal(body.generationConfig.responseMimeType,'application/json'); assert.ok(body.generationConfig.responseJsonSchema.required.includes('verification')); assert.ok(body.generationConfig.responseJsonSchema.required.includes('potential'));
      assert.deepEqual(body.tools,[{url_context:{}}]);
      return Response.json(gemini());
    };
    const first=await requestAnalysis(company.id); const repeated=await requestAnalysis(company.id);
    assert.equal(first.created,true); assert.equal(repeated.created,false); assert.equal(first.task.taskId,repeated.task.taskId); assert.equal(await aiUsage(),1);
    await performAnalysis(company.id,first.task.taskId); await performAnalysis(company.id,first.task.taskId);
    assert.equal(calls,1); assert.equal((await aiStatus(company.id))?.state,'completed');
    assert.equal((await requestAnalysis(company.id)).created,false); assert.equal(await aiUsage(),1);
    await upsertRegistry([{...fixture,name:'Odświeżona firma'}],'CEIDG');
    assert.equal((await aiStatus(company.id))?.report?.summary,report.summary);
    const preserved=await getCompany(company.id); assert.equal(preserved?.note,edited.note); assert.equal(preserved?.crmRevision,edited.crmRevision);
  } finally {
    globalThis.fetch=originalFetch; await closeTestDatabase();
    for(const key of ['CRM_TEST_DB_PATH','GEMINI_API_KEY','CRM_GEMINI_FREE_TIER_CONFIRMED','CRM_AI_DAILY_LIMIT'])delete process.env[key];
    rmSync(directory,{recursive:true,force:true});
  }
});
test('Agent is disabled without a free-tier key and can be switched off explicitly', async () => {
  await assert.rejects(requestAnalysis('x'),/GEMINI_API_KEY/);
  process.env.GEMINI_API_KEY='k'; process.env.CRM_GEMINI_FREE_TIER_CONFIRMED='true'; process.env.CRM_AI_ENABLED='false';
  try { await assert.rejects(requestAnalysis('x'),/GEMINI_API_KEY/); }
  finally { for (const key of ['GEMINI_API_KEY','CRM_GEMINI_FREE_TIER_CONFIRMED','CRM_AI_ENABLED']) delete process.env[key]; }
});

test('Agent falls back to simpler Gemini requests and reads JSON wrapped in a code block', () => {
  const bodies=geminiBodies({website:site} as never);
  assert.equal(bodies.length,3);
  assert.ok(bodies[0].generationConfig.responseJsonSchema);
  assert.equal(bodies[1].generationConfig.responseMimeType,'application/json'); assert.ok(!('responseJsonSchema' in bodies[1].generationConfig));
  assert.ok(!('responseMimeType' in bodies[2].generationConfig)); assert.match(bodies[2].systemInstruction.parts[0].text,/WYŁĄCZNIE jednym obiektem JSON/);
  assert.ok(bodies.every(b => !('store' in b) && JSON.stringify(b.tools)==='[{"url_context":{}}]'));
  assert.equal(extractJson('Oto raport:\n```json\n{"a":1}\n```'),'{"a":1}');
  assert.throws(() => extractJson('brak danych'));
  const wrapped=gemini(report); wrapped.candidates[0].content.parts[0].text='```json\n'+JSON.stringify(report)+'\n```';
  assert.equal(readGeminiReport(wrapped,site).summary,report.summary);
});
