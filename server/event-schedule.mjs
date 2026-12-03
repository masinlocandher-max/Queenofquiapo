// The organizer edition record is authoritative. The checked-in confirmed dates and
// screening programme let the pages and downloads remain useful during an outage.
const eventPending='To be announced';
const eventPendingBadge='<span class="tbc">'+eventPending+'</span>';
const eventPlain=value=>typeof value==='string'?value.trim():'';
const eventHtml=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const eventDateValid=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&
  !Number.isNaN(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;

function eventLocal(instant,timezone) {
  if(typeof instant!=='string'||!/(?:Z|[+-]\d{2}:\d{2})$/i.test(instant)||!Number.isFinite(Date.parse(instant)))return null;
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(instant)).map(({type,value})=>[type,value]));
  return {date:`${parts.year}-${parts.month}-${parts.day}`,time:`${parts.hour}:${parts.minute}`};
}

async function eventSchedule(env) {
  const base=publishedEdition;
  try {
    const row=await qoqRpc(env,'qoq_operations',{p_actor:'',p_email:'',p_organizer:false,p_action:'public.event',p_data:{}},AbortSignal.timeout(1800));
    if(row?.id!==base.id||row.timezone!==base.timezone||!eventDateValid(row.coronationDate))return base;
    const start=eventLocal(row.screeningStartsAt,base.timezone),end=eventLocal(row.screeningEndsAt,base.timezone);
    if(!start||!end||start.date!==end.date||start.time>=end.time)return base;
    const coronation=eventLocal(row.coronationStartsAt,base.timezone);
    return {...base,
      screening:{...base.screening,date:start.date,start:start.time,end:end.time,venue:eventPlain(row.screeningVenue)||null,
        programme:base.screening.programme.filter(slot=>slot.start>=start.time&&slot.end<=end.time)},
      coronation:{...base.coronation,date:row.coronationDate,start:coronation?.date===row.coronationDate?coronation.time:null,
        venue:eventPlain(row.coronationVenue)||null}};
  } catch { return base; }
}

function eventDateDisplay(date,format) {
  return new Intl.DateTimeFormat('en-US',{...format,timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));
}
function eventClock(time) {
  const [hour,minute]=time.split(':').map(Number);
  return [(hour%12||12)+':'+String(minute).padStart(2,'0'),hour>=12?'PM':'AM'];
}
function eventTime(time) { return eventClock(time).join(' '); }
function eventRange(start,end) {
  const [a,period]=eventClock(start),[b,endPeriod]=eventClock(end);
  return a+(period===endPeriod?'':' '+period)+'–'+b+' '+endPeriod;
}
function eventArrival(event) {
  if(!event.venue||event.arrival?.venue!==event.venue||!eventPlain(event.arrival.directions))return null;
  try {
    const map=new URL(event.arrival.mapUrl);
    if(map.protocol!=='https:'||map.username||map.password)return null;
    return {map:map.href,directions:event.arrival.directions.trim()};
  } catch { return null; }
}
function eventArrivalHtml(event) {
  const arrival=eventArrival(event);
  if(arrival)return `<p><a href="${eventHtml(arrival.map)}">Open venue map pin</a></p><p>${eventHtml(arrival.directions)}</p>`;
  return event.venue?'<p class="muted">Map pin and arrival directions '+eventPendingBadge+'</p>':'';
}

function renderEventDetails(html,edition) {
  const {screening,coronation}=edition;
  const time=eventRange(screening.start,screening.end);
  const fullDate=date=>eventDateDisplay(date,{dateStyle:'long'});
  const shortDate=date=>date.slice(8)+'<small>'+eventDateDisplay(date,{month:'short',year:'numeric'})+'</small>';
  const cardDate=date=>'<b>'+date.slice(8)+'</b><span>'+eventDateDisplay(date,{month:'long',year:'numeric'})+' · '+eventDateDisplay(date,{weekday:'long'})+'</span>';
  const venue=event=>event.venue?eventHtml(event.venue):eventPendingBadge;
  const coronationTime=coronation.start?eventTime(coronation.start):eventPendingBadge;
  const registration=screening.programme.find(slot=>slot.label==='Registration');
  const replacements={
    'screening-iso-date':screening.date,'screening-short-date':shortDate(screening.date),'screening-date-heading':cardDate(screening.date),
    'screening-long-date':fullDate(screening.date),'screening-window':time,'screening-venue':venue(screening),
    'screening-summary':time+' · '+(screening.venue?venue(screening):'Venue '+eventPendingBadge),
    'screening-arrival':eventArrivalHtml(screening),'screening-video-venue':screening.venue?venue(screening):'Venue '+eventPendingBadge,
    'screening-programme':screening.programme.map(slot=>'<div><dt>'+eventRange(slot.start,slot.end)+'</dt><dd>'+eventHtml(slot.label)+'</dd></div>').join('\n        '),
    'screening-dress':eventHtml(screening.attire.dress),'screening-makeup':eventHtml(screening.attire.makeup),'screening-hair':eventHtml(screening.attire.hair),
    'screening-footwear':screening.attire.footwear?eventHtml(screening.attire.footwear):eventPendingBadge,
    'coronation-iso-date':coronation.date,'coronation-short-date':shortDate(coronation.date),'coronation-date-heading':cardDate(coronation.date),
    'coronation-time':coronationTime,'coronation-venue':venue(coronation),'coronation-arrival':eventArrivalHtml(coronation),
    'coronation-summary':!coronation.start&&!coronation.venue?'Time and venue '+eventPendingBadge:
      (coronation.start?coronationTime:'Time '+eventPendingBadge)+' · '+(coronation.venue?venue(coronation):'Venue '+eventPendingBadge),
    'coronation-calendar-label':coronation.start?'Add Coronation Night to your calendar':'Save the date',
    'registration-window':registration?eventRange(registration.start,registration.end):eventPending,
    'receipt-venue':screening.venue?'Screening venue: '+venue(screening)+'.':'Screening venue: '+eventPending+'.'
  };
  return html.replace(/<!-- event:([a-z-]+) -->/g,(marker,key)=>Object.hasOwn(replacements,key)?replacements[key]:marker);
}

function eventCalendar(edition,kind) {
  const event=edition[kind],zone=edition.timezone,screening=kind==='screening';
  const title=screening?'Queen of Quiapo Screening':'Queen of Quiapo Coronation Night';
  const uid=screening?'d87d0781-b8b2-4c84-8c51-75de50e11613':'57fb0bd8-f96f-43bd-886f-48a5e6663cb8';
  const stamp=new Date().toISOString().replace(/[-:]|\.\d{3}/g,'');
  const date=event.date.replaceAll('-','');
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Queen of Quiapo//Pageant Programme//EN','CALSCALE:GREGORIAN'];
  if(event.start)lines.push('BEGIN:VTIMEZONE','TZID:'+zone,'BEGIN:STANDARD','DTSTART:20000101T000000','TZOFFSETFROM:+0800',
    'TZOFFSETTO:+0800','TZNAME:PHT','END:STANDARD','END:VTIMEZONE'); // Asia/Manila observes Philippine time throughout this edition.
  lines.push('BEGIN:VEVENT','DTSTAMP:'+stamp,'UID:'+uid);
  if(event.start){
    lines.push('DTSTART;TZID='+zone+':'+date+'T'+event.start.replace(':','')+'00');
    if(event.end)lines.push('DTEND;TZID='+zone+':'+date+'T'+event.end.replace(':','')+'00');
  }else{
    const next=new Date(Date.parse(event.date+'T00:00:00Z')+86400000).toISOString().slice(0,10).replaceAll('-','');
    lines.push('DTSTART;VALUE=DATE:'+date,'DTEND;VALUE=DATE:'+next,'TRANSP:TRANSPARENT');
  }
  const details=screening?event.programme.map(slot=>eventRange(slot.start,slot.end)+' '+slot.label):event.start?[]:['Time: '+eventPending+'.'];
  if(!event.venue)details.push('Venue: '+eventPending+'.');
  const arrival=eventArrival(event);
  if(arrival)details.push('Map: '+arrival.map,arrival.directions);
  lines.push('SUMMARY:'+eventIcsText(title));
  if(event.venue)lines.push('LOCATION:'+eventIcsText(event.venue));
  if(details.length)lines.push('DESCRIPTION:'+eventIcsText(details.join('\n')));
  lines.push('END:VEVENT','END:VCALENDAR');
  return lines.map(eventIcsFold).join('\r\n')+'\r\n';
}
const eventIcsText=value=>String(value).replace(/([\\;,])/g,'\\$1').replace(/\r\n|\r|\n/g,'\\n');
function eventIcsFold(line) {
  let output='',bytes=0;
  for(const unit of line){
    const length=encode.encode(unit).length;
    if(bytes+length>75){output+='\r\n ';bytes=1;}
    output+=unit;bytes+=length;
  }
  return output;
}
