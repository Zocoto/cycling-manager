import test from 'node:test';
import assert from 'node:assert/strict';
import {buildManagedTestCurrentContractsSql,normalizeManagedTestOwnedRows} from './managed-test-ownership.mjs';
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const identities=Array.from({length:20},(_,i)=>({team_id:id(100+i),team_season_id:id(200+i),director_id:id(300+i),auth_user_id:id(400+i),season_id:id(1),game_year:6,current_day_number:6}));
const team=identities[0];
const rider=n=>({team_id:team.team_id,rider:{id:id(n)}});
const proof=(n,changes={})=>({team_id:team.team_id,team_season_id:team.team_season_id,season_id:team.season_id,current_game_year:6,
  contract_status:'active',start_game_year:6,end_game_year:6,is_current:true,rider_id:id(n),...changes});

test('ownership SQL is a bounded read-only native-year diagnostic for the twenty exact identities',()=>{
  const sql=buildManagedTestCurrentContractsSql(identities);
  assert.match(sql,/BEGIN READ ONLY/);assert.match(sql,/statement_timeout='5s'/);assert.match(sql,/lock_timeout='250ms'/);assert.match(sql,/LIMIT 2001/);
  assert.match(sql,/starts\.game_year<=scope\.game_year AND ends\.game_year>=scope\.game_year/);
  assert.match(sql,/d\.auth_user_id=wanted\.auth_user_id/);assert.match(sql,/s\.game_year=6/);
  assert.match(buildManagedTestCurrentContractsSql(identities,{outOfPeriodOnly:true}),/WHERE NOT is_current/);
  assert.throws(()=>buildManagedTestCurrentContractsSql(identities.slice(1)),/twenty/);
});

test('current ownership excludes future and expired active-status contracts',()=>{
  const rows=[rider(10),rider(11),rider(12)];
  const result=normalizeManagedTestOwnedRows(rows,[proof(10),proof(11,{start_game_year:7,end_game_year:8,is_current:false}),proof(12,{start_game_year:4,end_game_year:5,is_current:false})],identities);
  assert.deepEqual(result,[rows[0]]);assert.equal(rows.length,3);
});

test('a transferred-away rider is excluded and a new current owner requires refreshed rider data',()=>{
  assert.deepEqual(normalizeManagedTestOwnedRows([rider(10),rider(11)],[proof(11)],identities),[rider(11)]);
  assert.throws(()=>normalizeManagedTestOwnedRows([rider(10)],[proof(11)],identities),/Current owned rider missing/);
});

test('legacy bounded contract-validity quotes follow the same native year rule',()=>{
  const result=normalizeManagedTestOwnedRows([rider(10),rider(11)],[{team_id:team.team_id,rider_id:id(10),status:'active',start_year:5,end_year:6,eligible_this_season:true},
    {team_id:team.team_id,rider_id:id(11),status:'active',start_year:7,end_year:7,eligible_this_season:false}],identities);
  assert.deepEqual(result,[rider(10)]);
});

test('unproven stale snapshots, foreign ownership and inconsistent native proofs fail closed',()=>{
  assert.throws(()=>normalizeManagedTestOwnedRows([rider(10)],null,identities),/Refresh current-contracts/);
  assert.deepEqual(normalizeManagedTestOwnedRows([{...rider(10),current_contract_owner:true}],null,identities),[{...rider(10),current_contract_owner:true}]);
  assert.throws(()=>normalizeManagedTestOwnedRows([rider(10)],[proof(10,{team_id:id(999)})],identities),/Foreign/);
  assert.throws(()=>normalizeManagedTestOwnedRows([rider(10)],[proof(10,{end_game_year:5})],identities),/proof mismatch/);
});
