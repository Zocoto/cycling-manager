import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeManagedTestPreparers} from './managed-test-preparers.mjs';

const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const teamIds=[id(1),id(2)];
const quote=(overrides={})=>({team_id:id(1),contract_id:id(10),level:4,duration_days:1,bonus_percentage:42.5,price_for_10000:8400,...overrides});
const staff=(overrides={})=>({team_id:id(1),contract:{id:id(10),team_id:id(1)},member:{role:'race_preparer',level:4},...overrides});
const build=(quotes,staffRows=[])=>normalizeManagedTestPreparers({staffRows,quoteRows:[{preflight:{preparers:quotes}}],teamIds});

test('native quote supplies real duration, nationality/institute bonus and reduced price',()=>{
  const result=build([quote()],[staff()]);
  assert.deepEqual(result,[{team_id:id(1),contract_id:id(10),level:4,duration_days:1,bonus_percentage:42.5,
    resulting_bonus:2.85,cost_reduction_percentage:16,quoted_price_for_10000:8400,rider_capacity:3}]);
});

test('quotes recover race preparers omitted by the old staff role filter',()=>{
  const before=quote(),result=build([before],[staff({member:{role:'doctor',level:2}})]);
  assert.equal(result.length,1);assert.equal(result[0].resulting_bonus,2.85);assert.equal(before.bonus_percentage,42.5);
});

test('no preparer keeps the normal no-staff fallback and an observed preparer cannot use a guessed quote',()=>{
  assert.deepEqual(build(null),[]);assert.deepEqual(normalizeManagedTestPreparers({staffRows:[],quoteRows:[],teamIds}),[]);
  assert.throws(()=>build(null,[staff()]),/Native quote required/);
});

test('unreduced price and two-day native duration remain exact',()=>{
  const result=build([quote({duration_days:2,bonus_percentage:12.5,price_for_10000:10000})])[0];
  assert.equal(result.resulting_bonus,2.25);assert.equal(result.cost_reduction_percentage,0);assert.equal(result.duration_days,2);
});

test('malformed, foreign, duplicate or mismatched native quotes fail closed',()=>{
  assert.throws(()=>build([quote({team_id:id(99)})]),/Foreign/);
  assert.throws(()=>build([quote(),quote()]),/Duplicate/);
  assert.throws(()=>build([quote({team_id:id(2)})],[staff()]),/ownership/);
  assert.throws(()=>build([quote({duration_days:null})]),/Missing native/);
  assert.throws(()=>build([quote({price_for_10000:7000})]),/price reduction/);
  assert.throws(()=>build([quote({bonus_percentage:'invalid'})]),/Missing native/);
});
