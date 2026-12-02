const DIVISIONS={boys1:"Boys Division 1",boys2:"Boys Division 2",girls1:"Girls Division 1",girls2:"Girls Division 2"};
const HEADINGS=["Bib Number","First Name","Last Name","Day/Time CANNOT practice","Attached Player","Pre-draft round ranking","rank","Assessment score out of 100","Speed score out of 100","Age","Height","Number of football season played","Notes"];
const sample=[
{bib:"201",first:"Alex",last:"Sample",cannot:"",sibling:"202",round:1,rank:1,assessment:98,speed:92,age:10,height:"4'6\"",seasons:2,notes:"Fictional sample player"},
{bib:"202",first:"Jamie",last:"Sample",cannot:"Tuesday",sibling:"",round:1,rank:2,assessment:94,speed:88,age:9,height:"4'4\"",seasons:1,notes:""},
{bib:"203",first:"Taylor",last:"Sample",cannot:"",sibling:"204",round:1,rank:3,assessment:91,speed:95,age:11,height:"4'9\"",seasons:3,notes:"Sibling example"},
{bib:"204",first:"Jordan",last:"Sample",cannot:"",sibling:"",round:2,rank:4,assessment:88,speed:90,age:10,height:"4'7\"",seasons:2,notes:""},
{bib:"205",first:"Riley",last:"Sample",cannot:"",sibling:"",round:null,rank:null,assessment:null,speed:84,age:9,height:"4'3\"",seasons:0,notes:"Missed assessment day"},
{bib:"206",first:"Casey",last:"Sample",cannot:"Thursday",sibling:"",round:2,rank:6,assessment:82,speed:79,age:8,height:"4'1\"",seasons:1,notes:""}
];
const $=id=>document.getElementById(id);
const firebaseConfig={apiKey:"AIzaSyB3sQIKMNhSaHX_f-J40hqV8uakg7uzgvo",authDomain:"flag-football-draft-1b0f9.firebaseapp.com",projectId:"flag-football-draft-1b0f9",storageBucket:"flag-football-draft-1b0f9.firebasestorage.app",messagingSenderId:"657715078932",appId:"1:657715078932:web:edc7d415e14dd1dae80401"};
let division=(()=>{try{const saved=localStorage.getItem("ffd-current-division");return Object.prototype.hasOwnProperty.call(DIVISIONS,saved)?saved:"boys1";}catch{return "boys1";}})(),players=[...sample],teams=[],settings={},activeTab="players";
let playerSortKey="assessment",playerSortDirection="desc";
let playerPracticeFilters=new Set(),showIndividualRoundScores=false,selectedResultTeamId="";
let hiddenPlayerColumns=new Set(),columnPrefsDivision="";
function loadPlayerColumnPrefs(){
 if(columnPrefsDivision===division)return;
 columnPrefsDivision=division;hiddenPlayerColumns=new Set();
 try{const saved=JSON.parse(localStorage.getItem("ffd-hidden-player-columns-"+division)||"[]");if(Array.isArray(saved))hiddenPlayerColumns=new Set(saved.filter(k=>PLAYER_COLUMNS.some(c=>c.key===k)&&k!=="status"));}catch{}
}
function getPlayerChosenRound(p){const recorded=(settings.draft?.picks||[]).find(x=>String(x.bib)===String(p.bib)||String(x.attachedBib)===String(p.bib));return p.draftChosenRound??recorded?.round??"";}
const PLAYER_COLUMNS=[{key:"bib",label:"Bib",value:p=>p.bib},{key:"player",label:"Player",value:p=>p.first+" "+p.last},{key:"cannot",label:"Cannot practice",value:p=>p.cannot},{key:"sibling",label:"Attached",value:p=>p.sibling},{key:"rank",label:"Rank",value:p=>p.rank},{key:"round",label:"Original Round",value:p=>p.round},{key:"roundChosen",label:"Round Chosen",value:p=>getPlayerChosenRound(p)},{key:"assessment",label:"Assess.",value:p=>p.assessment},{key:"speed",label:"Speed",value:p=>p.speed},{key:"age",label:"Age",value:p=>p.age},{key:"height",label:"Height",value:p=>heightInches(p.height)},{key:"team",label:"Team",value:p=>teams.find(t=>t.id===p.team)?.name||""},{key:"status",label:"Status",value:p=>p.team?"Assigned":"Draft"}];
let auth=null,db=null,currentUser=null,isAdmin=false,unsubscribeDivision=null,unsubscribeTeams=null,unsubscribePickRequests=null,unsubscribeOwnPickRequest=null,remoteApplying=false,currentPickRequest=null;
const processingPickRequests=new Set();
let divisionStateReady=false,divisionTeamsReady=false,hasReceivedInitialDivisionSnapshot=false,lastSeenPickAnnouncementId=null,pickAnnouncementTimer=null;
function myTeamId(){return currentUser?(teams.find(t=>(t.coaches||[]).includes(currentUser.uid))?.id||null):null;}
function canCurrentUserDraft(d){return isAdmin||!!(currentUser&&myTeamId()&&d?.currentOrder?.[d.pickIndex]===myTeamId());}
const escapeHtml=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function load(){try{const x=JSON.parse(localStorage.getItem("ffd-preview-"+division)||"null");if(x){players=x.players||[];teams=x.teams||[];settings=x.settings||{};}else{players=[...sample];teams=[];settings={};}}catch{players=[...sample];teams=[];settings={};}}
function save(){
 if(!currentUser)localStorage.setItem("ffd-preview-"+division,JSON.stringify({players,teams,settings}));
 if(isAdmin&&db&&currentUser&&!remoteApplying){
  return db.collection("divisions").doc(division).collection("state").doc("current").set({
   players,settings,updatedAt:firebase.firestore.FieldValue.serverTimestamp(),updatedBy:currentUser.uid
  }).then(()=>{$("connectionStatus").textContent="Connected · changes synced";}).catch(err=>{console.error(err);toast("Could not sync changes: "+err.message);return false;});
 }
 return Promise.resolve();
}
function toast(msg){const el=$("toast");el.textContent=msg;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2600);}
function showPickAnnouncement(announcement){
 const el=$("pickAnnouncement");if(!el||!announcement)return;
 el.innerHTML='<span>'+escapeHtml(announcement.playerName||"A player")+' drafted.</span><small>Next Pick: '+escapeHtml(announcement.nextTeamName||"Draft complete")+'</small>';
 el.hidden=false;el.classList.remove("show");void el.offsetWidth;el.classList.add("show");
 if(pickAnnouncementTimer)clearTimeout(pickAnnouncementTimer);
 pickAnnouncementTimer=setTimeout(()=>{el.classList.remove("show");setTimeout(()=>{el.hidden=true;},180);},3000);
}
function val(v){return v===null||v===undefined||v===""?"—":v;}
function heightInches(value){
 if(value===null||value===undefined||String(value).trim()==="")return null;
 if(typeof value==="number")return Number.isFinite(value)?value:null;
 const raw=String(value).trim(),m=raw.match(/^(\d+)\s*['′]\s*(\d+(?:\.\d+)?)?\s*(?:["″])?$/);
 if(m)return Number(m[1])*12+Number(m[2]||0);
 const n=Number(raw);return Number.isFinite(n)?n:null;
}
function formatHeight(value){
 const inches=heightInches(value);if(inches===null)return "—";
 const rounded=Math.round(inches),feet=Math.floor(rounded/12),remaining=rounded-feet*12;
 return feet+"'"+(Number.isInteger(remaining)?remaining:remaining.toFixed(1))+'"';
}
function average(values){const nums=values.filter(v=>v!==null&&v!==undefined&&String(v).trim()!=="").map(Number).filter(Number.isFinite);return nums.length?nums.reduce((a,b)=>a+b,0)/nums.length:null;}
function getExtraPickExcludedBibs(picks){
 const excluded=new Set();
 (picks||[]).filter(p=>p.excludeFromTeamScores).forEach(p=>{excluded.add(String(p.bib));if(p.attachedBib!==null&&p.attachedBib!==undefined)excluded.add(String(p.attachedBib));});
 return excluded;
}
function formatAverage(value,digits=1){return value===null||value===undefined||!Number.isFinite(value)?"—":Number(value).toFixed(digits);}
function scoreSort(a,b){return (b.assessment??-Infinity)-(a.assessment??-Infinity);}
function render(){ $("photoMatchAdmin").hidden=!isAdmin; $("divisionTitle").textContent=DIVISIONS[division];$("playerCount").textContent=players.length+" players";$("teamCount").textContent=teams.length+" teams";const draft=settings.draft||{};const teamCreationClosed=["active","readyToConclude","complete"].includes(draft.status);$("teamRegistrationMode").hidden=!isAdmin||teamCreationClosed;$("teamRegistrationTitle").textContent=teamCreationClosed?"Join an existing team":isAdmin?"Manage team membership":"Register or join a team";$("teamRegistrationDescription").textContent=teamCreationClosed?"Enter the exact team name and its 4-digit PIN to join an existing team. New teams cannot be registered after the draft has started.":isAdmin?"Choose whether to register a new team or join an existing one. Joining requires the team name and its 4-digit PIN.":"Enter a team name and a 4-digit PIN. An assistant coach can join an existing team using the same team name and PIN. A coach may join a team separately in each division using the same account.";$("teamRegistrationSubmit").textContent=teamCreationClosed?"Join Team":isAdmin?"Continue":"Register / Join Team";$("teamRegistrationNote").textContent=teamCreationClosed?"Draft has started. You can only join an existing team.":"Sign in with your league account to register or join a team. The PIN is a basic team check, not a substitute for account security.";$("draftStatus").textContent=draft.status==="active"?"Draft in progress":draft.status==="readyToConclude"?"Ready to conclude":draft.status==="complete"?"Draft concluded":"Preparation";$("draftSubstatus").textContent=draft.status==="active"?"Round "+draft.currentRound+" · "+(draft.currentOrder?.length||0)+" teams in this round":draft.status==="readyToConclude"?"All players are assigned. Review everything before officially concluding.":draft.status==="complete"?"Draft officially concluded. Draft Results are available.":players.length?players.length+" players loaded · ready to configure":"Import the player list to configure this division";const startReason=getDraftStartBlockReason();$("startDraft").disabled=!!startReason;$("startDraftHelp").title=startReason||"The draft is ready to start.";$("concludeDraft").hidden=false;$("concludeDraft").textContent=draft.status==="complete"?"Resume Draft":"Conclude Draft";$("concludeDraft").disabled=!isAdmin||!["active","readyToConclude","complete"].includes(draft.status);$("resetDemo").disabled=!isAdmin;
 loadPlayerColumnPrefs();
 const visibleColumns=PLAYER_COLUMNS.filter(c=>c.key==="status"||!hiddenPlayerColumns.has(c.key));
 $("playerColumnOptions").innerHTML=PLAYER_COLUMNS.map(c=>'<label class="column-option"><input type="checkbox" data-column-key="'+c.key+'" '+(c.key==="status"?'checked disabled':(hiddenPlayerColumns.has(c.key)?"":"checked"))+'> '+escapeHtml(c.label)+(c.key==="status"?' <span>(always shown)</span>':"")+'</label>').join("");
 const q=($("playerSearch")?.value||"").toLowerCase();
 const teamFilter=$("playerTeamFilter")?.value||"";
 const statusFilter=$("playerStatusFilter")?.value||"all";
 const roundFilter=$("playerRoundFilter")?.value||"";
 const teamOptions=[...teams].sort((a,b)=>a.name.localeCompare(b.name)).map(t=>'<option value="'+escapeHtml(t.id)+'">'+escapeHtml(t.name)+'</option>').join("");
 $("playerTeamFilter").innerHTML='<option value="">All teams</option><option value="__unassigned__">Unassigned</option>'+teamOptions;
 $("playerTeamFilter").value=teamFilter;
 const practiceValues=[...new Set(players.map(p=>String(p.cannot??"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true,sensitivity:"base"}));
 playerPracticeFilters=new Set([...playerPracticeFilters].filter(v=>practiceValues.includes(v)));
 $("playerPracticeOptions").innerHTML=practiceValues.map(v=>'<label class="practice-filter-option"><input type="checkbox" data-practice-value="'+escapeHtml(v)+'" '+(playerPracticeFilters.has(v)?"checked":"")+'> '+escapeHtml(v)+'</label>').join("")||'<span class="small-note">No practice restrictions listed.</span>';
 const roundValues=[...new Set(players.map(p=>p.round).filter(v=>v!==null&&v!==undefined&&String(v).trim()!=="").map(Number).filter(v=>Number.isFinite(v)&&v>0))].sort((a,b)=>a-b);
 $("playerRoundFilter").innerHTML='<option value="">All pre-draft rounds</option>'+roundValues.map(v=>'<option value="'+v+'">Round '+v+'</option>').join("");
 $("playerRoundFilter").value=roundValues.includes(Number(roundFilter))?roundFilter:"";
 let list=players.filter(p=>{
  const hay=(p.bib+" "+p.first+" "+p.last).toLowerCase();
  if(q&&!hay.includes(q))return false;
  if(teamFilter==="__unassigned__"&&p.team)return false;
  if(teamFilter&&teamFilter!=="__unassigned__"&&p.team!==teamFilter)return false;
  if(statusFilter==="assigned"&&!p.team)return false;
  if(statusFilter==="available"&&p.team)return false;
  if(playerPracticeFilters.has(String(p.cannot??"").trim()))return false;
  if(roundFilter&&Number(p.round)!==Number(roundFilter))return false;
  return true;
 });
 $("playerCount").textContent=list.length+" shown · "+players.length+" total";
 const sc=PLAYER_COLUMNS.find(c=>c.key===playerSortKey)||PLAYER_COLUMNS[5];
 list.sort((a,b)=>{const av=sc.value(a),bv=sc.value(b);const aBlank=av===null||av===undefined||String(av).trim()==="",bBlank=bv===null||bv===undefined||String(bv).trim()==="";if(aBlank||bBlank)return aBlank?(bBlank?0:1):-1;const an=typeof av==="number"?av:Number(String(av).replace(/,/g,"")),bn=typeof bv==="number"?bv:Number(String(bv).replace(/,/g,""));let d=Number.isFinite(an)&&Number.isFinite(bn)?an-bn:String(av).localeCompare(String(bv),undefined,{numeric:true,sensitivity:"base"});return playerSortDirection==="asc"?d:-d;});
 $("playerHead").innerHTML="<tr>"+visibleColumns.map(c=>'<th><button class="sort-header" type="button" data-sort="'+c.key+'">'+c.label+(playerSortKey===c.key?(playerSortDirection==="asc"?" ▲":" ▼"):" ↕")+'</button></th>').join("")+"</tr>";
 $("playerRows").innerHTML=list.map(p=>{const t=teams.find(t=>t.id===p.team),assigned=!!p.team,draft=settings.draft||{},canDraft=draft.status==="active"&&!assigned&&canCurrentUserDraft(draft)&&!["pending","processing"].includes(currentPickRequest?.status);const cells={bib:'<td class="bib">'+escapeHtml(p.bib)+'</td>',player:'<td><strong>'+escapeHtml(p.first)+" "+escapeHtml(p.last)+'</strong></td>',cannot:'<td>'+escapeHtml(val(p.cannot))+'</td>',rank:'<td>'+val(p.rank)+'</td>',sibling:'<td>'+val(p.sibling)+'</td>',round:'<td>'+val(p.round)+'</td>',roundChosen:'<td>'+val(getPlayerChosenRound(p))+'</td>',assessment:'<td>'+val(p.assessment)+'</td>',speed:'<td>'+val(p.speed)+'</td>',age:'<td>'+val(p.age)+'</td>',height:'<td>'+escapeHtml(formatHeight(p.height))+'</td>',team:'<td>'+(t?escapeHtml(t.name):"—")+'</td>',status:'<td>'+(assigned?'<span class="status-pill">Assigned</span>':'<button class="button draft-player-button" type="button" data-draft-bib="'+escapeHtml(p.bib)+'" '+(canDraft?"":"disabled")+' >Draft</button>')+'</td>'};return '<tr data-bib="'+escapeHtml(p.bib)+'" '+(t?'style="background:'+t.color+'22;border-left:4px solid '+t.color+'"':"")+'>'+visibleColumns.map(c=>cells[c.key]).join("")+'</tr>';}).join("")||'<tr><td colspan="'+visibleColumns.length+'">No matching players.</td></tr>';
 if(activeTab==="photos"){const ordered=[...players].sort(scoreSort);$("photoGrid").innerHTML=ordered.map(p=>{const t=teams.find(t=>t.id===p.team),initials=escapeHtml((p.first?.[0]||"")+(p.last?.[0]||""));return "<article class=\"photo-card\" data-bib=\""+escapeHtml(p.bib)+"\"><div class=\"photo-image-wrap\"><div class=\"photo-placeholder\">"+(t?escapeHtml(t.name):initials)+"</div>"+(p.photoUrl?'<img class="photo-card-image" src="'+escapeHtml(p.photoUrl)+'" alt="Photo of '+escapeHtml(p.first+" "+p.last)+'" loading="lazy" onerror="this.style.display=\'none\'">':"")+"</div><div class=\"photo-meta\"><strong>"+escapeHtml(p.first)+" "+escapeHtml(p.last)+"</strong><span>Bib "+escapeHtml(p.bib)+" · "+(t?"PICKED · "+escapeHtml(t.name):"Available")+"</span><span>Cannot practice: "+escapeHtml(val(p.cannot))+"</span></div></article>";}).join("");}
 $("teamGrid").innerHTML=teams.map(t=>{const roster=players.filter(p=>p.team===t.id),coachList=(t.coaches||[]).map((uid,i)=>{const email=(t.coachEmails||[])[i]||"Email unavailable";const isSelf=currentUser&&uid===currentUser.uid;return "<div class=\"coach-row\"><span>"+escapeHtml(email)+"</span>"+(isAdmin?" <button class=\"button secondary remove-coach\" type=\"button\" data-team-id=\""+escapeHtml(t.id)+"\" data-coach-uid=\""+escapeHtml(uid)+"\">Remove Coach</button>":(isSelf?" <button class=\"button secondary remove-self\" type=\"button\" data-team-id=\""+escapeHtml(t.id)+"\">Remove</button>":""))+"</div>";}).join("");return "<article class=\"team-card\"><div class=\"team-head\" style=\"background:"+escapeHtml(t.color)+"\"><strong>"+escapeHtml(t.name)+"</strong><span>"+roster.length+"/8 players</span></div><div class=\"team-body\"><strong>Coaches ("+(t.coaches||[]).length+")</strong>"+(coachList||"<p>No coaches registered.</p>")+"<hr>"+(roster.length?roster.map(p=>escapeHtml(p.first+" "+p.last+" (#"+p.bib+")")).join("<br>"):"No players assigned yet.")+"</div>"+(isAdmin?"<div class=\"team-admin-actions\"><button class=\"button secondary delete-team\" type=\"button\" data-team-id=\""+escapeHtml(t.id)+"\">Remove Team</button></div>":"")+"</article>";}).join("")||"<p class=\"muted\">No teams registered yet. Use the form above to create the first team.</p>";
 const savedOrder=Array.isArray(settings.round1Order)?settings.round1Order:[];const orderedTeams=[...savedOrder.filter(id=>teams.some(t=>t.id===id)),...teams.map(t=>t.id).filter(id=>!savedOrder.includes(id))];const orderNumbers=Object.fromEntries(orderedTeams.map((id,i)=>[id,i+1]));$("draftOrderRows").innerHTML=teams.length?orderedTeams.map(id=>{const t=teams.find(x=>x.id===id);return "<tr><td>"+escapeHtml(t.name)+"</td><td><input class=\"order-input\" type=\"number\" min=\"1\" max=\""+teams.length+"\" step=\"1\" value=\""+orderNumbers[id]+"\" data-team-order=\""+escapeHtml(id)+"\" "+(!isAdmin?"disabled":"")+"></td></tr>";}).join(""):"<tr><td colspan=\"2\">Register teams before setting the draft order.</td></tr>";$("draftOrderNote").textContent=isAdmin?"Enter a unique number from 1 to "+teams.length+" for every team, then save.":"Only the league administrator can change the first-round order.";
 renderPreDraft();
 renderTeamScores();
 renderDraftResults();
 renderReadiness();
 renderDraftEngine();
 if($("sheetUrl"))$("sheetUrl").value=settings.sheetUrl||"";if($("photoFolderUrl"))$("photoFolderUrl").value=settings.photoFolderUrl||"";
 if($("unassessedVideosUrl"))$("unassessedVideosUrl").value=settings.unassessedVideosUrl||"";
 if($("unassessedVideosUrl"))$("unassessedVideosUrl").disabled=!isAdmin;
 if($("saveUnassessedVideosUrl"))$("saveUnassessedVideosUrl").hidden=!isAdmin;
 if($("unassessedVideosLink"))$("unassessedVideosLink").disabled=!/^https?:\/\//i.test(String(settings.unassessedVideosUrl||""));
}
function renderDraftResults(){
 const complete=(settings.draft||{}).status==="complete",tabButton=document.querySelector('.tab[data-tab="results"]');
 if(tabButton)tabButton.hidden=!complete;
 if($("tab-results"))$("tab-results").hidden=!complete;
 if(!complete){if(activeTab==="results")switchTab("players");return;}
 if(!teams.some(t=>t.id===selectedResultTeamId))selectedResultTeamId="";
 const d=settings.draft||{},picks=Array.isArray(d.picks)?d.picks:[],roundByBib=new Map();
 picks.forEach(p=>{roundByBib.set(String(p.bib),Number(p.round)||null);if(p.attachedBib!==undefined&&p.attachedBib!==null)roundByBib.set(String(p.attachedBib),Number(p.round)||null);});
 const rounds=Array.from({length:Math.max(1,Number(d.currentRound)||0,...picks.map(p=>Number(p.round)||0))},(_,i)=>i+1);
 const roundScoresFor=team=>{
  const scores=new Map(rounds.map(r=>[r,0])),counts=new Map(rounds.map(r=>[r,0])),excluded=getExtraPickExcludedBibs(picks);
  players.filter(p=>p.team===team.id).forEach(p=>{const r=draftAssignmentRound(p)||roundByBib.get(String(p.bib)),score=Number(p.assessment);if(r&&scores.has(r)&&!excluded.has(String(p.bib))&&p.assessment!==null&&p.assessment!==undefined&&String(p.assessment).trim()!==""&&Number.isFinite(score)){scores.set(r,scores.get(r)+score);counts.set(r,counts.get(r)+1);}});
  let running=0,count=0;return rounds.map(r=>{running+=scores.get(r);count+=counts.get(r);return count?running/count:null;});
 };
 const metrics=team=>{
  const top=players.filter(p=>p.team===team.id).sort((a,b)=>{const av=Number(a.assessment),bv=Number(b.assessment);if(!Number.isFinite(av))return Number.isFinite(bv)?1:0;if(!Number.isFinite(bv))return -1;return bv-av;}).slice(0,8);
  return {assessment:average(top.map(p=>p.assessment)),speed:average(top.map(p=>p.speed)),age:average(top.map(p=>p.age)),height:average(top.map(p=>heightInches(p.height))),seasons:top.reduce((sum,p)=>{const n=Number(p.seasons);return sum+(p.seasons!==null&&p.seasons!==undefined&&String(p.seasons).trim()!==""&&Number.isFinite(n)?n:0);},0)};
 };
 $("draftResultsHead").innerHTML="<tr><th>Team</th><th>Roster</th><th>Avg assessment (top 8)</th><th>Avg speed (top 8)</th><th>Avg height (top 8)</th><th>Avg age (top 8)</th><th>Total seasons played (top 8)</th>"+rounds.map(r=>"<th>Round "+r+" cumulative avg</th>").join("")+"</tr>";
 $("draftResultsRows").innerHTML=teams.map(team=>{const m=metrics(team),rs=roundScoresFor(team);return '<tr data-result-team="'+escapeHtml(team.id)+'"><td><button class="text-link-button" type="button" data-result-team="'+escapeHtml(team.id)+'">'+escapeHtml(team.name)+'</button></td><td>'+players.filter(p=>p.team===team.id).length+'</td><td>'+formatAverage(m.assessment)+'</td><td>'+formatAverage(m.speed)+'</td><td>'+escapeHtml(formatHeight(m.height))+'</td><td>'+formatAverage(m.age)+'</td><td>'+formatAverage(m.seasons,0)+'</td>'+rs.map(x=>'<td>'+(x===null?"—":formatAverage(x))+'</td>').join("")+'</tr>';}).join("")||'<tr><td colspan="'+(7+rounds.length)+'">No teams registered.</td></tr>';
 const chosen=teams.find(t=>t.id===selectedResultTeamId),detail=$("draftResultsDetail");
 if(!chosen){detail.innerHTML='<p class="muted">Select a team to see its roster and player photos.</p>';return;}
 const m=metrics(chosen),roster=players.filter(p=>p.team===chosen.id).sort((a,b)=>Number(b.assessment??-Infinity)-Number(a.assessment??-Infinity));
 const cards=roster.map(p=>'<article class="result-player-card">'+(p.photoUrl?'<img src="'+escapeHtml(p.photoUrl)+'" alt="Photo of '+escapeHtml(p.first+" "+p.last)+'" loading="lazy">':'<div class="result-player-no-photo">No photo</div>')+'<strong>'+escapeHtml(p.first+" "+p.last)+'</strong><span>Bib '+escapeHtml(p.bib)+'</span></article>').join("");
 detail.innerHTML='<div class="draft-results-detail-heading"><div><div class="eyebrow">TEAM DETAILS</div><h3>'+escapeHtml(chosen.name)+'</h3><p class="small-note">Player averages use the top eight by assessment score. Photos include the entire roster.</p></div></div><div class="result-metrics"><div><small>Average assessment · top 8</small><strong>'+formatAverage(m.assessment)+'</strong></div><div><small>Average speed · top 8</small><strong>'+formatAverage(m.speed)+'</strong></div><div><small>Average height · top 8</small><strong>'+escapeHtml(formatHeight(m.height))+'</strong></div><div><small>Average age · top 8</small><strong>'+formatAverage(m.age)+'</strong></div><div><small>Total seasons played · top 8</small><strong>'+formatAverage(m.seasons,0)+'</strong></div></div><h4>Team roster · '+roster.length+' players</h4><div class="result-player-grid">'+(cards||'<p class="muted">No players assigned to this team.</p>')+'</div>';
}
function downloadDraftResultsCSV(){
 const d=settings.draft||{},picks=Array.isArray(d.picks)?d.picks:[],rounds=Array.from({length:Math.max(1,Number(d.currentRound)||0,...picks.map(p=>Number(p.round)||0))},(_,i)=>i+1);
 const roundByBib=new Map(),pickByBib=new Map();
 picks.forEach(p=>{const record={...p};pickByBib.set(String(p.bib),record);roundByBib.set(String(p.bib),Number(p.round)||null);if(p.attachedBib!==undefined&&p.attachedBib!==null){pickByBib.set(String(p.attachedBib),{...record,isAttachedPlayer:true,primaryBib:p.bib});roundByBib.set(String(p.attachedBib),Number(p.round)||null);}});
 const topPlayers=team=>players.filter(p=>p.team===team.id).sort((a,b)=>{const av=Number(a.assessment),bv=Number(b.assessment);if(!Number.isFinite(av))return Number.isFinite(bv)?1:0;if(!Number.isFinite(bv))return -1;return bv-av;}).slice(0,8);
 const avg=values=>{const nums=values.filter(v=>v!==null&&v!==undefined&&String(v).trim()!=="").map(Number).filter(Number.isFinite);return nums.length?nums.reduce((a,b)=>a+b,0)/nums.length:"";};
 const csvValue=v=>{if(v===null||v===undefined)return "";if(typeof v==="object"){if(typeof v.toDate==="function")v=v.toDate().toISOString();else v=JSON.stringify(v);}const value=String(v);return /[",\r\n]/.test(value)?'"'+value.replace(/"/g,'""')+'"':value;};
 const headers=["Division","Team ID","Team Name","Team Color","Coach Emails","Round 1 Draft Position","Roster Count","Top 8 Average Assessment","Top 8 Average Speed","Top 8 Average Age","Top 8 Average Height (inches)","Top 8 Total Seasons Played",...rounds.map(r=>"Round "+r+" Cumulative Average Assessment"),"Player Bib Number","Player First Name","Player Last Name","Cannot Practice","Attached Player Bib","Pre-draft Round Ranking","Rank","Assessment Score","Speed Score","Age","Height (original)","Height (inches)","Number of Football Seasons Played","Notes","Assigned Before Draft","Pre-draft Assignment Type","Pre-draft Assigned By","Actual Draft Assignment Round","Draft Pick Round","Overall Pick Number","Pick Within Round","Picked By","Pick Timestamp","Attached To Primary Pick","Extra-Pick Score Excluded"];
 const order=Array.isArray(settings.round1Order)?settings.round1Order:[],rows=[];
 teams.forEach(team=>{
  const roster=players.filter(p=>p.team===team.id),top=topPlayers(team),excluded=getExtraPickExcludedBibs(picks),roundScores=new Map(rounds.map(r=>[r,0]));
  roster.forEach(p=>{const r=draftAssignmentRound(p)||roundByBib.get(String(p.bib)),n=Number(p.assessment);if(r&&roundScores.has(r)&&!excluded.has(String(p.bib))&&p.assessment!==null&&p.assessment!==undefined&&String(p.assessment).trim()!==""&&Number.isFinite(n))roundScores.set(r,roundScores.get(r)+n);});
  let running=0,count=0;const cumulative=rounds.map(r=>{running+=roundScores.get(r);count+=roster.filter(p=>(draftAssignmentRound(p)||roundByBib.get(String(p.bib)))===r&&!excluded.has(String(p.bib))&&p.assessment!==null&&p.assessment!==undefined&&String(p.assessment).trim()!=="").length;return count?running/count:"";});
  const teamFields=[DIVISIONS[division],team.id,team.name,team.color,(team.coachEmails||[]).join("; "),order.indexOf(team.id)>=0?order.indexOf(team.id)+1:"",roster.length,avg(top.map(p=>p.assessment)),avg(top.map(p=>p.speed)),avg(top.map(p=>p.age)),avg(top.map(p=>heightInches(p.height))),top.reduce((sum,p)=>{const n=Number(p.seasons);return sum+(p.seasons!==null&&p.seasons!==undefined&&String(p.seasons).trim()!==""&&Number.isFinite(n)?n:0);},0),...cumulative];
  const addPlayer=p=>{const pick=pickByBib.get(String(p.bib))||{},actualRound=draftAssignmentRound(p)||roundByBib.get(String(p.bib))||"";rows.push([...teamFields,p.bib,p.first,p.last,p.cannot,p.sibling,p.round,p.rank,p.assessment,p.speed,p.age,p.height,heightInches(p.height),p.seasons,p.notes,!!p.preDraftAssignment,p.preDraftType,p.preDraftAssignedBy,actualRound,pick.round??p.draftPickRound??"",pick.pickNumber??pick.overallPick??"",pick.roundPick??"",pick.recordedBy??"",pick.timestamp??pick.createdAt??"",!!pick.isAttachedPlayer,!!pick.excludeFromTeamScores]);};
  if(roster.length)roster.forEach(addPlayer);else rows.push([...teamFields,...Array(headers.length-teamFields.length).fill("")]);
 });
 const content=[headers,...rows].map(row=>row.map(csvValue).join(",")).join("\r\n"),blob=new Blob(["\uFEFF",content],{type:"text/csv;charset=utf-8;"}),url=URL.createObjectURL(blob),link=document.createElement("a");
 link.href=url;link.download="flag-football-draft-results-"+division+"-"+new Date().toISOString().slice(0,10)+".csv";document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url);
}
function renderTeamScores(){
 const d=settings.draft||{},picks=Array.isArray(d.picks)?d.picks:[];
 const pickRoundByBib=new Map();
 picks.forEach(p=>{pickRoundByBib.set(String(p.bib),Number(p.round)||null);if(p.attachedBib!==null&&p.attachedBib!==undefined)pickRoundByBib.set(String(p.attachedBib),Number(p.round)||null);});
 const roundForPlayer=p=>draftAssignmentRound(p)||pickRoundByBib.get(String(p.bib))||null;
 const assignedRounds=players.filter(p=>p.team).map(roundForPlayer).filter(n=>Number.isFinite(n)&&n>0);
 const maxRound=Math.max(1,Number(d.currentRound)||0,...assignedRounds,...picks.map(p=>Number(p.round)||0));
 const rounds=Array.from({length:maxRound},(_,i)=>i+1);
 $("scoreHead").innerHTML="<tr><th>Team</th><th>Roster</th><th>Average Age</th><th>Average Height</th>"+rounds.map(r=>"<th>Round "+r+" average</th>").join("")+(showIndividualRoundScores?rounds.map(r=>"<th>Round "+r+" total</th>").join(""):"")+"<th>Final Average</th></tr>";
 $("scoreRows").innerHTML=teams.map(t=>{
  const roster=players.filter(p=>p.team===t.id),excluded=getExtraPickExcludedBibs(picks);
  const totals=new Map(rounds.map(r=>[r,0])),counts=new Map(rounds.map(r=>[r,0]));
  roster.forEach(p=>{const r=roundForPlayer(p),v=p.assessment;if(!r||!totals.has(r)||excluded.has(String(p.bib))||v===null||v===undefined||String(v).trim()===""||!Number.isFinite(Number(v)))return;totals.set(r,totals.get(r)+Number(v));counts.set(r,counts.get(r)+1);});
  let runningTotal=0,runningCount=0;
  const averages=rounds.map(r=>{runningTotal+=totals.get(r);runningCount+=counts.get(r);const hideFuture=r>Number(d.currentRound||0)&&counts.get(r)===0;return "<td>"+(hideFuture?"—":"<strong>"+(runningCount?formatAverage(runningTotal/runningCount,1):"—")+"</strong>")+"</td>";}).join("");
  const individual=showIndividualRoundScores?rounds.map(r=>"<td>"+(counts.get(r)?formatAverage(totals.get(r),1):"—")+"</td>").join(""):"";
  const avgAge=average(roster.map(p=>p.age)),avgHeight=average(roster.map(p=>heightInches(p.height))),finalAverage=runningCount?formatAverage(runningTotal/runningCount,1):"—";
  return "<tr><td class=\"sticky-team-cell\"><strong>"+escapeHtml(t.name)+"</strong></td><td>"+roster.length+"</td><td>"+formatAverage(avgAge)+"</td><td>"+escapeHtml(formatHeight(avgHeight))+"</td>"+averages+individual+"<td><strong>"+finalAverage+"</strong></td></tr>";
 }).join("")||'<tr><td colspan="'+(rounds.length*(showIndividualRoundScores?2:1)+5)+'">No teams registered yet.</td></tr>';
 const toggle=$("toggleIndividualRoundScores");if(toggle)toggle.textContent=showIndividualRoundScores?"Hide Round Totals":"Show Round Totals";
 const note=$("teamScoreNote");if(note)note.textContent="Round columns show each team’s running average assessment through that round. Future rounds stay blank until that team has a player assigned in the round. Optional round totals and extra-pick score exclusions are preserved.";
}
function getDraftStartBlockReason(){
 if(!isAdmin)return "Only the league administrator can start the draft.";
 if(!players.length)return "Import the player list before starting the draft.";
 if(!teams.length)return "Register at least one team before starting the draft.";
 const bibs=players.map(p=>String(p.bib??"").trim()).filter(Boolean);
 if(bibs.length!==players.length)return "Every player must have a bib number before the draft can start.";
 if(new Set(bibs).size!==bibs.length)return "There are duplicate bib numbers. Correct them before starting the draft.";
 const byBib=new Map(players.map(p=>[String(p.bib??"").trim(),p]));
 const missingLink=players.find(p=>String(p.sibling??"").trim()&&!byBib.has(String(p.sibling).trim()));
 if(missingLink)return "Player "+missingLink.bib+" references attached player "+missingLink.sibling+", which is not in the player list.";
 const invalidAssignment=players.find(p=>p.preDraftAssignment&&(!p.team||!teams.some(t=>t.id===p.team)));
 if(invalidAssignment)return "Player "+invalidAssignment.bib+" has a pre-draft assignment to a missing or invalid team.";
 const saved=Array.isArray(settings.round1Order)?settings.round1Order:[];
 if(saved.length!==teams.length||new Set(saved).size!==teams.length||!teams.every(t=>saved.includes(t.id)))return "Complete and save the first-round draft order for every team.";
 if(settings.draft&&["active","readyToConclude","complete"].includes(settings.draft.status))return settings.draft.status==="active"?"The draft is already in progress.":"This draft has already been started; reset it before starting a new draft.";
 return "";
}
function draftCanStart(){return !getDraftStartBlockReason();}
function getExtraPickRound(){if(!teams.length)return 1;return Math.max(1,Math.floor((players.length/teams.length)/2+1));}
function getFirstRoundMultipleSelectionTeams(){const counts=new Map(),special=new Set();players.forEach(p=>{if(!p.team||draftAssignmentRound(p)!==1)return;counts.set(p.team,(counts.get(p.team)||0)+1);if(p.preDraftAssignment||p.draftAttachedAssignment||p.draftAttachedPrimary)special.add(p.team);});return new Set([...counts].filter(([id,count])=>count>=2&&special.has(id)).map(([id])=>id));}
function getDraftStartWarnings(){const warnings=[],seen=new Set();players.forEach(p=>{const linked=String(p.sibling??"").trim();if(!linked)return;const other=players.find(x=>String(x.bib).trim()===linked);if(!other||Number(p.round)!==Number(other.round)||!Number.isInteger(Number(p.round))||Number(p.round)<1)return;const key=[String(p.bib),String(other.bib)].sort().join("|");if(seen.has(key))return;seen.add(key);warnings.push("Attached players #"+p.bib+" and #"+other.bib+" are both predetermined for Round "+p.round+".");});const groups=new Map();players.filter(p=>p.preDraftAssignment&&p.team&&Number.isInteger(Number(p.round))&&Number(p.round)>0).forEach(p=>{const key=p.team+"|"+Number(p.round);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(p);});groups.forEach((group,key)=>{if(group.length<2)return;const [teamId,round]=key.split("|");warnings.push((teams.find(t=>t.id===teamId)?.name||"A team")+" has "+group.length+" pre-draft selections predetermined for Round "+round+".");});return warnings;}
function draftAssignmentRound(p){
 if(!p.preDraftAssignment&&!p.draftAttachedAssignment)return Number.isFinite(Number(p.draftPickRound))&&p.draftPickRound!==null&&p.draftPickRound!==""&&Number(p.draftPickRound)>0?Number(p.draftPickRound):null;
 const raw=p.round;
 if(raw===null||raw===undefined||String(raw).trim()==="")return null;
 const n=Number(raw);
 return Number.isFinite(n)&&n>0?n:null;
}
function getDraftFinalRound(){
 const originalRounds=players.map(p=>Number(p.round)).filter(n=>Number.isInteger(n)&&n>0);
 const pickedRounds=(settings.draft?.picks||[]).map(p=>Number(p.round)).filter(n=>Number.isInteger(n)&&n>0);
 // The final round is the highest original round in the player import.
 // Do not let the live currentRound or a later manual pick move the goalpost.
 return Math.max(1,...(originalRounds.length?originalRounds:pickedRounds));
}
function getBottomAssessmentPlayerBibs(){
 const assessed=players.filter(p=>p.assessment!==null&&p.assessment!==undefined&&String(p.assessment).trim()!==""&&Number.isFinite(Number(p.assessment)));
 assessed.sort((a,b)=>Number(a.assessment)-Number(b.assessment)||String(a.bib).localeCompare(String(b.bib),undefined,{numeric:true}));
 return new Set(assessed.slice(0,Math.min(teams.length,assessed.length)).map(p=>String(p.bib)));
}
function getTeamBottomPlayerCount(teamId,bottomBibs=getBottomAssessmentPlayerBibs()){
 return players.filter(p=>p.team===teamId&&bottomBibs.has(String(p.bib))).length;
}
function addAttachedPairSkipChain(skipMap,teamId,originalRound,excludedBibs=new Set()){
 let skipRound=originalRound+1;
 while(skipRound<=getDraftFinalRound()){
  const key=String(skipRound);
  skipMap[key]=Array.from(new Set([...(skipMap[key]||[]),teamId]));
  const alreadyHasPlayerInThisRound=players.some(p=>p.team===teamId&&!excludedBibs.has(String(p.bib))&&draftAssignmentRound(p)===skipRound);
  if(!alreadyHasPlayerInThisRound)break;
  skipRound++;
 }
}
function buildAttachedPairSkipRounds(){
 const skipMap={};
 players.filter(p=>p.team&&p.draftAttachedPrimary).forEach(primary=>{
  const sibling=players.find(x=>String(x.draftAttachedByPickBib)===String(primary.bib)&&x.team===primary.team);
  const r=Number(primary.round),siblingRound=Number(sibling?.round);
  if(sibling&&Number.isInteger(r)&&r>0&&r===siblingRound)addAttachedPairSkipChain(skipMap,primary.team,r,new Set([String(primary.bib),String(sibling.bib)]));
 });
 return skipMap;
}
function getDraftRoundOrderInfo(round){
 const saved=Array.isArray(settings.round1Order)?settings.round1Order:[],base=saved.filter(id=>teams.some(t=>t.id===id)),totals=new Map(teams.map(t=>[t.id,0])),roundAverages=new Map(teams.map(t=>[t.id,null]));
 if(round>1){const roundScores=new Map(teams.map(t=>[t.id,[]]));players.forEach(p=>{const ar=draftAssignmentRound(p);if(!p.team||ar===null)return;if(ar<round)totals.set(p.team,(totals.get(p.team)||0)+(Number(p.assessment)||0));if(ar===round-1&&p.assessment!==null&&p.assessment!==undefined&&String(p.assessment).trim()!==""&&Number.isFinite(Number(p.assessment)))roundScores.get(p.team)?.push(Number(p.assessment));});roundScores.forEach((scores,id)=>{if(scores.length)roundAverages.set(id,scores.reduce((a,b)=>a+b,0)/scores.length);});}
 const orderIndex=new Map(base.map((id,i)=>[id,i])),finalRound=getDraftFinalRound(),finalRoundMode=round===finalRound;
 const ordered=round===1?base:[...base].sort((a,b)=>{if(finalRoundMode){const aa=roundAverages.get(a),bb=roundAverages.get(b);if(aa!==null&&bb!==null&&aa!==bb)return aa-bb;if(aa!==null&&bb===null)return -1;if(aa===null&&bb!==null)return 1;}else{const diff=(totals.get(a)||0)-(totals.get(b)||0);if(diff)return diff;}return (orderIndex.get(a)??0)-(orderIndex.get(b)??0);});
 const preassignedTeams=new Set(players.filter(p=>(p.preDraftAssignment||p.draftAttachedAssignment)&&p.team&&draftAssignmentRound(p)===round).map(p=>p.team)),nextRoundCounts=new Map(),threePriorRoundCounts=new Map();
 players.forEach(p=>{const ar=draftAssignmentRound(p);if(!(p.preDraftAssignment||p.draftAttachedAssignment||p.draftAttachedPrimary)||!p.team||ar===null)return;if(ar===round+1)nextRoundCounts.set(p.team,(nextRoundCounts.get(p.team)||0)+1);if(ar===round-1)threePriorRoundCounts.set(p.team,(threePriorRoundCounts.get(p.team)||0)+1);});
 const multipleBeforeTeams=new Set([...nextRoundCounts].filter(([,n])=>n>=2).map(([id])=>id)),multipleAfterTeams=new Set([...threePriorRoundCounts].filter(([,n])=>n>=3).map(([id])=>id)),firstRoundMultipleTeams=getFirstRoundMultipleSelectionTeams(),attachedPairSkipTeams=new Set((settings.draft?.attachedPairSkipRounds?.[String(round)]||[])),forfeitedTeams=new Set((settings.draft?.forfeitedRounds?.[String(round)]||[])),priorRoundRosterCounts=new Map(teams.map(t=>[t.id,0]));
 players.forEach(p=>{const ar=draftAssignmentRound(p);if(p.team&&ar!==null&&ar<round)priorRoundRosterCounts.set(p.team,(priorRoundRosterCounts.get(p.team)||0)+1);});
 return ordered.map(id=>{const alreadyPickedThisRound=finalRoundMode&&players.some(p=>p.team===id&&draftAssignmentRound(p)===round),hasEnoughPlayersForRound=(priorRoundRosterCounts.get(id)||0)>=round,firstRoundDouble=(round===2||round===3)&&firstRoundMultipleTeams.has(id),multipleSelectionSkip=multipleBeforeTeams.has(id)||multipleAfterTeams.has(id)||attachedPairSkipTeams.has(id),mustReserveFinalPick=!finalRoundMode&&!getTeamBottomPlayerCount(id)&&(players.filter(p=>p.team===id).length>=finalRound-1),skipped=preassignedTeams.has(id)||forfeitedTeams.has(id)||multipleSelectionSkip||firstRoundDouble||hasEnoughPlayersForRound||mustReserveFinalPick||alreadyPickedThisRound,skipReason=firstRoundDouble?"Skipped - multiple first round selections":multipleSelectionSkip?"Skip turn - next round already has multiple picks":preassignedTeams.has(id)?"Pre-assigned · no pick":alreadyPickedThisRound?"Already picked this round":hasEnoughPlayersForRound?"Skipped · already has "+(priorRoundRosterCounts.get(id)||0)+" players assigned to earlier rounds":forfeitedTeams.has(id)?"Forfeited · second pick in previous round":mustReserveFinalPick?"Skipped · final-round player reserved":"";return {id,skipped,skipReason,score:finalRoundMode?(roundAverages.get(id)??0):(totals.get(id)||0)};});
}
function buildDraftRoundOrder(round){
 return getDraftRoundOrderInfo(round).filter(x=>!x.skipped).map(x=>x.id);
}
function beginDraft(){
 if(!isAdmin||!draftCanStart()){toast("Draft cannot start yet. Check player data, attached-player references, team assignments, and first-round order.");return;}
 if(!confirm("Start the draft for "+DIVISIONS[division]+"? Coaches will be able to make picks when their teams are on the clock."))return;
 const startWarnings=getDraftStartWarnings();if(startWarnings.length)alert("DRAFT SETUP WARNINGS\n\n"+startWarnings.join("\n")+"\n\nThe draft will now start.");
 settings.draft={status:"active",currentRound:1,currentOrder:[],pickIndex:0,picks:[],startedAt:new Date().toISOString(),startedBy:currentUser.uid,attachedPairSkipRounds:{}};
 let round=1,order=buildDraftRoundOrder(round);
 while(!order.length&&round<=players.length){
  if(round===getExtraPickRound()&&!settings.draft.extraPickSetupComplete){settings.draft.currentRound=round;settings.draft.extraPickSetupPending=true;settings.draft.extraPickBaseOrder=[];settings.draft.currentOrder=[];break;}
  round++;order=buildDraftRoundOrder(round);
 }
 if(!order.length&&!settings.draft.extraPickSetupPending){settings.draft.status="readyToConclude";}else if(order.length){settings.draft.currentRound=round;settings.draft.currentOrder=order;}
 save();render();toast(settings.draft.status==="readyToConclude"?"All players were already assigned. Review the draft, then select Conclude Draft.":settings.draft.extraPickSetupPending?"Draft started. Configure the extra-pick round.":"Draft started.");
}
async function concludeDraft(){
 const d=settings.draft;
 if(!isAdmin||!currentUser||!d||!["active","readyToConclude","complete"].includes(d.status)){toast("Only the administrator can conclude or resume a draft.");return;}
 const before=JSON.parse(JSON.stringify(d));
 if(d.status==="complete"){
  if(!confirm("Resume the "+DIVISIONS[division]+" draft? Coaches will be able to make picks again if players remain unassigned."))return;
  const restoreStatus=d.concludedFromStatus||(players.some(p=>!p.team)?"active":"readyToConclude");
  d.status=restoreStatus==="complete"?"active":restoreStatus;
  delete d.concludedFromStatus;
  d.adminActions=d.adminActions||[];
  d.adminActions.push({action:"resume-draft",details:{restoredStatus:d.status},round:d.currentRound||0,at:new Date().toISOString(),by:currentUser.uid});
  const saved=await save();
  if(saved===false){settings.draft=before;render();toast("The draft could not be resumed. Please try again.");return;}
  render();switchTab("players");toast("Draft resumed.");
  return;
 }
 if(!confirm("Conclude the "+DIVISIONS[division]+" draft now? This will pause all picks and make Draft Results visible to everyone. You can resume the draft later."))return;
 d.concludedFromStatus=d.status;
 d.status="complete";
 d.concludedAt=new Date().toISOString();
 d.concludedBy=currentUser.uid;
 d.adminActions=d.adminActions||[];
 d.adminActions.push({action:"conclude-draft",details:{previousStatus:d.concludedFromStatus},round:d.currentRound||0,at:d.concludedAt,by:currentUser.uid});
 const saved=await save();
 if(saved===false){settings.draft=before;render();toast("Draft conclusion could not be saved. Nothing was finalized; please try again.");return;}
 render();switchTab("results");toast("Draft concluded. Picks are paused and Draft Results are visible. You can resume at any time.");
}
async function saveDraftAdminAction(action,details={}){
 const d=settings.draft;
 if(!isAdmin||!currentUser||!d||d.status!=="active"){toast("Administrator controls are available only during an active draft.");return false;}
 d.adminActions=d.adminActions||[];
 d.adminActions.push({action,details,round:d.currentRound,at:new Date().toISOString(),by:currentUser.uid});
 try{
  const ref=db.collection("divisions").doc(division).collection("state").doc("current");
  await db.runTransaction(async tx=>{const snap=await tx.get(ref);if(!snap.exists)throw new Error("Shared draft state is missing.");tx.update(ref,{"settings.draft":d});});
  render();return true;
 }catch(err){console.error(err);toast("The administrator change could not be saved: "+err.message);return false;}
}
async function makeCurrentDraftTeam(){
 const d=settings.draft,teamId=$("overrideTeamSelect").value;
 if(!teamId||!Array.isArray(d?.currentOrder)){toast("Select a team first.");return;}
 const team=teams.find(t=>t.id===teamId),before=d.currentOrder.slice(),prefix=d.currentOrder.slice(0,d.pickIndex),remaining=d.currentOrder.slice(d.pickIndex).filter(id=>id!==teamId);
 d.currentOrder=prefix.concat([teamId],remaining);
 if(await saveDraftAdminAction("make-current-turn",{teamId,teamName:team?.name||"",previousOrder:before,newOrder:d.currentOrder.slice()}))toast((team?.name||"Selected team")+" is now on the clock.");
}
async function skipCurrentDraftTeam(){
 const d=settings.draft,teamId=d?.currentOrder?.[d.pickIndex];
 if(!teamId){toast("There is no current team to skip.");return;}
 const team=teams.find(t=>t.id===teamId);
 if(!confirm("Skip "+(team?.name||"the current team")+"'s turn for this round? This will be recorded in the draft history."))return;
 d.pickIndex++;if(d.pickIndex>=d.currentOrder.length)advanceDraft();
 if(await saveDraftAdminAction("skip-team",{teamId,teamName:team?.name||""}))toast((team?.name||"Team")+" skipped for this round.");
}
async function grantExtraDraftPick(){
 const d=settings.draft,teamId=$("overrideTeamSelect").value;
 if(!teamId||!d?.currentOrder){toast("Select a team first.");return;}
 const team=teams.find(t=>t.id===teamId),current=d.currentOrder[d.pickIndex];
 if(!confirm("Grant "+(team?.name||"the selected team")+" an additional pick this round?"))return;
 const insertAt=teamId===current?Math.min(d.pickIndex+1,d.currentOrder.length):d.pickIndex;
 d.currentOrder.splice(insertAt,0,teamId);
 if(await saveDraftAdminAction("extra-pick",{teamId,teamName:team?.name||"",insertAt}))toast("An extra pick has been granted to "+(team?.name||"the selected team")+".");
}
async function removeDraftedPlayerFromTeam(bib){
 if(!isAdmin||!currentUser){toast("Only the administrator can remove a player from a team.");return;}const player=players.find(p=>String(p.bib)===String(bib));if(!player||!player.team){toast("That player is not currently assigned to a team.");return;}
 const team=teams.find(t=>t.id===player.team),teamId=player.team;if(!confirm("Remove "+player.first+" "+player.last+" (#"+player.bib+") from "+(team?.name||"this team")+"? The player will return to the available player pool."))return;
 const playersBefore=players.map(p=>({...p})),settingsBefore=JSON.parse(JSON.stringify(settings));
 const linkedPrimary=player.draftAttachedByPickBib?players.find(p=>String(p.bib)===String(player.draftAttachedByPickBib)):null;
 if(linkedPrimary){delete linkedPrimary.draftAttachedPrimary;delete linkedPrimary.draftChosenRound;}
 delete player.team;delete player.draftPickRound;delete player.draftChosenRound;delete player.draftAttachedAssignment;delete player.draftAttachedPrimary;delete player.draftAttachedByPickBib;delete player.preDraftAssignment;delete player.preDraftType;delete player.preDraftAssignedBy;
 const d=settings.draft||{};
 d.attachedPairSkipRounds=buildAttachedPairSkipRounds();
 d.adminActions=d.adminActions||[];d.adminActions.push({action:"remove-player-from-team",details:{teamId,teamName:team?.name||"",playerBib:String(player.bib),playerName:player.first+" "+player.last},round:Number(d.currentRound)||0,at:new Date().toISOString(),by:currentUser.uid});
 if(d.status==="readyToConclude"||d.status==="complete"){d.status="active";d.currentRound=Math.max(1,Number(d.currentRound)||1);d.currentOrder=[teamId];d.pickIndex=0;}else if(d.status==="active"){const remaining=(d.currentOrder||[]).slice(d.pickIndex||0),eligibility=getDraftRoundOrderInfo(Number(d.currentRound)||1).find(x=>x.id===teamId);if(!remaining.includes(teamId)&&eligibility&&!eligibility.skipped)d.currentOrder.splice(Math.min((d.pickIndex||0)+1,d.currentOrder.length),0,teamId);}
 const saved=await save();if(saved===false){players=playersBefore;settings=settingsBefore;render();toast("Player removal could not be saved. The previous team assignment was restored.");return;}render();toast(player.first+" "+player.last+" was removed from "+(team?.name||"the team")+".");
}
async function undoLastDraftPick(){
 if(!isAdmin||!currentUser||!db){toast("Only the league administrator can undo a draft pick.");return;}
 const d=settings.draft,picks=d?.picks||[];
 if(!picks.length){toast("There are no draft picks to undo.");return;}
 const last=picks[picks.length-1],player=players.find(p=>String(p.bib)===String(last.bib));
 const team=teams.find(t=>t.id===last.teamId);
 if(!confirm("Undo the most recent pick?\\n\\n"+(player?player.first+" "+player.last+" (#"+player.bib+")":"Bib "+last.bib)+" from "+(team?.name||"the team")+" will return to the available player pool, and the draft will return to that team's turn."))return;
 const playersBefore=players.map(p=>({...p})),settingsBefore=JSON.parse(JSON.stringify(settings));
 if(player&&!player.preDraftAssignment){delete player.team;delete player.draftPickRound;delete player.draftChosenRound;}
 const attached=players.find(p=>String(p.draftAttachedByPickBib)===String(last.bib));
 if(attached){delete attached.team;delete attached.draftPickRound;delete attached.draftChosenRound;delete attached.draftAttachedAssignment;delete attached.draftAttachedByPickBib;delete player.draftAttachedPrimary;delete player.draftChosenRound;}
 d.picks=picks.slice(0,-1);
 d.forfeitedRounds=last.forfeitedRoundsSnapshot||{};
 d.attachedPairSkipRounds=last.attachedPairSkipRoundsSnapshot||{};
 d.adminActions=(d.adminActions||[]).filter(a=>!(a.action==="automatic-forfeit"&&a.details?.teamId===last.teamId&&Number(a.details?.triggerRound)===Number(last.round)&&Number(a.details?.forfeitedRound)===Number(last.round)+1));
 d.status="active";
 d.currentRound=Number(last.round)||1;
 d.currentOrder=Array.isArray(last.orderSnapshot)?last.orderSnapshot.slice():buildDraftRoundOrder(d.currentRound);
 d.pickIndex=Math.max(0,(Number(last.roundPick)||1)-1);
 if(d.pickIndex>=d.currentOrder.length)d.pickIndex=Math.max(0,d.currentOrder.length-1);
 const saved=await save();
 if(saved===false){players=playersBefore;settings=settingsBefore;render();toast("Undo could not be saved. The previous draft state was restored.");return;}
 render();
 toast("Last pick undone. "+(player?player.first+" "+player.last:"The player")+" is available again.");
}
async function resetDemo(){
 if(!isAdmin||!currentUser||!db){toast("Only the league administrator can reset the draft.");return;}
 const assigned=players.filter(p=>p.team&&!p.preDraftAssignment).length;
 if(!confirm("Reset the draft for "+DIVISIONS[division]+"?\\n\\nThis will clear "+assigned+" drafted player assignment(s), the pick history, and the active/completed draft. Imported players, team registrations, coaches, first-round order, and pre-draft assignments will be preserved."))return;
 const playersBefore=players.map(p=>({...p})),settingsBefore=JSON.parse(JSON.stringify(settings));
 players.forEach(p=>{if(!p.preDraftAssignment||p.draftAttachedByPickBib){delete p.team;delete p.draftPickRound;}delete p.draftAttachedAssignment;delete p.draftAttachedPrimary;delete p.draftAttachedByPickBib;});
 delete settings.draft;
 const saved=await save();
 if(saved===false){players=playersBefore;settings=settingsBefore;render();toast("Reset could not be saved. The previous draft state was restored.");return;}
 try{
  const requests=await db.collection("divisions").doc(division).collection("pickRequests").get();
  if(!requests.empty){const batch=db.batch();requests.docs.forEach(doc=>batch.delete(doc.ref));await batch.commit();}
  render();
  toast("Draft reset. Players, teams, coaches, and setup were preserved.");
 }catch(err){
  console.error(err);render();
  toast("Draft reset, but old coach request records could not be cleared: "+err.message);
 }
}
function advanceDraft(){
 const d=settings.draft;if(players.every(p=>p.team)){d.status="readyToConclude";return;}let round=d.currentRound+1,order=[];
 while(round<=players.length+1&&!order.length){order=buildDraftRoundOrder(round);if(!order.length&&round===getExtraPickRound()&&!d.extraPickSetupComplete){d.currentRound=round;d.pickIndex=0;d.extraPickSetupPending=true;d.extraPickBaseOrder=[];d.currentOrder=[];return;}if(!order.length)round++;}
 if(!order.length){d.status="readyToConclude";return;}d.currentRound=round;d.pickIndex=0;if(round===getExtraPickRound()&&!d.extraPickSetupComplete){d.extraPickSetupPending=true;d.extraPickBaseOrder=order.slice();d.currentOrder=[];return;}d.currentOrder=order;
}
function showExtraPickSetup(){
 const d=settings.draft||{},dialog=$("extraPickDialog");if(!isAdmin||!dialog||!d.extraPickSetupPending||dialog.open)return;
 const base=Array.isArray(d.extraPickBaseOrder)?d.extraPickBaseOrder:[],forced=getFirstRoundMultipleSelectionTeams(),eligible=[...new Set([...base,...forced])].map(id=>teams.find(t=>t.id===id)).filter(Boolean),forcedNames=[...forced].map(id=>teams.find(t=>t.id===id)?.name||id);
 $("extraPickTeamChoices").innerHTML=eligible.length?eligible.map(t=>'<label class="round-five-team-choice"><input type="checkbox" value="'+escapeHtml(t.id)+'" '+(forced.has(t.id)?"checked":"")+'><span>'+escapeHtml(t.name)+(forced.has(t.id)?' <strong>(required extra pick)</strong>':"")+'</span></label>').join(""):'<p>No teams are eligible for an extra pick.</p>';
 $("extraPickReminder").textContent=forcedNames.length?"Important: "+forcedNames.join(", ")+" had multiple first-round selections and must receive an extra pick in this round. Their boxes are already checked.":"Select any teams that need an additional pick.";dialog.showModal();
}
async function saveExtraPickSetup(){
 const d=settings.draft||{};if(!isAdmin||!d.extraPickSetupPending)return;const draftBefore=JSON.parse(JSON.stringify(d)),selected=[...$("extraPickTeamChoices").querySelectorAll('input[type="checkbox"]:checked')].map(el=>el.value),forced=[...getFirstRoundMultipleSelectionTeams()],chosen=[...new Set([...forced,...selected])],base=Array.isArray(d.extraPickBaseOrder)?d.extraPickBaseOrder:[],expanded=[...base,...base.filter(id=>chosen.includes(id)),...chosen.filter(id=>!base.includes(id))];
 d.extraPickSetupComplete=true;d.extraPickSetupPending=false;d.extraPickTeams=chosen;d.extraPickRegularTeams=base.slice();d.currentOrder=expanded;d.pickIndex=0;delete d.extraPickBaseOrder;if(!expanded.length)advanceDraft();d.adminActions=d.adminActions||[];d.adminActions.push({action:"extra-pick-round-setup",details:{teams:chosen.map(id=>teams.find(t=>t.id===id)?.name||id),forcedTeams:forced.map(id=>teams.find(t=>t.id===id)?.name||id)},round:getExtraPickRound(),at:new Date().toISOString(),by:currentUser.uid});
 const saved=await save();if(saved===false){settings.draft=draftBefore;render();toast("Extra-pick settings could not be saved. Please try again.");return;}$("extraPickDialog").close();render();toast(chosen.length?chosen.length+" team(s) will receive an extra pick in Round "+getExtraPickRound()+".":"No teams will receive an extra pick.");
}
async function recordDraftPickByBib(bib,options={}){
 const d=settings.draft;
 if(!currentUser||!d||d.status!=="active"){toast("Sign in and wait for your team’s turn to draft.");return false;}
 const teamId=d.currentOrder?.[d.pickIndex],player=players.find(p=>String(p.bib)===String(bib));
 if(!teamId||!player||player.team){toast("That player is not available for the current pick.");return false;}
 if(!isAdmin&&myTeamId()!==teamId){toast("It is not your team’s turn to draft.");return false;}
 const team=teams.find(t=>t.id===teamId);
 if(!options.fromRequest&&!confirm("Draft "+player.first+" "+player.last+" (#"+player.bib+") to "+(team?.name||"the current team")+"?"))return false;
 if(!isAdmin){
  const requestRef=db.collection("divisions").doc(division).collection("pickRequests").doc(currentUser.uid);
  try{
   const existing=await requestRef.get();
   if(existing.exists){
    if(["pending","processing"].includes(existing.data().status)){toast("You already have a pick request waiting for the administrator.");return false;}
    await requestRef.delete();
   }
   await requestRef.set({teamId,bib:String(bib),requestedBy:currentUser.uid,status:"pending",requestedAt:firebase.firestore.FieldValue.serverTimestamp()});
   toast("Pick request sent. The league administrator must be online to record it.");
   render();
   return true;
  }catch(err){console.error(err);toast("Pick request failed: "+err.message);return false;}
 }
 const linkedBib=String(player.sibling??"").trim();
 const attached=linkedBib
  ?players.find(p=>String(p.bib).trim()===linkedBib)
  :players.find(p=>String(p.sibling??"").trim()===String(player.bib).trim());
 if(linkedBib&&!attached){toast("Attached player #"+linkedBib+" was not found. Correct the spreadsheet reference before drafting.");return false;}
 if(attached&&attached!==player&&attached.team&&attached.team!==teamId){
  toast("Attached-player conflict: #"+attached.bib+" is already assigned to "+(teams.find(t=>t.id===attached.team)?.name||"another team")+". No changes were made.");
  return false;
 }
 if(attached&&attached!==player&&attached.team===teamId){
  toast("Attached player #"+attached.bib+" is already assigned to this team. No additional pick is needed.");
  return false;
 }
 const scoreTargets=[player,...(attached&&attached!==player?[attached]:[])],enteredScores=[];
 for(const target of scoreTargets){
  if(target.assessment===null||target.assessment===undefined||String(target.assessment).trim()===""){
   const entered=prompt("Player "+target.first+" "+target.last+" (#"+target.bib+") has no assessment score.\n\nEnter an assessment score from 0 to 100 to continue with this pick:");
   if(entered===null)return false;
   const score=Number(entered);
   if(!Number.isFinite(score)||score<0||score>100||String(entered).trim()===""){alert("Please enter a valid assessment score from 0 to 100.");return false;}
   enteredScores.push({target,score});
  }
 }
 const playersBefore=players.map(p=>({...p}));
 const settingsBefore=JSON.parse(JSON.stringify(settings));
 enteredScores.forEach(({target,score})=>{target.assessment=score;target.assessmentEnteredByAdmin=true;target.assessmentEnteredAt=new Date().toISOString();});
 const pickNumber=(d.picks||[]).length+1;
 const orderSnapshot=(d.currentOrder||[]).slice();
 const forfeitedRoundsSnapshot=JSON.parse(JSON.stringify(d.forfeitedRounds||{}));
 const attachedPairSkipRoundsSnapshot=JSON.parse(JSON.stringify(d.attachedPairSkipRounds||{}));
 d.picks=d.picks||[];
 const pickedRound=Number(d.currentRound);
 const finalRound=getDraftFinalRound(),bottomBibs=getBottomAssessmentPlayerBibs();
 const pickGroup=[player,...(attached&&attached!==player?[attached]:[])];
 const groupBottomCount=pickGroup.filter(p=>bottomBibs.has(String(p.bib))).length;
 // Count only players already assigned before this pick; the selected player
 // must not be counted both here and in groupBottomCount.
 const teamBottomCount=getTeamBottomPlayerCount(teamId,bottomBibs);
 // Only count players assigned in this round or an earlier round. Future-round
 // pre-draft assignments must not prevent an early pick of an attached pair.
 const existingCurrentOrEarlierCount=players.filter(p=>p.team===teamId&&draftAssignmentRound(p)!==null&&draftAssignmentRound(p)<=pickedRound).length;
 const existingRosterCount=players.filter(p=>p.team===teamId).length;
 // In the final three rounds, use the team's full assigned roster count.
 // Future-round pre-draft placements should not block early-round attached pairs,
 // but they must count when the team is close to completing its roster.
 const attachedPairRosterLimitReached=pickedRound>=Math.max(1,finalRound-2)
  ?existingRosterCount>=pickedRound
  :existingCurrentOrEarlierCount>=pickedRound;
 const overriddenRules=[];
 const allowAdminOverride=(rule,message)=>{
  if(!isAdmin)return false;
  if(!confirm("ADMINISTRATOR OVERRIDE\n\n"+message+"\n\nOverride this rule and allow the pick?"))return false;
  overriddenRules.push({rule,message});
  return true;
 };
 if(attached&&attached!==player&&attachedPairRosterLimitReached&&groupBottomCount===0){
  const blockingCount=pickedRound>=Math.max(1,finalRound-2)?existingRosterCount:existingCurrentOrEarlierCount;
  const countDescription=pickedRound>=Math.max(1,finalRound-2)?"players already assigned to this team":"players assigned in Round "+pickedRound+" or earlier";
  const message="This team already has "+blockingCount+" "+countDescription+". Normally an attached-player pair cannot be added at this stage unless one of them is in the bottom "+teams.length+" reserved players.";
  if(!allowAdminOverride("attached-pair-roster-limit",message)){
   players=playersBefore;settings=settingsBefore;render();
   toast("This attached-player pair is blocked by the roster limit for this round.");
   return false;
  }
 }
 if(groupBottomCount>1||teamBottomCount+groupBottomCount>1){
  const message="A team can have only one of the lowest-assessment players (the bottom "+teams.length+"). This pick would give the team more than one.";
  if(!allowAdminOverride("multiple-bottom-players",message)){
   players=playersBefore;settings=settingsBefore;render();
   toast(message);
   return false;
  }
 }
 // A bottom-assessment player may be drafted in any round. A team may
 // receive at most one bottom-group player, but the final round can use any
 // remaining player when its original-round players were drafted earlier.
 if(overriddenRules.length){
  d.adminActions=d.adminActions||[];
  overriddenRules.forEach(item=>d.adminActions.push({action:"admin-rule-override",details:{rule:item.rule,message:item.message,teamId,teamName:team?.name||"",playerBib:String(player.bib),attachedBib:attached&&attached!==player?String(attached.bib):null},round:pickedRound,at:new Date().toISOString(),by:currentUser.uid}));
 }
 // Apply assignments only after all bottom-player checks pass.
 player.team=teamId;player.draftPickRound=d.currentRound;player.draftChosenRound=d.currentRound;
 if(attached&&attached!==player){
  const originalRound=Number(attached.round);
  attached.team=teamId;
  attached.draftPickRound=Number.isFinite(originalRound)&&originalRound>0?originalRound:d.currentRound;attached.draftChosenRound=d.currentRound;
  attached.draftAttachedByPickBib=String(player.bib);attached.draftAttachedAssignment=true;
  const primaryOriginalRound=Number(player.round),attachedOriginalRound=Number(attached.round);
  if(Number.isInteger(primaryOriginalRound)&&primaryOriginalRound>0&&primaryOriginalRound===attachedOriginalRound){player.draftAttachedPrimary=true;d.attachedPairSkipRounds=buildAttachedPairSkipRounds();}
 }
 const picksAlreadyThisRound=(d.picks||[]).filter(p=>Number(p.round)===pickedRound&&p.teamId===teamId).length;
 const isExtraPickRoundPick=pickedRound===getExtraPickRound()&&(d.extraPickTeams||[]).includes(teamId)&&(picksAlreadyThisRound===1||!(d.extraPickRegularTeams||[]).includes(teamId));
 d.picks.push({round:pickedRound,pick:pickNumber,roundPick:d.pickIndex+1,teamId,bib:player.bib,attachedBib:attached&&attached!==player?attached.bib:null,assessment:Number(player.assessment)||0,excludeFromTeamScores:isExtraPickRoundPick,orderSnapshot,forfeitedRoundsSnapshot,attachedPairSkipRoundsSnapshot,recordedAt:new Date().toISOString(),recordedBy:currentUser.uid});
 if(pickedRound>3&&picksAlreadyThisRound>=1&&!isExtraPickRoundPick){
  d.forfeitedRounds=d.forfeitedRounds||{};
  const nextRound=String(pickedRound+1);
  d.forfeitedRounds[nextRound]=Array.from(new Set([...(d.forfeitedRounds[nextRound]||[]),teamId]));
  d.adminActions=d.adminActions||[];
  d.adminActions.push({action:"automatic-forfeit",details:{teamId,teamName:team?.name||"",forfeitedRound:Number(nextRound),triggerRound:pickedRound},round:pickedRound,at:new Date().toISOString(),by:currentUser.uid});
 }
 const roundRosterCount=players.filter(p=>p.team===teamId&&draftAssignmentRound(p)===pickedRound).length;
 if(players.every(p=>p.team)){
  d.status="readyToConclude";
  d.currentOrder=[];
  d.pickIndex=0;
 }else{
  d.pickIndex++;
  if(d.pickIndex>=d.currentOrder.length)advanceDraft();
 }
 const nextTeamId=d.status==="active"?d.currentOrder?.[d.pickIndex]:null;
 const nextTeam=teams.find(t=>t.id===nextTeamId);
 d.lastPickAnnouncement={id:String(Date.now())+"-"+String(player.bib),playerName:player.first+" "+player.last,teamName:team?.name||"",round:pickedRound,nextTeamName:nextTeam?.name||"Draft complete",at:new Date().toISOString()};
 const saved=await save();
 if(saved===false){players=playersBefore;settings=settingsBefore;render();toast("Pick could not be saved. The draft state was restored; please retry.");return false;}
 render();
 if(pickedRound<=3&&roundRosterCount>1&&isAdmin)toast("Round "+pickedRound+" warning: "+(team?.name||"This team")+" now has "+roundRosterCount+" players assigned to this round.");
 if(pickedRound>3&&picksAlreadyThisRound>=1&&!isExtraPickRoundPick&&isAdmin)toast((team?.name||"Team")+" will forfeit its Round "+(pickedRound+1)+" pick after receiving a second pick in Round "+pickedRound+".");
 if(isExtraPickRoundPick&&isAdmin)toast("Extra pick recorded. This player’s assessment score is excluded from the Team Scores page.");
 return true;
}
function teamOrderTextColor(color){
 const raw=String(color||"").trim();
 const hex=raw.startsWith("#")?raw.slice(1):raw;
 if(/^[0-9a-f]{3}$/i.test(hex)||/^[0-9a-f]{6}$/i.test(hex)){
  const full=hex.length===3?hex.split("").map(c=>c+c).join(""):hex;
  const r=parseInt(full.slice(0,2),16),g=parseInt(full.slice(2,4),16),b=parseInt(full.slice(4,6),16);
  return (0.299*r+0.587*g+0.114*b)>155?"#17283a":"#ffffff";
 }
 return "#17283a";
}
function renderDraftEngine(){
 const d=settings.draft||{},active=d.status==="active",ready=d.status==="readyToConclude",complete=d.status==="complete";
 if(active&&!Array.isArray(d.currentOrder)){d.currentOrder=buildDraftRoundOrder(d.currentRound);d.pickIndex=0;save();}
 if(!d.status){
  $("draftEngineSummary").textContent="The draft has not started.";
  $("draftEngineNote").textContent=isAdmin?"Start the draft when setup is ready. Then draft players directly from the Players tab.":"Waiting for the league administrator to start the draft.";
 }else if(ready){
  $("draftEngineSummary").textContent="All players selected · Ready to conclude.";
  $("draftEngineNote").textContent=isAdmin?"Review team rosters, scores, and any final corrections. Select Conclude Draft when everything is final.":"All players have been selected. The administrator is reviewing the draft before officially concluding it.";
 }else if(complete){
  $("draftEngineSummary").textContent="Draft officially concluded · "+(d.picks||[]).length+" picks recorded.";
  $("draftEngineNote").textContent="Draft Results are now available. Draft history remains available below.";
 }else{
  const teamId=d.currentOrder?.[d.pickIndex],team=teams.find(t=>t.id===teamId);
  $("draftEngineSummary").textContent="Round "+d.currentRound+" · Pick "+((d.picks||[]).length+1)+" · "+(team?.name||"Waiting for next team");
  $("draftEngineNote").textContent=isAdmin?"Go to the Players tab to draft. Use the administrator controls below to change the next team, skip a turn, or grant an extra pick. Keep this page open to process coach requests.":(currentUser&&myTeamId()===teamId?(["pending","processing"].includes(currentPickRequest?.status)?"Your pick request is waiting for the league administrator.":"It is your team’s turn. Click Draft next to your selected player; the administrator must be online."):"Waiting for the team currently on the clock.");
 }
 const roundOrder=active?getDraftRoundOrderInfo(d.currentRound):[];
 const liveOrder=active?(d.currentOrder||[]).map((id,i)=>({id,index:i})):[],skippedOrder=roundOrder.filter(x=>x.skipped);
 $("draftOrderDisplay").innerHTML=active?'<div class="round-order-label">ROUND '+d.currentRound+' PICK SEQUENCE</div><ol class="round-order-list">'+liveOrder.map((item,i)=>{const team=teams.find(t=>t.id===item.id),current=i===d.pickIndex,color=team?.color||"#e8eef3",textColor=teamOrderTextColor(color);return '<li class="'+(current?"current-turn":"")+'" style="background:'+escapeHtml(color)+';color:'+textColor+'"><span class="round-order-number">'+(i+1)+'</span><strong>'+escapeHtml(team?.name||"Team removed")+'</strong>'+(current?'<em>CURRENT TURN</em>':"")+'</li>';}).join("")+skippedOrder.map(item=>{const team=teams.find(t=>t.id===item.id),color=team?.color||"#e8eef3",textColor=teamOrderTextColor(color);return '<li class="round-skipped" style="background:'+escapeHtml(color)+';color:'+textColor+'"><span class="round-order-number">—</span><strong>'+escapeHtml(team?.name||"Team removed")+'</strong><small>'+escapeHtml(item.skipReason||"Skipped")+'</small></li>';}).join("")+'</ol>':'';
 const override=$("draftOverrideControls");if(override)override.hidden=!isAdmin||!active;
 const overrideSelect=$("overrideTeamSelect");
 if(overrideSelect){const keep=overrideSelect.value;overrideSelect.innerHTML='<option value="">Select a team…</option>'+teams.map(t=>'<option value="'+escapeHtml(t.id)+'">'+escapeHtml(t.name)+'</option>').join("");if(teams.some(t=>t.id===keep))overrideSelect.value=keep;}
 const historyEntries=[...(d.picks||[]).map(p=>({...p,entryType:"pick",time:p.recordedAt||""})),...(d.adminActions||[]).map(a=>({...a,entryType:"admin",time:a.at||""}))].sort((a,b)=>String(a.time).localeCompare(String(b.time)));
 $("draftPickRows").innerHTML=historyEntries.length?historyEntries.map(p=>{
  if(p.entryType==="admin"){
   const teamName=p.details?.teamName||teams.find(t=>t.id===p.details?.teamId)?.name||"Team";
   const label=p.action==="skip-team"?"Administrator skipped "+teamName:p.action==="extra-pick"?"Administrator granted extra pick to "+teamName:p.action==="make-current-turn"?"Administrator made "+teamName+" the current turn":p.action==="set-next-team"?"Administrator moved "+teamName+" to next":p.action==="automatic-forfeit"?teamName+" automatically forfeited Round "+p.details?.forfeitedRound+" after a second pick in Round "+p.details?.triggerRound:p.action==="remove-player-from-team"?"Administrator removed "+(p.details?.playerName||"a player")+" from "+teamName:"Administrator changed turn order";
   return "<tr><td>"+p.round+"</td><td>Admin change</td><td>"+escapeHtml(teamName)+"</td><td>"+escapeHtml(label)+"</td><td>—</td><td>—</td></tr>";
  }
  const team=teams.find(t=>t.id===p.teamId),player=players.find(x=>String(x.bib)===String(p.bib)),attachedPlayer=p.attachedBib?players.find(x=>String(x.bib)===String(p.attachedBib)):null;
  const removePrimary=isAdmin&&player?.team===p.teamId?'<button class="button secondary remove-drafted-player" type="button" data-bib="'+escapeHtml(p.bib)+'">Remove from team</button>':"";
  const removeAttached=isAdmin&&attachedPlayer?.team===p.teamId?'<button class="button secondary remove-drafted-player" type="button" data-bib="'+escapeHtml(p.attachedBib)+'">Remove from team</button>':"";
  return "<tr><td>"+p.round+"</td><td>"+p.pick+"</td><td>"+escapeHtml(team?.name||"Team removed")+"</td><td>"+escapeHtml(player?player.first+" "+player.last+" (#"+player.bib+")":p.bib)+(p.attachedBib?" <small>+ attached #"+escapeHtml(p.attachedBib)+"</small>":"")+"</td><td>"+val(p.assessment)+"</td><td>"+removePrimary+removeAttached+"</td></tr>";
 }).join(""):'<tr><td colspan="6">No picks or administrator changes recorded yet.</td></tr>';
 const undoButton=$("undoDraftPick");
 if(undoButton){undoButton.disabled=!isAdmin||!(d.picks||[]).length;undoButton.hidden=!isAdmin;}
 showExtraPickSetup();
}
function renderReadiness(){
 const checks=[];
 const add=(label,status,detail)=>checks.push({label,status,detail});
 add("Player list loaded",players.length?"pass":"fail",players.length?players.length+" players are loaded.":"Import the player spreadsheet for this division.");
 const bibs=players.map(p=>String(p.bib??"").trim()).filter(Boolean),duplicates=bibs.filter((b,i)=>bibs.indexOf(b)!==i);
 add("Bib numbers are unique",duplicates.length?"fail":"pass",duplicates.length?"Duplicate bib numbers: "+[...new Set(duplicates)].join(", "):"No duplicate bib numbers found.");
 add("Teams registered",teams.length?"pass":"fail",teams.length?teams.length+" teams are registered.":"Register the teams that will participate.");
 const saved=Array.isArray(settings.round1Order)?settings.round1Order:[];
 const orderValid=teams.length>0&&saved.length===teams.length&&new Set(saved).size===teams.length&&teams.every(t=>saved.includes(t.id));
 add("First-round order saved",orderValid?"pass":"fail",orderValid?"Every registered team has one saved position.":"Save a complete order for every currently registered team.");
 const byBib=new Map(players.map(p=>[String(p.bib).trim(),p]));
 const missingLinks=players.filter(p=>String(p.sibling??"").trim()&&!byBib.has(String(p.sibling).trim()));
 add("Attached-player references",missingLinks.length?"fail":"pass",missingLinks.length?"Missing bib references for: "+missingLinks.map(p=>p.bib+" → "+p.sibling).join(", "):"All attached-player bib references point to players in this division.");
 const photoCount=players.filter(p=>!!p.photoUrl).length;
 add("Player photos matched",players.length&&photoCount===players.length?"pass":photoCount?"fail":"later",photoCount+" of "+players.length+" players have matched photos. "+(photoCount===players.length&&players.length?"All player photos are matched.":"Use the administrator photo-matching control in the Player Photos tab."));
 const coachChildren=players.filter(p=>p.preDraftAssignment&&p.preDraftType==="coach-child");
 add("Coach-child assignments", "later", coachChildren.length
  ?coachChildren.length+" coach-child assignment(s) recorded. The administrator must confirm that every coach child has been included."
  :"No coach-child assignments recorded. Confirm whether any coach children need to be assigned before the draft.");
 const preDraft=players.filter(p=>p.preDraftAssignment);
 const invalidAssignments=preDraft.filter(p=>!p.team||!teams.some(t=>t.id===p.team));
 add("Pre-draft assignments",invalidAssignments.length?"fail":"pass",invalidAssignments.length
  ?"These assigned players have a missing or invalid team: "+invalidAssignments.map(p=>p.first+" "+p.last+" (#"+p.bib+")").join(", ")
  :preDraft.length?preDraft.length+" pre-draft assignment(s) are recorded and each is linked to a registered team.":"No pre-draft assignments have been entered yet.");
 const siblingPairs=new Map();
 players.forEach(p=>{
  const bib=String(p.bib??"").trim(),linked=String(p.sibling??"").trim();
  if(!bib||!linked||!byBib.has(linked))return;
  const key=[bib,linked].sort().join("|");
  if(!siblingPairs.has(key))siblingPairs.set(key,[byBib.get(key.split("|")[0]),byBib.get(key.split("|")[1])]);
 });
 const siblingProblems=[];
 siblingPairs.forEach(pair=>{
  const [a,b]=pair;
  if(!(a.preDraftAssignment||b.preDraftAssignment))return;
  if(!a.team||!b.team||a.team!==b.team){
   siblingProblems.push("#"+a.bib+" and #"+b.bib);
  }
 });
 add("Sibling/team assignments resolved",siblingProblems.length?"fail":"pass",siblingProblems.length
  ?"These attached-player pairs are not assigned to the same team: "+siblingProblems.join(", ")
  :preDraft.length?"All attached-player pairs involved in pre-draft assignments are together on the same team.":"No sibling pre-draft conflicts detected.");
 const passed=checks.filter(c=>c.status==="pass").length,attention=checks.filter(c=>c.status==="fail").length,later=checks.filter(c=>c.status==="later").length;
 $("readinessSummary").textContent=passed+" passed · "+attention+" need attention · "+later+" coming later";
 $("readinessChecklist").innerHTML=checks.map(c=>'<div class="readiness-item"><span class="readiness-mark '+c.status+'">'+(c.status==="pass"?"✓":c.status==="fail"?"!":"…")+'</span><div><strong>'+escapeHtml(c.label)+'</strong><span>'+escapeHtml(c.detail)+'</span></div><em class="'+c.status+'">'+(c.status==="pass"?"Ready":c.status==="fail"?"Needs attention":"Coming later")+'</em></div>').join("");
}
function renderPreDraft(){
 const playerSelect=$("preDraftPlayer"),teamSelect=$("preDraftTeam");
 if(!playerSelect||!teamSelect)return;
 const available=players.filter(p=>p.team===undefined||p.team===null||p.team==="");
 const selectedPlayer=playerSelect.value,selectedTeam=teamSelect.value;
 const fillSelect=(select,placeholder,items,valueOf,labelOf,previous)=>{
  select.replaceChildren(new Option(placeholder,""));
  items.forEach(item=>select.add(new Option(labelOf(item),String(valueOf(item)))));
  if(items.some(item=>String(valueOf(item))===previous))select.value=previous;
  select.disabled=items.length===0;
 };
 fillSelect(playerSelect,"Select a player…",available,p=>p.bib,p=>p.first+" "+p.last+" · #"+p.bib,selectedPlayer);
 fillSelect(teamSelect,"Select a team…",teams,t=>t.id,t=>t.name,selectedTeam);
 $("preDraftForm").hidden=!isAdmin;
 $("preDraftNote").textContent=isAdmin
  ?available.length+" available players · "+teams.length+" registered teams. "+(available.length&&teams.length?"Choose a player and team. Attached siblings are automatically assigned to the same team.":"Import players and register teams to enable assignments.")
  :"Only the league administrator can make pre-draft assignments.";
 const assigned=players.filter(p=>p.preDraftAssignment);
 $("preDraftAssigned").innerHTML=assigned.length?'<h3>Current pre-draft assignments</h3>'+assigned.map(p=>{const t=teams.find(x=>x.id===p.team);return '<div class="predraft-row"><span><strong>'+escapeHtml(p.first+' '+p.last)+'</strong> <small>#'+escapeHtml(p.bib)+' · Original round '+escapeHtml(val(p.round))+' · '+escapeHtml(p.preDraftType==="coach-child"?"Coach child":p.preDraftType==="sibling"?"Attached sibling":"Other")+'</small></span><span>'+escapeHtml(t?.name||"Team missing")+(isAdmin?' <button class="button secondary clear-predraft" type="button" data-bib="'+escapeHtml(p.bib)+'">Undo</button>':"")+'</span></div>';}).join(""):'<p class="muted">No pre-draft assignments yet.</p>';
}
async function assignPreDraft(e){
 e.preventDefault();
 if(!isAdmin||!currentUser){toast("Only the league administrator can assign players.");return;}
 const bib=String($("preDraftPlayer").value),teamId=$("preDraftTeam").value,reason=$("preDraftReason").value;
 const player=players.find(p=>String(p.bib)===bib),team=teams.find(t=>t.id===teamId);
 if(!player||!team){toast("Select both a player and a team.");return;}
 if(player.team){toast("That player is already assigned to a team.");return;}
 const linkedBib=String(player.sibling??"").trim();
 const sibling=linkedBib?players.find(p=>String(p.bib).trim()===linkedBib):players.find(p=>String(p.sibling??"").trim()===bib);
 if(linkedBib&&!sibling){toast("Attached player #"+linkedBib+" was not found. Correct the spreadsheet reference before assigning.");return;}
 if(sibling&&sibling.team&&sibling.team!==teamId){toast("Sibling conflict: #"+sibling.bib+" is already assigned to "+(teams.find(t=>t.id===sibling.team)?.name||"another team")+". No changes were made.");return;}
 const group=[player,...(sibling&&sibling!==player?[sibling]:[])];
 if(group.some(p=>p.team&&p.team!==teamId)){toast("One of the attached players is already assigned to a different team. No changes were made.");return;}
 const enteredScores=[],enteredRounds=[];
 for(const target of group){
  if(target.assessment===null||target.assessment===undefined||String(target.assessment).trim()===""){
   const entered=prompt("Player "+target.first+" "+target.last+" (#"+target.bib+") has no assessment score.\\n\\nEnter an assessment score from 0 to 100 to complete this pre-draft assignment:");
   if(entered===null)return;
   const score=Number(entered);
   if(!Number.isFinite(score)||score<0||score>100||String(entered).trim()===""){alert("Please enter a valid assessment score from 0 to 100. The pre-draft assignment was not saved.");return;}
   enteredScores.push({target,score});
  }
  if(target.round===null||target.round===undefined||String(target.round).trim()===""){
   const enteredRound=prompt("Player "+target.first+" "+target.last+" (#"+target.bib+") has no assigned round.\\n\\nEnter the player's original draft round for this pre-draft assignment:");
   if(enteredRound===null)return;
   const round=Number(enteredRound);
   if(!Number.isInteger(round)||round<1||String(enteredRound).trim()===""){alert("Please enter a whole-number round of 1 or greater. The pre-draft assignment was not saved.");return;}
   enteredRounds.push({target,round});
  }
 }
 const playersBefore=players.map(p=>({...p}));
 enteredScores.forEach(({target,score})=>{target.assessment=score;target.assessmentEnteredByAdmin=true;target.assessmentEnteredAt=new Date().toISOString();});
 enteredRounds.forEach(({target,round})=>{target.round=round;});
 const bottomBibs=getBottomAssessmentPlayerBibs(),groupBottomCount=group.filter(p=>bottomBibs.has(String(p.bib))).length;
 if(groupBottomCount>1||getTeamBottomPlayerCount(teamId,bottomBibs)+groupBottomCount>1){
  players=playersBefore;render();
  toast("A team can have only one of the lowest-assessment players reserved for the final round. Choose a different team or player.");
  return;
 }
 for(const p of group){if(p.team===teamId)continue;p.team=teamId;p.preDraftAssignment=true;p.preDraftType=p===player?reason:"sibling";p.preDraftAssignedBy=currentUser.uid;}
 if(settings.draft?.status==="active"){const d=settings.draft,oldIndex=Number(d.pickIndex)||0,remaining=(d.currentOrder||[]).slice(oldIndex),eligible=new Set(getDraftRoundOrderInfo(Number(d.currentRound)||1).filter(x=>!x.skipped).map(x=>x.id));d.currentOrder=remaining.filter(id=>eligible.has(id));d.pickIndex=0;}
 const saved=await save();
 if(saved===false){players=playersBefore;render();toast("Pre-draft assignment could not be saved. No assignment was kept; please retry.");return;}
 render();$("preDraftForm").reset();toast(group.length>1?"Player and attached sibling assigned to "+team.name+".":"Player assigned to "+team.name+".");
}
function undoPreDraft(bib){
 if(!isAdmin)return;
 const p=players.find(x=>String(x.bib)===String(bib));if(!p||!p.preDraftAssignment)return;
 const siblings=players.filter(x=>x.preDraftAssignment&&x.team===p.team&&(String(x.sibling??"").trim()===String(p.bib)||String(p.sibling??"").trim()===String(x.bib)));
 const group=[p,...siblings.filter(x=>x!==p)];
 if(!confirm("Undo this pre-draft assignment"+(group.length>1?" and its attached sibling":"")+"?"))return;
 group.forEach(x=>{delete x.team;delete x.preDraftAssignment;delete x.preDraftType;delete x.preDraftAssignedBy;});
 save();render();toast("Pre-draft assignment undone.");
}
function showPlayer(bib){
 const p=players.find(x=>String(x.bib)===String(bib));if(!p)return;
 const labels={bib:"Bib Number",first:"First Name",last:"Last Name",cannot:HEADINGS[3],sibling:"Attached Player",round:HEADINGS[5],rank:"Rank",assessment:HEADINGS[7],speed:HEADINGS[8],age:"Age",height:"Height",seasons:HEADINGS[11],notes:"Notes"};
 $("playerDetails").innerHTML='<div class="eyebrow">PLAYER DETAILS · BIB '+escapeHtml(p.bib)+'</div><h2 class="detail-title">'+escapeHtml(p.first)+' '+escapeHtml(p.last)+'</h2>'+(p.photoUrl?'<img class="player-detail-photo" src="'+escapeHtml(p.photoUrl)+'" alt="Photo of '+escapeHtml(p.first+" "+p.last)+'">':'')+'<div class="detail-grid">'+Object.entries(labels).map(([k,l])=>'<div class="detail-item"><small>'+escapeHtml(l)+'</small><strong>'+escapeHtml(k==="height"?formatHeight(p[k]):val(p[k]))+'</strong></div>').join("")+'</div>'+(isAdmin?'<div class="detail-actions"><button class="button primary" id="editPlayerButton" type="button">Edit player</button></div>':'');
 if(isAdmin)$("editPlayerButton").addEventListener("click",()=>editPlayer(p.bib));
 $("playerDialog").showModal();
}
function editPlayer(bib){
 const p=players.find(x=>String(x.bib)===String(bib));if(!p||!isAdmin)return;
 const fields=[["bib","Bib Number"],["first","First Name"],["last","Last Name"],["cannot",HEADINGS[3]],["sibling","Attached Player"],["round",HEADINGS[5]],["rank","Rank"],["assessment",HEADINGS[7]],["speed",HEADINGS[8]],["age","Age"],["height","Height (inches)"],["seasons",HEADINGS[11]],["notes","Notes"]];
 const numeric=new Set(["round","rank","assessment","speed","age","height","seasons"]);
 $("playerDetails").innerHTML='<div class="eyebrow">EDIT PLAYER · BIB '+escapeHtml(p.bib)+'</div><h2 class="detail-title">Edit player information</h2><form id="editPlayerForm" class="edit-player-form"><div class="edit-player-grid">'+fields.map(([k,label])=>'<label>'+escapeHtml(label)+(k==="notes"||k==="cannot"?'<textarea name="'+k+'" rows="2">'+escapeHtml(p[k]??"")+'</textarea>':'<input name="'+k+'" type="text" value="'+escapeHtml(k==="height"?(heightInches(p[k])??""):(p[k]??""))+'" '+(numeric.has(k)?'inputmode="decimal"':'')+' '+(["bib","first","last"].includes(k)?"required":"")+'>')+'</label>').join("")+'</div><div class="detail-actions"><button class="button secondary" id="cancelPlayerEdit" type="button">Cancel</button><button class="button primary" type="submit">Save changes</button></div></form>';
 $("cancelPlayerEdit").addEventListener("click",()=>showPlayer(p.bib));
 $("editPlayerForm").addEventListener("submit",e=>{
  e.preventDefault();const form=e.currentTarget;const data=new FormData(form);const updated={...p};
  for(const [k] of fields){const raw=String(data.get(k)??"").trim();updated[k]=numeric.has(k)?(raw===""?null:(Number.isFinite(Number(raw))?Number(raw):NaN)):raw;}
  if(fields.some(([k])=>numeric.has(k)&&Number.isNaN(updated[k]))){toast("Enter a valid number or leave the field blank.");return;}
  if(players.some(x=>x!==p&&String(x.bib)===String(updated.bib))){toast("That bib number is already assigned to another player.");return;}
  if(!updated.bib||!updated.first||!updated.last){toast("Bib number, first name, and last name are required.");return;}
  const index=players.indexOf(p);players[index]=updated;save();render();showPlayer(updated.bib);toast("Player information saved. Syncing to the league database…");
 });
}

function normalizeTeamName(name){return name.trim().toLowerCase().replace(/\s+/g,' ');}
function teamIdFor(name){return encodeURIComponent(normalizeTeamName(name)).replace(/%/g,'_');}
async function hashTeamPin(name,pin){const data=new TextEncoder().encode(division+'|'+normalizeTeamName(name)+'|'+pin);const digest=await crypto.subtle.digest('SHA-256',data);return Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,'0')).join('');}
function subscribeToTeams(){if(unsubscribeTeams){unsubscribeTeams();unsubscribeTeams=null;}if(!currentUser||!db)return;unsubscribeTeams=db.collection('divisions').doc(division).collection('teams').onSnapshot(snapshot=>{teams=snapshot.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>a.name.localeCompare(b.name));divisionTeamsReady=true;maybeSubscribeToPickRequests();render();},err=>{console.error(err);toast('Could not load teams: '+err.message);});}
const TEAM_COLOR_PALETTE=['#dc2626','#38bdf8','#16a34a','#facc15','#9333ea','#6b7280','#92400e','#f97316','#39ff14','#ec4899']; // Red, Light Blue, Green, Yellow, Purple, Gray, Brown, Orange, Neon Green, Pink
function nextAvailableTeamColor(existingTeams){
 const used=new Set(existingTeams.map(t=>String(t.color||"").trim().toLowerCase()).filter(Boolean));
 const available=TEAM_COLOR_PALETTE.find(color=>!used.has(color.toLowerCase()));
 if(available)return available;
 for(let hue=0;hue<360;hue+=7){
  const candidate='hsl('+hue+', 55%, 38%)';
  if(!used.has(candidate.toLowerCase()))return candidate;
 }
 throw new Error("No unused team color is available.");
}
async function registerOrJoinTeam(e){
 e.preventDefault();const name=$('teamName').value.trim(),pin=$('teamPin').value.trim(),draftStatus=settings.draft?.status||'',joinOnly=['active','readyToConclude','complete'].includes(draftStatus),admin=isAdmin,mode=admin?(joinOnly?'join':$('teamRegistrationModeSelect').value):'auto';
 if(!currentUser||!db){toast('Sign in with your league account before joining a team.');return;}
 if(!name||!/^[0-9]{4}$/.test(pin)){toast('Enter a team name and a 4-digit PIN.');return;}
 const normalized=normalizeTeamName(name),pinHash=await hashTeamPin(name,pin),uid=currentUser.uid,email=currentUser.email||'';
 const divisionRef=db.collection('divisions').doc(division),col=divisionRef.collection('teams'),memberRef=divisionRef.collection('members').doc(uid);
 try{
  const snap=await col.get(),memberships=snap.docs.filter(d=>(d.data().coaches||[]).includes(uid));
  if(!admin){
   if(memberships.length>1){toast('This account is already listed on multiple teams. Remove yourself from all but one team before joining another.');return;}
   const memberSnap=await memberRef.get();
   if(memberSnap.exists||memberships.length){toast('This account already belongs to '+(memberships.length?memberships[0].data().name:'a team')+'. Remove yourself from that team before joining another.');return;}
  }
  const match=snap.docs.find(d=>normalizeTeamName(d.data().name)===normalized),teamColor=nextAvailableTeamColor(snap.docs.map(d=>d.data()));
  if(mode==='join'&&!match){toast("No team with that name exists. Check the team name and try again.");return;}
  if(mode==='create'&&match){toast("That team name is already registered. Choose a different name.");return;}
  if(match){
   const data=match.data();if(data.pinHash!==pinHash){toast('That team name is already registered, but the PIN does not match.');return;}
   if(admin&&mode!=='join'){toast('That team already exists. Choose a new team name to register another team.');return;}
   await db.runTransaction(async tx=>{const m=await tx.get(memberRef),t=await tx.get(match.ref);if(m.exists&&!admin)throw Error('This account already belongs to a team. Remove yourself from that team first.');if(!t.exists)throw Error('That team is no longer available. Refresh and try again.');const d=t.data();if((d.coaches||[]).includes(uid))throw Error('This account is already registered with that team.');tx.update(match.ref,{coaches:firebase.firestore.FieldValue.arrayUnion(uid),coachEmails:firebase.firestore.FieldValue.arrayUnion(email),updatedAt:firebase.firestore.FieldValue.serverTimestamp()});tx.set(memberRef,{teamId:match.id,teamName:d.name,email,joinedAt:firebase.firestore.FieldValue.serverTimestamp()});});
   toast('You joined '+data.name+'.');
  }else{
   const latestState=await divisionRef.collection("state").doc("current").get(),latestDraftStatus=latestState.exists?(latestState.data().settings?.draft?.status||""):"";
   if(["active","readyToConclude","complete"].includes(latestDraftStatus)||mode==='join'){toast("The draft has started or Join Existing Team is selected. You can only join a team that already exists.");return;}
   const teamRef=col.doc(teamIdFor(name));
   await db.runTransaction(async tx=>{
    const t=await tx.get(teamRef);if(t.exists)throw Error('That team name was just registered. Refresh and try again.');
    if(admin){tx.set(teamRef,{name,normalizedName:normalized,pinHash,color:teamColor,coaches:[],coachEmails:[],createdAt:firebase.firestore.FieldValue.serverTimestamp()});}
    else{const m=await tx.get(memberRef);if(m.exists)throw Error('This account already belongs to a team. Remove yourself from that team first.');tx.set(teamRef,{name,normalizedName:normalized,pinHash,color:teamColor,coaches:[uid],coachEmails:[email],createdAt:firebase.firestore.FieldValue.serverTimestamp()});tx.set(memberRef,{teamId:teamRef.id,teamName:name,email,joinedAt:firebase.firestore.FieldValue.serverTimestamp()});}
   });
   toast('Team '+name+' registered.');
  }
  $('teamRegistrationForm').reset();
 }catch(err){console.error(err);toast('Team registration failed: '+err.message);}
}
async function removeCoachFromTeam(teamId,coachUid){
 if(!isAdmin||!currentUser||!db){toast('Only the league administrator can remove coaches.');return;}
 const team=teams.find(t=>t.id===teamId);if(!team)return;
 const index=(team.coaches||[]).indexOf(coachUid);if(index<0){toast('That coach is no longer on this team. Refresh and try again.');return;}
 const coachEmail=(team.coachEmails||[])[index]||'this coach';
 if(!confirm('Remove '+coachEmail+' from '+team.name+'? They will be able to join another team.'))return;
 const root=db.collection('divisions').doc(division),teamRef=root.collection('teams').doc(teamId),memberRef=root.collection('members').doc(coachUid);
 try{
  await db.runTransaction(async tx=>{
   const t=await tx.get(teamRef),m=await tx.get(memberRef);if(!t.exists)throw Error('Team not found.');
   const data=t.data(),coaches=[...(data.coaches||[])],emails=[...(data.coachEmails||[])],i=coaches.indexOf(coachUid);
   if(i<0)throw Error('That coach is no longer on this team.');
   coaches.splice(i,1);emails.splice(i,1);
   tx.update(teamRef,{coaches,coachEmails:emails,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
   if(m.exists&&m.data().teamId===teamId)tx.delete(memberRef);
  });
  toast('Coach removed from '+team.name+'.');render();
 }catch(err){console.error(err);toast('Could not remove coach: '+err.message);}
}
async function deleteTeam(teamId){
 if(!isAdmin||!currentUser||!db){toast('Only the league administrator can remove teams.');return;}
 const team=teams.find(t=>t.id===teamId);if(!team)return;
 const roster=players.filter(p=>p.team===teamId),coachCount=(team.coaches||[]).length;
 if(!confirm('Permanently remove "'+team.name+'"? This will remove the team and '+coachCount+' coach membership(s). '+roster.length+' assigned player(s) will become available again. This cannot be undone.'))return;
 const root=db.collection('divisions').doc(division),teamRef=root.collection('teams').doc(teamId);
 try{
  const memberSnap=await root.collection('members').where('teamId','==',teamId).get();
  const stateRef=root.collection('state').doc('current'),stateSnap=await stateRef.get();
  const updatedPlayers=players.map(p=>p.team===teamId?(({team,...rest})=>rest)(p):p);
  const batch=db.batch();batch.delete(teamRef);memberSnap.docs.forEach(d=>batch.delete(d.ref));
  if(stateSnap.exists)batch.set(stateRef,{players:updatedPlayers,updatedAt:firebase.firestore.FieldValue.serverTimestamp(),updatedBy:currentUser.uid},{merge:true});
  await batch.commit();players=updatedPlayers;toast('Team "'+team.name+'" removed. Its players are available again.');render();
 }catch(err){console.error(err);toast('Could not remove team: '+err.message);}
}
async function removeSelfFromTeam(teamId){
 if(!currentUser||!db)return;if(!confirm('Remove your account from this team?'))return;
 const root=db.collection('divisions').doc(division),teamRef=root.collection('teams').doc(teamId),memberRef=root.collection('members').doc(currentUser.uid);
 try{await db.runTransaction(async tx=>{const t=await tx.get(teamRef),m=await tx.get(memberRef);if(!t.exists)throw Error('Team not found.');const d=t.data();if(!(d.coaches||[]).includes(currentUser.uid))throw Error('Your account is not listed on this team.');tx.update(teamRef,{coaches:firebase.firestore.FieldValue.arrayRemove(currentUser.uid),coachEmails:firebase.firestore.FieldValue.arrayRemove(currentUser.email||''),updatedAt:firebase.firestore.FieldValue.serverTimestamp()});if(m.exists&&m.data().teamId===teamId)tx.delete(memberRef);});toast('You have been removed from the team.');}
 catch(err){console.error(err);toast('Could not remove your account: '+err.message);}
}
$('teamRegistrationForm').addEventListener('submit',registerOrJoinTeam);
 $("teamGrid").addEventListener("click",e=>{const removeCoach=e.target.closest(".remove-coach");if(removeCoach){removeCoachFromTeam(removeCoach.dataset.teamId,removeCoach.dataset.coachUid);return;}const remove=e.target.closest(".remove-self");if(remove){removeSelfFromTeam(remove.dataset.teamId);return;}const del=e.target.closest(".delete-team");if(del)deleteTeam(del.dataset.teamId);});
 $("saveDraftOrder").addEventListener("click",saveRound1Order);
 $("draftPickRows").addEventListener("click",e=>{const b=e.target.closest(".remove-drafted-player");if(b)removeDraftedPlayerFromTeam(b.dataset.bib);});
 $("saveUnassessedVideosUrl").addEventListener("click",async()=>{if(!isAdmin){toast("Only the administrator can change this link.");return;}const url=String($("unassessedVideosUrl").value||"").trim();if(url&&!/^https?:\/\//i.test(url)){toast("Enter a valid web URL beginning with http:// or https://.");return;}const old=settings.unassessedVideosUrl||"";if(url)settings.unassessedVideosUrl=url;else delete settings.unassessedVideosUrl;const saved=await save();if(saved===false){settings.unassessedVideosUrl=old;render();toast("The video link could not be saved.");return;}render();toast(url?"Unassessed player video link saved.":"Unassessed player video link cleared.");});
 $("unassessedVideosLink").addEventListener("click",()=>{const url=String(settings.unassessedVideosUrl||"").trim();if(!/^https?:\/\//i.test(url)){toast("The administrator has not added a video link yet.");return;}window.open(url,"_blank","noopener");});
 $("startDraft").addEventListener("click",beginDraft);
 $("concludeDraft").addEventListener("click",concludeDraft);
 $("preDraftForm").addEventListener("submit",assignPreDraft);
 $("preDraftAssigned").addEventListener("click",e=>{const b=e.target.closest(".clear-predraft");if(b)undoPreDraft(b.dataset.bib);});
async function matchPhotosFromDrive(){
 if(!isAdmin){toast("Only the league administrator can match player photos.");return;}
 const folderUrl=String(settings.photoFolderUrl||$("photoFolderUrl").value||"").trim();
 const folderMatch=folderUrl.match(/\/folders\/([a-zA-Z0-9_-]+)/)||folderUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/);
 if(!folderMatch){toast("Enter a valid Google Drive folder link in Setup & Import first.");return;}
 const button=$("matchPhotosButton"),status=$("photoMatchStatus");
 button.disabled=true;button.textContent="Matching photos…";status.textContent="Reading the shared Google Drive folder…";
 try{
  const files=[];let pageToken="";
  do{
   const params=new URLSearchParams({q:"'"+folderMatch[1]+"' in parents and trashed = false",key:firebaseConfig.apiKey,pageSize:"1000",fields:"nextPageToken,files(id,name,mimeType)",supportsAllDrives:"true",includeItemsFromAllDrives:"true"});
   if(pageToken)params.set("pageToken",pageToken);
   const response=await fetch("https://www.googleapis.com/drive/v3/files?"+params.toString());
   const data=await response.json();
   if(!response.ok)throw Error(data.error?.message||"Google Drive could not list this folder.");
   files.push(...(data.files||[]));pageToken=data.nextPageToken||"";
  }while(pageToken);
  const byBib=new Map(),duplicates=new Set();
  files.filter(f=>(f.mimeType||"").startsWith("image/")).forEach(file=>{
   const base=String(file.name||"").replace(/\.[^.]+$/,"").trim();
   if(!/^\d+$/.test(base))return;
   if(byBib.has(base)){duplicates.add(base);return;}
   byBib.set(base,"https://drive.google.com/thumbnail?id="+encodeURIComponent(file.id)+"&sz=w800");
  });
  let matched=0;
  players=players.map(p=>{const url=byBib.get(String(p.bib).trim())||"";if(url)matched++;return {...p,photoUrl:url};});
  const saved=await save();
  if(saved===false)throw Error("Photo matches could not be saved to the shared division.");
  render();
  status.textContent=matched+" of "+players.length+" players matched. "+(duplicates.size?"Duplicate photo filenames for bib(s): "+[...duplicates].join(", ")+". ":"")+(matched===players.length?"All photos matched.":"Name each photo with its player's bib number (for example, 122.jpg) and try again.");
  toast("Matched "+matched+" player photos.");
 }catch(err){console.error(err);status.textContent="Photo matching failed: "+err.message;toast("Could not match photos: "+err.message);}
 finally{button.disabled=false;button.textContent="Match photos from Drive";}
}
function parseCSV(text){const rows=[];let row=[],field="",quoted=false;for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'&&quoted&&text[i+1]==='"'){field+='"';i++;}else if(c==='"'){quoted=!quoted;}else if(c===","&&!quoted){row.push(field);field="";}else if((c==="\n"||c==="\r")&&!quoted){if(c==="\r"&&text[i+1]==="\n")i++;row.push(field);if(row.some(x=>x.trim()))rows.push(row);row=[];field="";}else field+=c;}row.push(field);if(row.some(x=>x.trim()))rows.push(row);return rows;}
function importCSV(text){if(currentUser&&!isAdmin)throw Error("Only the league administrator can import or change player data.");const rows=parseCSV(text);if(rows.length<2)throw Error("The CSV does not contain any player rows.");const headers=rows[0].map(x=>x.trim().toLowerCase());const aliases={bib:["bib number"],first:["first name"],last:["last name"],cannot:["day/time cannot practice"],sibling:["attached player","another player that must be placed on same team"],round:["pre-draft round ranking"],rank:["rank"],assessment:["assessment score out of 100"],speed:["speed score out of 100"],age:["age"],height:["height"],seasons:["number of football season played","number of football seasons played"],notes:["notes"]};const ix={};for(const [k,a] of Object.entries(aliases))ix[k]=headers.findIndex(h=>a.includes(h));if(["bib","first","last"].some(k=>ix[k]<0))throw Error("Required headings missing: Bib Number, First Name, Last Name.");const num=v=>v==null||v.trim()===""?null:(Number.isFinite(Number(v))?Number(v):v.trim());const imported=rows.slice(1).map(r=>({bib:(r[ix.bib]||"").trim(),first:(r[ix.first]||"").trim(),last:(r[ix.last]||"").trim(),cannot:(r[ix.cannot]||"").trim(),sibling:(r[ix.sibling]||"").trim(),round:num(r[ix.round]),rank:num(r[ix.rank]),assessment:num(r[ix.assessment]),speed:num(r[ix.speed]),age:num(r[ix.age]),height:(r[ix.height]||"").trim(),seasons:num(r[ix.seasons]),notes:(r[ix.notes]||"").trim()})).filter(p=>p.bib);const seen=new Set();for(const p of imported){if(seen.has(p.bib))throw Error("Duplicate bib number: "+p.bib);seen.add(p.bib);}players=imported;save();render();toast("Imported "+players.length+" players into "+DIVISIONS[division]+".");}
function saveRound1Order(){
 if(!isAdmin){toast('Only the league administrator can change the draft order.');return;}
 if(!teams.length){toast('Register teams before setting the draft order.');return;}
 const entries=[...document.querySelectorAll('[data-team-order]')].map(el=>({id:el.dataset.teamOrder,order:Number(el.value)}));
 const values=entries.map(x=>x.order);
 if(entries.length!==teams.length||values.some(n=>!Number.isInteger(n)||n<1||n>teams.length)||new Set(values).size!==teams.length){toast('Enter each position exactly once, using numbers 1 through '+teams.length+'.');return;}
 settings.round1Order=entries.sort((a,b)=>a.order-b.order).map(x=>x.id);
 save();render();toast('First-round draft order saved.');
}
function switchTab(tab){if(tab==="results"&&(settings.draft||{}).status!=="complete")return;activeTab=tab;document.querySelectorAll(".tab").forEach(b=>b.classList.toggle("active",b.dataset.tab===tab));document.querySelectorAll(".tab-panel").forEach(p=>p.classList.toggle("active",p.id==="tab-"+tab));if(tab==="photos")render();}
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>switchTab(b.dataset.tab)));
$("divisionSelect").value=division;
$("divisionSelect").addEventListener("change",e=>{division=e.target.value;try{localStorage.setItem("ffd-current-division",division);}catch{}playerPracticeFilters.clear();selectedResultTeamId="";load();render();subscribeToDivision();});
function setAuthMessage(message){$("authStatus").textContent=message;}
async function processPickRequest(doc){
 if(!isAdmin||processingPickRequests.has(doc.id))return;
 processingPickRequests.add(doc.id);
 const requestRef=doc.ref;
 try{
  const claimed=await db.runTransaction(async tx=>{
   const snap=await tx.get(requestRef);
   if(!snap.exists)return false;
   const data=snap.data();
   if(data.status==="pending"){
    tx.update(requestRef,{status:"processing",processingAt:firebase.firestore.FieldValue.serverTimestamp(),processingBy:currentUser.uid});
    return true;
   }
   if(data.status==="processing"&&data.processingAt&&Date.now()-data.processingAt.toMillis()>30000){
    tx.update(requestRef,{processingAt:firebase.firestore.FieldValue.serverTimestamp(),processingBy:currentUser.uid});
    return true;
   }
   return false;
  });
  if(!claimed)return;
  const latest=await requestRef.get(),request=latest.data();
  const draft=settings.draft||{},teamId=draft.currentOrder?.[draft.pickIndex];
  const player=players.find(p=>String(p.bib)===String(request.bib));
  if(request.requestedBy!==doc.id||!player||player.team||draft.status!=="active"||teamId!==request.teamId){
   await requestRef.update({status:"rejected",message:!player?"Player not found.":player?.team?"That player has already been assigned.":teamId!==request.teamId?"It is no longer this team's turn.":"The draft is not active.",processedAt:firebase.firestore.FieldValue.serverTimestamp()});
   return;
  }
  const ok=await recordDraftPickByBib(request.bib,{fromRequest:true});
  if(!ok)throw Error("The administrator could not record this pick.");
  await requestRef.update({status:"accepted",message:"Your pick was recorded.",processedAt:firebase.firestore.FieldValue.serverTimestamp()});
  toast("Coach pick recorded: "+player.first+" "+player.last+".");
 }catch(err){
  console.error("Pick request processing failed",err);
  try{await requestRef.update({status:"rejected",message:err.message||"The pick could not be recorded.",processedAt:firebase.firestore.FieldValue.serverTimestamp()});}catch(updateErr){console.error(updateErr);}
 }finally{processingPickRequests.delete(doc.id);}
}
function maybeSubscribeToPickRequests(){
 if(!divisionStateReady||!divisionTeamsReady||!currentUser||!db)return;
 if(unsubscribePickRequests||unsubscribeOwnPickRequest)return;
 subscribeToPickRequests();
}
function subscribeToPickRequests(){
 if(!currentUser||!db)return;
 const root=db.collection("divisions").doc(division);
 if(isAdmin){
  // Listen to all requests so a request interrupted by a browser refresh can be retried.
  unsubscribePickRequests=root.collection("pickRequests").onSnapshot(snapshot=>{
   snapshot.docChanges().forEach(change=>{
    const status=change.doc.data().status;
    if((status==="pending"||status==="processing")&&(change.type==="added"||change.type==="modified"))processPickRequest(change.doc);
   });
  },err=>{console.error(err);toast("Could not monitor coach pick requests: "+err.message);});
 }else{
  const requestRef=root.collection("pickRequests").doc(currentUser.uid);
  unsubscribeOwnPickRequest=requestRef.onSnapshot(snapshot=>{
   currentPickRequest=snapshot.exists?snapshot.data():null;
   if(currentPickRequest?.status==="accepted")toast(currentPickRequest.message||"Your pick was recorded.");
   if(currentPickRequest?.status==="rejected")toast(currentPickRequest.message||"Your pick request was declined.");
   render();
  },err=>{console.error(err);});
 }
}
function subscribeToDivision(){
 if(unsubscribeDivision){unsubscribeDivision();unsubscribeDivision=null;}
 if(unsubscribePickRequests){unsubscribePickRequests();unsubscribePickRequests=null;}
 if(unsubscribeOwnPickRequest){unsubscribeOwnPickRequest();unsubscribeOwnPickRequest=null;}
 currentPickRequest=null;
 divisionStateReady=false;divisionTeamsReady=false;hasReceivedInitialDivisionSnapshot=false;lastSeenPickAnnouncementId=null;
 if(!currentUser||!db)return;
 subscribeToTeams();
 $("connectionStatus").textContent="Connecting · "+DIVISIONS[division];
 unsubscribeDivision=db.collection("divisions").doc(division).collection("state").doc("current").onSnapshot(snapshot=>{
  if(snapshot.exists){
   const data=snapshot.data();
   remoteApplying=true;
   players=Array.isArray(data.players)?data.players:[];

   settings=data.settings||{};
   const pickAnnouncement=settings.draft?.lastPickAnnouncement;
   if(hasReceivedInitialDivisionSnapshot&&pickAnnouncement?.id&&pickAnnouncement.id!==lastSeenPickAnnouncementId)showPickAnnouncement(pickAnnouncement);
   lastSeenPickAnnouncementId=pickAnnouncement?.id||null;
   hasReceivedInitialDivisionSnapshot=true;
   remoteApplying=false;
   divisionStateReady=true;maybeSubscribeToPickRequests();
   render();
   $("connectionStatus").textContent="Live · "+DIVISIONS[division];
   setAuthMessage(isAdmin?"Signed in as league administrator.":(myTeamId()?"Signed in · "+(teams.find(t=>t.id===myTeamId())?.name||"your team")+" coach.":"Signed in · viewing shared league data."));
  }else{
   divisionStateReady=true;maybeSubscribeToPickRequests();
   $("connectionStatus").textContent=isAdmin?"Connected · awaiting first upload":"Connected · no shared division data yet";
  }
 },err=>{console.error(err);$("connectionStatus").textContent="Database read error";setAuthMessage("Could not read this division: "+err.message);});
}
async function handleAuth(user){
 currentUser=user||null;isAdmin=false;
 if(!user){
  if(unsubscribeDivision){unsubscribeDivision();unsubscribeDivision=null;}if(unsubscribeTeams){unsubscribeTeams();unsubscribeTeams=null;}if(unsubscribePickRequests){unsubscribePickRequests();unsubscribePickRequests=null;}if(unsubscribeOwnPickRequest){unsubscribeOwnPickRequest();unsubscribeOwnPickRequest=null;}currentPickRequest=null;
  localStorage.removeItem("ffd-preview-"+division);
  players=[...sample];teams=[];settings={};render();
  $("authForm").hidden=false;$("signOut").hidden=true;$("authHeading").textContent="Sign in to the draft manager";
  setAuthMessage("Sign in with your league account to load shared draft information.");
  $("connectionStatus").textContent="Not signed in";
  return;
 }
 localStorage.removeItem("ffd-preview-"+division);
 players=[];teams=[];settings={};render();
 $("authForm").hidden=true;$("signOut").hidden=false;$("authHeading").textContent="Signed in · "+(user.email||"league account");
 try{
  const adminDoc=await db.collection("admins").doc(user.uid).get();
  isAdmin=adminDoc.exists&&adminDoc.data().active===true;
  setAuthMessage(isAdmin?"Administrator access confirmed. You can manage players and the division.":"Signed in · you can register or join a team; player data is read-only.");
  $("connectionStatus").textContent=isAdmin?"Administrator · connecting":"Read-only · connecting";
  subscribeToDivision();
 }catch(err){setAuthMessage("Could not verify administrator access: "+err.message);}
}
$("authForm").addEventListener("submit",async e=>{
 e.preventDefault();$("authSubmit").disabled=true;
 try{await auth.signInWithEmailAndPassword($("authEmail").value.trim(),$("authPassword").value);}
 catch(err){setAuthMessage("Sign-in failed: "+err.message);}
 finally{$("authSubmit").disabled=false;}
});
$("signOut").addEventListener("click",()=>auth.signOut());
try{
 firebase.initializeApp(firebaseConfig);auth=firebase.auth();db=firebase.firestore();
 auth.onAuthStateChanged(handleAuth);
}catch(err){console.error(err);$("connectionStatus").textContent="Firebase initialization error";setAuthMessage(err.message);}
$("playerSearch").addEventListener("input",render);
["playerTeamFilter","playerStatusFilter","playerRoundFilter"].forEach(id=>$(id).addEventListener("change",render));
$("playerPracticeOptions").addEventListener("change",e=>{const cb=e.target.closest("input[data-practice-value]");if(!cb)return;const value=cb.dataset.practiceValue;if(cb.checked)playerPracticeFilters.add(value);else playerPracticeFilters.delete(value);render();});
$("clearPlayerFilters").addEventListener("click",()=>{ $("playerSearch").value="";$("playerTeamFilter").value="";$("playerStatusFilter").value="all";$("playerRoundFilter").value="";playerPracticeFilters.clear();render();});
$("toggleIndividualRoundScores").addEventListener("click",()=>{showIndividualRoundScores=!showIndividualRoundScores;renderTeamScores();});
$("draftResultsRows").addEventListener("click",e=>{const b=e.target.closest("[data-result-team]");if(!b)return;selectedResultTeamId=b.dataset.resultTeam;renderDraftResults();});
$("downloadDraftResults").addEventListener("click",downloadDraftResultsCSV);
$("playerColumnOptions").addEventListener("change",e=>{const input=e.target.closest("input[data-column-key]");if(!input||input.disabled)return;const key=input.dataset.columnKey;if(input.checked)hiddenPlayerColumns.delete(key);else hiddenPlayerColumns.add(key);try{localStorage.setItem("ffd-hidden-player-columns-"+division,JSON.stringify([...hiddenPlayerColumns]));}catch{}render();});
$("playerHead").addEventListener("click",e=>{const b=e.target.closest("[data-sort]");if(!b)return;const k=b.dataset.sort;if(playerSortKey===k)playerSortDirection=playerSortDirection==="asc"?"desc":"asc";else{playerSortKey=k;playerSortDirection=k==="assessment"?"desc":"asc";}render();});

$("playerRows").addEventListener("click",e=>{const draftButton=e.target.closest("button[data-draft-bib]");if(draftButton){e.stopPropagation();if(!draftButton.disabled)recordDraftPickByBib(draftButton.dataset.draftBib);return;}const tr=e.target.closest("tr[data-bib]");if(tr)showPlayer(tr.dataset.bib);});
$("photoGrid").addEventListener("click",e=>{const c=e.target.closest("[data-bib]");if(c)showPlayer(c.dataset.bib);});
$("closeDialog").addEventListener("click",()=>$("playerDialog").close());
$("saveExtraPicks").addEventListener("click",saveExtraPickSetup);
$("extraPickDialog").addEventListener("cancel",e=>e.preventDefault());
$("csvFile").addEventListener("change",async e=>{const f=e.target.files?.[0];if(!f)return;try{importCSV(await f.text());}catch(err){toast(err.message);}e.target.value="";});
$("sheetUrl").addEventListener("change",e=>{settings.sheetUrl=e.target.value.trim();save();});
$("photoFolderUrl").addEventListener("change",e=>{settings.photoFolderUrl=e.target.value.trim();save();});
$("resetSheetUrl").addEventListener("click",async()=>{
 if(!isAdmin||!currentUser||!db){toast("Only the league administrator can clear player data.");return;}
 if(!confirm("Clear all imported player data for "+DIVISIONS[division]+"? This removes the player list, matched photo links, pre-draft assignments, and draft history. Team registrations and the saved first-round team order will remain."))return;
 const oldPlayers=players,oldSettings=JSON.parse(JSON.stringify(settings));
 players=[];settings={...settings,sheetUrl:""};delete settings.draft;$("sheetUrl").value="";$("csvFile").value="";
 const saved=await save();
 if(saved===false){players=oldPlayers;settings=oldSettings;render();toast("Player data could not be cleared. The previous data was restored.");return;}
 render();toast("Imported player data cleared. Teams and first-round order were preserved.");
});
$("resetPhotoFolderUrl").addEventListener("click",async()=>{
 if(!isAdmin||!currentUser||!db){toast("Only the league administrator can clear player photos.");return;}
 if(!confirm("Remove all matched photo links for "+DIVISIONS[division]+" and clear the Google Drive folder link? This will not delete the original photos from Google Drive."))return;
 const oldPlayers=players,oldSettings=JSON.parse(JSON.stringify(settings));
 players=players.map(p=>{const copy={...p};delete copy.photoUrl;return copy;});
 settings={...settings,photoFolderUrl:""};
 $("photoFolderUrl").value="";
 const saved=await save();
 if(saved===false){players=oldPlayers;settings=oldSettings;render();toast("Photo links could not be cleared. The previous data was restored.");return;}
 const status=$("photoMatchStatus");if(status)status.textContent="No player photos are currently matched.";
 render();toast("Matched player photos and folder link cleared. Original Drive files were not deleted.");
});
$("matchPhotosButton").addEventListener("click",matchPhotosFromDrive);

$("resetDemo").addEventListener("click",resetDemo);
$("undoDraftPick").addEventListener("click",undoLastDraftPick);
$("setNextTeam").addEventListener("click",makeCurrentDraftTeam);
$("skipCurrentTeam").addEventListener("click",skipCurrentDraftTeam);
$("grantExtraPick").addEventListener("click",grantExtraDraftPick);
load();render();