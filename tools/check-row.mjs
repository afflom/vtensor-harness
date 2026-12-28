// Differential fixture, run once per packaged worker. No production overrides.
import {withForkWorkers} from './fork-worker.mjs';
import {identity} from '../src/prism/intent.mjs';
import assert from 'node:assert/strict';

await withForkWorkers(async(open,trial)=>{
  await open(async({call,id_slot,workingSet})=>{
    const prompt={
      messages:[
        {role:'system',content:'Answer the question with the requested value alone.'},
        {role:'user',content:'Which sample has the largest mass in grams? Return only its letter.\nA 32\nB 39\nC 12\nD 19\nE 13\nF 50\nG 16\nH 9\nI 18\nJ 20\nK 33\nL 12\nM 30\nN 21\nO 42\nP 24\nQ 15\nR 21\nS 8\nT 25\nU 14\nV 29\nW 23\nX 22\nY 38\nZ 17'}
      ],chat_template_kwargs:{enable_thinking:false},
      cache_prompt:false,id_slot,temperature:0,logprobs:true,top_logprobs:5,max_tokens:1
    };
    const start=performance.now();
    const response=await call('/v1/chat/completions',prompt);
    const elapsedMs=performance.now()-start;
    const {prompt_n:fresh,cache_n:cached,prompt_ms:prefillMs}=response.timings;
    const choice=response.choices[0];
    const ranks=choice.logprobs.content[0].top_logprobs;
    assert.equal(cached,0);
    assert.equal(ranks.length,5);
    Object.assign(trial,{request:identity(prompt),fresh,cached,prefillMs,elapsedMs,
      scores:identity(ranks),first:choice.message.content,expected:'F',
      correctFirst:choice.message.content?.trim()==='F',memory:workingSet()});
  });
});
