// NAV publication grace counts confirmed Korean business sessions, never
// dates inferred from an empty feed. Unknown calendar fails closed.
import {krxSessionStatus} from './krx-session-calendar.mjs';

const ONE_DAY=86400000;
const toDay=(value)=>{
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return NaN;
 const ms=Date.parse(value+'T00:00:00Z');
 return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===value?ms:NaN;
};
function openDaysAfter(start,end,session){
 const a=toDay(start),b=toDay(end);
 if(!Number.isFinite(a)||!Number.isFinite(b)||b<a||b-a>14*ONE_DAY)return null;
 let count=0;
 for(let day=a+ONE_DAY;day<=b;day+=ONE_DAY){
  const status=session(new Date(day).toISOString().slice(0,10));
  if(status==='OPEN')count++;
  else if(status!=='CLOSED')return null;
 }
 return count;
}
export function hasFundNavPublicationGrace({date,today,latestPublishedDate,session=krxSessionStatus}={}){
 if(!(toDay(latestPublishedDate)<toDay(date))||!(toDay(date)<=toDay(today)))return false;
 if(session(date)!=='OPEN')return false;
 const unpublishedSessions=openDaysAfter(latestPublishedDate,date,session);
 const waitedSessions=openDaysAfter(date,today,session);
 return unpublishedSessions!==null&&unpublishedSessions>=1&&unpublishedSessions<=2&&
  waitedSessions!==null&&waitedSessions<=2;
}
export function shouldCarryDuringNavPublicationWait(row,{closeDate,today,latestPublishedDate}={}){
 if(!row||!(toDay(row.date)<=toDay(closeDate))||!(toDay(closeDate)<=toDay(today))||
    row.publicationExpected!==true||row.valuationRequired!==true||
    row.unitsApplied!==true||row.reconciled!==true||
    !['UNPUBLISHED','NAV_MISSING'].includes(row.navState))return false;
 const derived=['EXISTING_VALID','WRITE_REQUIRED','NOT_CREATED'];
 if(!derived.includes(row.evaluationState)||!derived.includes(row.snapshotState))return false;
 return hasFundNavPublicationGrace({date:row.date,today,latestPublishedDate});
}
