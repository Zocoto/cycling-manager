// Offline normalization of the read-only, native reconnaissance quotes.
import assert from 'node:assert/strict';

const uuid=value=>{assert.match(value??'',/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i,'Expected preparer UUID');return value;};
const finite=(value,label)=>{assert.ok(value!==null&&value!==undefined&&Number.isFinite(Number(value)),`Missing native ${label}`);return Number(value);};
const round=value=>Math.round((value+Number.EPSILON)*100)/100;

/** Use quotes even if an older staff snapshot accidentally excluded race_preparer. */
export function normalizeManagedTestPreparers({staffRows,quoteRows=[],teamIds}){
  assert.ok(Array.isArray(staffRows)&&Array.isArray(quoteRows)&&Array.isArray(teamIds));
  const allowedTeams=new Set(teamIds.map(uuid)),staffByContract=new Map();
  for(const row of staffRows){
    if(row.member?.role!=='race_preparer')continue;
    assert.ok(allowedTeams.has(row.team_id),'Foreign preparer in staff snapshot');
    assert.equal(row.contract.team_id,row.team_id,'Staff contract team mismatch');
    const key=uuid(row.contract.id);assert.ok(!staffByContract.has(key),'Duplicate staff preparer');staffByContract.set(key,row);
  }
  const nativeQuotes=[];
  for(const row of quoteRows){
    assert.ok(row.preflight&&Object.hasOwn(row.preflight,'preparers'),'Unexpected native preparer quotes');
    assert.ok(row.preflight.preparers===null||Array.isArray(row.preflight.preparers),'Invalid native preparer quotes');
    nativeQuotes.push(...row.preflight.preparers??[]);
  }
  const contracts=new Set();
  const preparers=nativeQuotes.map(quote=>{
    const contractId=uuid(quote.contract_id),teamId=uuid(quote.team_id);assert.ok(allowedTeams.has(teamId),'Foreign native preparer quote');
    assert.ok(!contracts.has(contractId),'Duplicate native preparer quote');contracts.add(contractId);
    const staff=staffByContract.get(contractId);if(staff)assert.equal(staff.team_id,teamId,'Native preparer ownership mismatch');
    const level=finite(quote.level,'preparer level'),duration=finite(quote.duration_days,'preparer duration'),bonus=finite(quote.bonus_percentage,'preparer bonus');
    const price=finite(quote.price_for_10000,'preparer price');
    assert.ok(Number.isInteger(level)&&level>=0&&level<=100,'Invalid native preparer level');
    assert.ok(Number.isInteger(duration)&&duration>=1&&duration<=3,'Invalid native preparer duration');
    assert.ok(bonus>=0&&bonus<=1000,'Invalid native preparer bonus');assert.ok(price>=8000&&price<=10000,'Invalid native preparer price reduction');
    const reduction=Math.round((1-price/10000)*100*10000)/10000;
    return {team_id:teamId,contract_id:contractId,level,duration_days:duration,bonus_percentage:bonus,
      resulting_bonus:round(2*(1+bonus/100)),cost_reduction_percentage:reduction,quoted_price_for_10000:price,rider_capacity:3};
  });
  for(const contractId of staffByContract.keys())assert.ok(contracts.has(contractId),'Native quote required for every active race preparer');
  return preparers.sort((a,b)=>a.team_id.localeCompare(b.team_id)||a.contract_id.localeCompare(b.contract_id));
}
