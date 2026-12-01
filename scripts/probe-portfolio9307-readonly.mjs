import {readOfficialCredit} from './briefing-kofia-liquidity.mjs';
import {probeNhCmeQuoteContract} from './nh-cme-quote-proxy-proposal.mjs';

const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const credit=await readOfficialCredit(date);
console.log(JSON.stringify({source:'FSC_KOFIA',date,unit:'KRW_MILLION',...credit}));
const cme=await probeNhCmeQuoteContract({url:process.env.GAS_WEB_APP_URL,token:process.env.GAS_ACCESS_TOKEN});
console.log(JSON.stringify(cme));
if(credit.state!=='VERIFIED'||cme.shapeVerified!==4)process.exitCode=1;
