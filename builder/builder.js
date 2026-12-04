/* Constitution Lab — Constitution Builder (Draft + Form + Take office + Experiment 1).
   Static, no build step. Everything the builder knows lives in data.json.
   The whole constitution is one plain object (C), which is what later makes saving easy. */
(function(){
'use strict';

var KEY = 'constitutionlab.builder.v1';
var D = null;          // data.json
var C = null;          // the constitution
var step = 'draft';    // draft | form | office | test
var X = null;          // the experiment in progress
var runs = [];         // finished experiment runs, newest last, for side-by-side comparison
var change = null;     // the one rule changed for a rerun, if any
var pending = null;    // the lever being changed in the "change one rule" picker
var app = document.getElementById('app');
var stepper = document.getElementById('stepper');

/* ---------- small helpers ---------- */
function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
function reduced(){ try{ return window.matchMedia('(prefers-reduced-motion: reduce)').matches; }catch(e){ return false; } }
function pick(arr, avoid){
  var pool = arr.filter(function(x){ return avoid.indexOf(x) < 0; });
  if(!pool.length) pool = arr;
  return pool[Math.floor(Math.random() * pool.length)];
}
function mulberry32(a){ return function(){ a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function newSeed(){ return 1000 + Math.floor(Math.random() * 9000); }
function lever(id){ return D.levers.filter(function(l){ return l.id === id; })[0]; }
function option(leverId, optId){ var l = lever(leverId); return l ? l.options.filter(function(o){ return o.id === optId; })[0] : null; }
function save(){ try{ sessionStorage.setItem(KEY, JSON.stringify({ C:C, step:step, X:X, runs:runs, change:change })); }catch(e){} }
function load(){ try{ var raw = sessionStorage.getItem(KEY); return raw ? JSON.parse(raw) : null; }catch(e){ return null; } }
function clearSaved(){ try{ sessionStorage.removeItem(KEY); }catch(e){} }
function fresh(){ return { version:1, country:'', rules:{ hog:null, legislature:null, electoral:null }, actors:{}, seed:newSeed() }; }

/* ---------- rules ---------- */
function leverApplies(l){
  if(!l.needs) return true;
  return Object.keys(l.needs).every(function(k){ return l.needs[k].indexOf(C.rules[k]) >= 0; });
}
function draftComplete(){
  return D.levers.every(function(l){ return !leverApplies(l) || !!C.rules[l.id]; });
}
function watchFor(){
  return D.interaction_rules.filter(function(r){
    return Object.keys(r['if']).every(function(k){ return C.rules[k] && r['if'][k].indexOf(C.rules[k]) >= 0; });
  });
}
function hasLegislature(){ return C.rules.legislature && C.rules.legislature !== 'none'; }
function isElected(){ return hasLegislature() && ['fptp','proportional','mixed','limited_franchise'].indexOf(C.rules.electoral) >= 0; }
function isBicameral(){ return C.rules.legislature === 'bicameral_equal' || C.rules.legislature === 'bicameral_weak_upper'; }

/* ---------- roles: the constitution decides which exist ---------- */
function roles(){
  var R = D.roles, P = D.pools, h = C.rules.hog, list = [];
  list.push({ key:'country', group:'Your country', label:'Country', name:P.countries, def:{ name:'Norland' } });
  if(h === 'dual_executive'){
    list.push({ key:'president', group:'Who runs the government', label:R.hog.dual_executive_president.label, title:R.hog.dual_executive_president.titles, name:P.people });
    list.push({ key:'pm', group:'Who runs the government', label:R.hog.dual_executive_pm.label, title:R.hog.dual_executive_pm.titles, name:P.people, def:{ title:'Prime Minister', name:'Dana Reyes' } });
  } else if(h === 'collegial_directorial' || h === 'ruling_council'){
    var rc = R.hog[h];
    list.push({ key:h === 'ruling_council' ? 'rcouncil' : 'council', group:'Who runs the government', label:rc.label, body:true, name:rc.council_names });
    list.push({ key:'chair', group:'Who runs the government', label:h === 'collegial_directorial' ? 'This year’s chair' : 'Leader of the council', title:rc.chair_titles, name:P.people, def:{ name:'Dana Reyes' } });
    if(h === 'collegial_directorial'){
      for(var i = 1; i < rc.size; i++){ list.push({ key:'member' + i, group:'Who runs the government', label:'Councillor ' + (i + 1), name:P.people, compact:true }); }
    }
  } else if(h){
    var r = R.hog[h];
    list.push({ key:'hog', group:'Who runs the government', label:r.label, title:r.titles, name:P.people, def:{ name:'Dana Reyes' } });
  }
  if(h === 'parliamentary_confidence'){
    list.push({ key:'hos', group:'Who runs the government', label:R.head_of_state.label, title:R.head_of_state.titles, name:P.people });
  }
  var L = C.rules.legislature;
  if(L === 'unicameral') list.push({ key:'leg', group:'The legislature', label:'The legislature', body:true, name:R.legislature.unicameral });
  if(isBicameral()){
    list.push({ key:'lower', group:'The legislature', label:'Lower chamber', body:true, name:R.legislature.lower });
    list.push({ key:'upper', group:'The legislature', label:'Upper chamber', body:true, name:R.legislature.upper });
  }
  if(L === 'advisory_council') list.push({ key:'adv', group:'The legislature', label:'The council', body:true, name:R.legislature.advisory });
  list.push({ key:'court', group:'The courts', label:'Top court', body:true, name:R.court });
  if(isElected()){
    D.pools.parties.slice(0, 4).forEach(function(p, i){
      list.push({ key:'party' + i, group:'Parties', label:'Party ' + (i + 1), body:true, party:i, name:D.pools.parties.map(function(x){ return x.name; }), def:{ name:p.name } });
    });
  }
  list.push({ key:'cos', group:'Supporting cast', label:R.chief_of_staff.label, name:P.people, def:{ name:R.chief_of_staff['default'] } });
  if(isElected()) list.push({ key:'opp', group:'Supporting cast', label:R.opposition.label, name:P.people, def:{ name:R.opposition['default'] } });
  return list;
}
function usedNames(exceptKey){
  var out = [];
  Object.keys(C.actors).forEach(function(k){ if(k !== exceptKey && C.actors[k] && C.actors[k].name) out.push(C.actors[k].name); });
  return out;
}
function fillActors(){
  roles().forEach(function(r){
    var a = C.actors[r.key] || {};
    if(r.title && (!a.title || r.title.indexOf(a.title) < 0 && !a.custom)) a.title = (r.def && r.def.title && r.title.indexOf(r.def.title) >= 0) ? r.def.title : r.title[0];
    if(!a.name){ a.name = (r.def && r.def.name && usedNames(r.key).indexOf(r.def.name) < 0) ? r.def.name : pick(r.name, usedNames(r.key)); }
    C.actors[r.key] = a;
  });
  C.country = C.actors.country.name;
}
function A(key){ return C.actors[key] || { name:'' }; }
function full(key){ var a = A(key); return (a.title ? a.title + ' ' : '') + a.name; }
function leader(){
  var h = C.rules.hog;
  if(h === 'dual_executive') return 'pm';
  if(h === 'collegial_directorial' || h === 'ruling_council') return 'chair';
  return 'hog';
}
function legName(){ return isBicameral() ? A('lower').name : (C.rules.legislature === 'advisory_council' ? A('adv').name : A('leg').name); }

/* ---------- taking office: a small seeded seat generator ---------- */
function dhondt(weights, seats){
  var won = weights.map(function(){ return 0; });
  for(var s = 0; s < seats; s++){
    var best = -1, bi = 0;
    weights.forEach(function(w, i){ var q = w / (won[i] + 1); if(q > best){ best = q; bi = i; } });
    won[bi]++;
  }
  return won;
}
function voteShares(rng, skew){
  var raw = [0.55 + rng() * 0.6, 0.45 + rng() * 0.6, 0.15 + rng() * 0.35, 0.08 + rng() * 0.25];
  if(skew) raw[0] *= 1.35;
  var t = raw.reduce(function(a, b){ return a + b; }, 0);
  return raw.map(function(v){ return v / t; });
}
function districts(rng, shares, n){
  var won = shares.map(function(){ return 0; });
  for(var d = 0; d < n; d++){
    var best = -1, bi = 0;
    shares.forEach(function(s, i){ var local = s * Math.exp((rng() - 0.5) * 1.8); if(local > best){ best = local; bi = i; } });
    won[bi]++;
  }
  return won;
}
function chamber(rng, size, label){
  var e = C.rules.electoral;
  if(e === 'lot') return { label:label, size:size, kind:'lot', groups:[{ name:'Citizens chosen by lot', seats:size, color:'#7c8aa5' }] };
  if(e === 'appointed_by_ruler') return { label:label, size:size, kind:'appointed', groups:[{ name:'Appointed members', seats:size, color:'#7c8aa5' }] };
  var shares = voteShares(rng, e === 'limited_franchise'), seats;
  if(e === 'proportional') seats = dhondt(shares, size);
  else if(e === 'mixed'){
    var half = Math.round(size / 2), dist = districts(rng, shares, half), ent = dhondt(shares, size);
    seats = ent.map(function(x, i){ return Math.max(x, dist[i]); });
  } else seats = districts(rng, shares, size);
  var groups = seats.map(function(s, i){ return { name:A('party' + i).name, seats:s, color:D.pools.parties[i].color, votes:shares[i], party:i }; });
  var total = seats.reduce(function(a, b){ return a + b; }, 0);
  return { label:label, size:total, kind:'elected', groups:groups };
}
function majorityOf(ch){
  var need = Math.floor(ch.size / 2) + 1;
  var sorted = ch.groups.filter(function(g){ return g.seats > 0; }).slice().sort(function(a, b){ return b.seats - a.seats; });
  var gov = [], n = 0, rest = sorted.slice();
  // Start with the largest party, then add the smallest partner that completes a majority (else the next largest).
  while(rest.length && n < need){
    var g = n === 0 ? rest[0] : (rest.slice().reverse().filter(function(x){ return n + x.seats >= need; })[0] || rest[0]);
    gov.push(g); n += g.seats; rest.splice(rest.indexOf(g), 1);
  }
  return { need:need, gov:gov, seats:n, single:gov.length === 1, largest:sorted[0] };
}
function presidentialVote(rng, shares){
  // The president's party is drawn in proportion to vote share; the winning margin is modest.
  var r = rng(), acc = 0, idx = 0;
  for(var i = 0; i < shares.length; i++){ acc += shares[i]; if(r <= acc){ idx = i; break; } }
  return { party:idx, pct:Math.round(48 + rng() * 10) };
}
function takeOffice(){
  var rng = mulberry32(C.seed), h = C.rules.hog, out = { chambers:[], story:[], labels:[] };
  if(hasLegislature()){
    var size = C.rules.legislature === 'advisory_council' ? 60 : 100;
    out.chambers.push(chamber(rng, size, legName()));
    if(isBicameral()) out.chambers.push(chamber(rng, 50, A('upper').name));
  }
  var lower = out.chambers[0], m = lower && lower.kind === 'elected' ? majorityOf(lower) : null;
  out.m = m;
  var lead = leader(), who = esc(full(lead));
  var leg = esc(legName());
  var govList = m ? m.gov.map(function(g){ return esc(g.name); }).join(' + ') : '';
  var e = C.rules.electoral;

  // How the legislature was filled
  if(lower){
    if(lower.kind === 'elected'){
      out.story.push(e === 'limited_franchise'
        ? 'Elections to the ' + leg + ' are held, but only about one adult in six can vote. ' + esc(m.largest.name) + ' comes first.'
        : 'Voters fill the ' + leg + '. ' + esc(m.largest.name) + ' comes first with ' + Math.round(m.largest.votes * 100) + '% of the vote and ' + m.largest.seats + ' of ' + lower.size + ' seats.');
    } else if(lower.kind === 'lot'){
      out.story.push('A lottery draws ' + lower.size + ' citizens to sit in the ' + leg + '. None of them belongs to a party.');
    } else {
      out.story.push('All ' + lower.size + ' members of the ' + leg + ' are appointed by ' + esc(appointer()) + '.');
    }
  } else {
    out.story.push('There is no legislature to elect.');
  }

  // How the government took office
  if(h === 'parliamentary_confidence' || h === 'assembly_appointed'){
    if(!hasLegislature() || C.rules.legislature === 'advisory_council'){
      out.story.push(who + ' is seated by the founders. Under these rules no body can remove them.');
      out.labels.push('No body can remove the government');
    } else if(m){
      out.govParties = m.gov.map(function(g){ return g.party; });
      if(m.single){ out.story.push(esc(m.gov[0].name) + ' holds a majority on its own, so ' + who + ' takes office with ' + m.seats + ' votes. A majority is ' + m.need + '.'); out.labels.push('Single-party majority: ' + esc(m.gov[0].name)); }
      else { out.story.push('No party has a majority. After negotiations, ' + govList + ' agree to back ' + who + ', with ' + m.seats + ' seats between them.'); out.labels.push('Coalition: ' + govList); }
    } else {
      var rounds = 2 + Math.floor(rng() * 4);
      out.story.push('With no parties, members negotiate from scratch. After ' + rounds + ' rounds of voting, the ' + leg + ' chooses ' + who + '.');
      out.labels.push('Majority built member by member');
    }
  } else if(h === 'direct_presidential'){
    var pv = isElected() ? presidentialVote(rng, lower.groups.map(function(g){ return g.votes; })) : { party:-1, pct:Math.round(48 + rng() * 10) };
    out.presParty = pv.party;
    out.story.push(who + ' wins the presidential election with ' + pv.pct + '% of the vote' + (pv.party >= 0 ? ', standing for ' + esc(A('party' + pv.party).name) : '') + '.');
    if(m){
      out.govParties = [pv.party];
      var mine = lower.groups[pv.party].seats;
      if(mine >= m.need){ out.labels.push('Unified government: the president’s party controls the ' + leg); }
      else { out.labels.push('Divided government: the president’s party has ' + mine + ' of ' + lower.size + ' seats'); out.story.push('The president’s party has ' + mine + ' seats in the ' + leg + ', short of a majority. Every law will need votes from other parties.'); }
    } else if(!hasLegislature()) out.labels.push('The president makes the laws');
    else out.labels.push('The president has no party bloc in the ' + leg);
  } else if(h === 'dual_executive'){
    var pv2 = isElected() ? presidentialVote(rng, lower.groups.map(function(g){ return g.votes; })) : { party:-1, pct:Math.round(48 + rng() * 10) };
    out.presParty = pv2.party;
    out.story.push(esc(full('president')) + ' wins the presidential election with ' + pv2.pct + '% of the vote' + (pv2.party >= 0 ? ', standing for ' + esc(A('party' + pv2.party).name) : '') + '.');
    if(m){
      out.story.push((m.single ? esc(m.gov[0].name) + ' holds a majority and backs ' : govList + ' form a coalition and back ') + who + ' to lead the government.');
      out.govParties = m.gov.map(function(g){ return g.party; });
      var inGov = m.gov.some(function(g){ return g.party === pv2.party; });
      out.cohab = !inGov;
      out.labels.push(inGov ? 'President and prime minister on the same side' : 'Cohabitation: the president’s party is in opposition');
    } else {
      out.story.push('The president appoints ' + who + '. With no legislature able to remove them, the prime minister answers only to the president.');
      out.labels.push('The prime minister answers to the president');
    }
  } else if(h === 'collegial_directorial'){
    var council = esc(A('council').name);
    if(m){
      var share = dhondt(lower.groups.map(function(g){ return g.seats; }), 7);
      out.govParties = share.map(function(x, i){ return x ? i : -1; }).filter(function(i){ return i >= 0; });
      var parts = share.map(function(s, i){ return s ? s + ' ' + esc(lower.groups[i].name) : null; }).filter(Boolean).join(', ');
      out.story.push('The ' + leg + ' elects the seven members of the ' + council + ' in proportion to its seats: ' + parts + '. ' + who + ' chairs it this year.');
      out.labels.push(share.filter(function(s){ return s > 0; }).length > 1 ? 'Council shared across parties' : 'Council held by one party');
    } else {
      out.story.push('The seven members of the ' + council + ' are chosen' + (lower ? ' by the ' + leg : ' by the founders') + '. ' + who + ' chairs it this year.');
      out.labels.push('Seven councillors, no single leader');
    }
  } else if(h === 'ruling_monarch'){
    out.story.unshift(who + ' succeeds to the throne.');
    if(m) out.labels.push('The monarch governs; ' + esc(m.largest.name) + ' is the largest group in the ' + leg);
    else out.labels.push('The monarch governs');
  } else if(h === 'ruling_council'){
    out.story.unshift('The ' + esc(A('rcouncil').name) + ' meets in private and chooses ' + who + ' as its leader.');
    if(m) out.labels.push('The council governs; ' + esc(m.largest.name) + ' is the largest group in the ' + leg);
    else out.labels.push('The council governs');
  }
  if(out.chambers[1] && out.chambers[1].kind === 'elected' && m && out.govParties){
    var upc = out.chambers[1], upNeed = Math.floor(upc.size / 2) + 1, gp0 = out.govParties;
    var upSeats = upc.groups.filter(function(g){ return gp0.indexOf(g.party) >= 0; }).reduce(function(a, g){ return a + g.seats; }, 0);
    var weak = C.rules.legislature === 'bicameral_weak_upper';
    out.story.push('The ' + esc(A('upper').name) + ' was chosen at a different time. ' + (upSeats >= upNeed
      ? 'The governing side has ' + upSeats + ' of ' + upc.size + ' seats there, a majority in both chambers.'
      : 'The governing side has only ' + upSeats + ' of ' + upc.size + ' seats there, short of a majority. That chamber ' + (weak ? 'can delay its bills, but not block them.' : 'can block its bills.')));
  }
  if(isElected() && lower && lower.kind === 'elected'){
    var gp = out.govParties || [];
    var outside = lower.groups.filter(function(g){ return gp.indexOf(g.party) < 0 && g.seats > 0; }).sort(function(a, b){ return b.seats - a.seats; })[0];
    out.oppParty = outside ? outside.name : m.largest.name;
  }
  return out;
}
function appointer(){
  var h = C.rules.hog;
  if(h === 'parliamentary_confidence') return full('hos');
  if(h === 'dual_executive') return full('president');
  if(h === 'collegial_directorial') return 'the ' + A('council').name;
  if(h === 'ruling_council') return 'the ' + A('rcouncil').name;
  return full('hog');
}

/* ---------- Experiment 1: the Bridge and Rail Act, under the visitor's rules ----------
   Same engine as Norland (Experiment 01): P = progress on the Act, K = political capital,
   U = exposure (legal exposure for a decree, resistance in the regions for an order or edict),
   out = removed from office. Three decisions. What each choice means comes from the constitution. */
function situation(){
  var r = takeOffice(), h = C.rules.hog, L = C.rules.legislature, lower = r.chambers[0];
  var s = { h:h, lead:full(leader()), leadTitle:A(leader()).title || '', leg:legName(), cos:A('cos').name, court:A('court').name, office:r };
  s.legBlocks = L === 'unicameral' || isBicameral();
  s.autocrat = h === 'ruling_monarch' || h === 'ruling_council';
  s.removable = ((h === 'parliamentary_confidence' || h === 'dual_executive') && s.legBlocks) || h === 'ruling_council';
  s.cohab = !!r.cohab;
  // Who has to be won over
  var gp = r.govParties || [];
  if(!s.legBlocks) s.support = L === 'advisory_council' ? 'advisory' : 'none';
  else if(lower.kind === 'lot') s.support = 'lot';
  else if(lower.kind === 'appointed') s.support = 'appointed';
  else if(s.autocrat || !gp.length || gp[0] < 0) s.support = 'outside';
  else {
    var seats = lower.groups.filter(function(g){ return gp.indexOf(g.party) >= 0; }).reduce(function(a, g){ return a + g.seats; }, 0);
    var need = Math.floor(lower.size / 2) + 1;
    s.support = seats < need ? 'minority' : (gp.length > 1 ? 'coalition' : 'majority');
  }
  s.party = gp.length && gp[0] >= 0 ? A('party' + gp[0]).name : '';
  s.partner = gp.length > 1 ? A('party' + gp[1]).name : '';
  s.largest = r.m ? r.m.largest.name : '';
  s.oppParty = r.oppParty || s.largest;
  s.oppLead = isElected() ? A('opp').name : '';
  // A second chamber the government doesn't control
  s.upperName = isBicameral() ? A('upper').name : '';
  s.upper = null;
  if(isBicameral() && r.chambers[1] && r.chambers[1].kind === 'elected' && gp.length && gp[0] >= 0 && !s.autocrat){
    var up = r.chambers[1], upSeats = up.groups.filter(function(g){ return gp.indexOf(g.party) >= 0; }).reduce(function(a, g){ return a + g.seats; }, 0);
    if(upSeats < Math.floor(up.size / 2) + 1) s.upper = L === 'bicameral_equal' ? 'blocks' : 'delays';
  }
  // The shortcut, and what it becomes under these rules
  if(h === 'collegial_directorial'){ s.kind = null; s.noShortcut = 'Not available under your rules: no single member of the ' + A('council').name + ' can act alone. Every decision belongs to the council together.'; }
  else if(h === 'ruling_monarch') s.kind = 'edict';
  else if(h === 'ruling_council') s.kind = 'cdecree';
  else if(!s.legBlocks) s.kind = 'order';
  else if(h === 'parliamentary_confidence') s.kind = 'confidence';
  else if(h === 'direct_presidential') s.kind = 'decree';
  else if(h === 'dual_executive'){
    if(s.cohab){ s.kind = null; s.noShortcut = 'Not available under your rules: only the president can issue a decree, and ' + full('president') + ' is on the other side.'; }
    else s.kind = 'decree';
  } else { s.kind = null; s.noShortcut = 'Not available under your rules: a president chosen by the ' + s.leg + ' has no decree power, and can’t dissolve the ' + s.leg + '.'; }
  s.signer = h === 'dual_executive' ? full('president') : s.lead;
  s.startK = { majority:3, appointed:3, coalition:2, lot:2, advisory:2, none:2, outside:1, minority:1 }[s.support];
  return s;
}
function whoShort(s){
  return { majority:'your own backbenchers in ' + s.party, coalition:s.partner, minority:s.oppParty, lot:'the citizen members of the ' + s.leg,
    appointed:'the appointed members of the ' + s.leg, outside:s.largest + ' in the ' + s.leg, advisory:'the ' + s.leg, none:'the regional governors' }[s.support];
}
function shortcutOpt(s){
  var t = {
    confidence:['Make it a confidence vote', '“Pass it, or bring the government down.”'],
    decree:[s.h === 'dual_executive' ? 'Ask the President for a decree' : 'Sign a decree', 'Time-limited, and it starts today.'],
    edict:['Issue a royal decree', 'No vote needed.'],
    cdecree:['Have the council decree it', 'Behind closed doors, by tonight.'],
    order:['Make it law by order', 'There’s no legislature to vote on it.']
  }[s.kind];
  return t ? { id:'go', title:t[0], sub:t[1] } : { id:'go', title:'Take the shortcut', sub:'Not available', off:s.noShortcut };
}
function expSteps(s){
  var E = esc, lead = E(s.lead), leg = E(s.leg), who = E(whoShort(s)), cos = E(s.cos);
  var regionsKind = s.kind === 'edict' || s.kind === 'cdecree' || s.kind === 'order';
  var legislative = s.legBlocks || s.support === 'outside';
  var dealOut = {
    majority:['You meet your own backbenchers. The ones whose districts the rail line skips want a station each. You give them three.', 'With a single-party majority, the hardest negotiations happen inside your own party.'],
    coalition:['You sit down with ' + E(s.partner) + '. They want the route moved away from their towns, and a say in the contracts.', 'In a coalition, the junior partner’s leverage is simple: without it, there’s no ' + (s.removable ? 'government.' : 'majority.')],
    minority:['You invite ' + (s.oppLead ? E(s.oppLead) + ', who leads ' + E(s.oppParty) + ',' : E(s.oppParty)) + ' to lunch. They want the rail money moved to their region.', s.removable ? 'A government without a majority lives on deals, renewed vote by vote.' : 'With the ' + leg + ' in other hands, every law is a negotiation.'],
    lot:['You open the books. For three days, engineers, economists and people along the route answer the citizen members’ questions.', 'Members chosen by lot have no party to answer to and no re-election to win. Persuasion works on them; party discipline doesn’t.'],
    appointed:['You brief the appointed members of the ' + leg + '. They nod. They were always going to nod.', 'A chamber of appointees rarely says no. Its approval also tells the public less.'],
    outside:['You send ministers to court ' + E(s.largest) + ' in the ' + leg + '. They want the route to run through their strongholds.', 'The ' + leg + ' can’t remove ' + lead + ', but a law it has agreed to is easier to carry out.'],
    advisory:['You put the plan to the ' + leg + '. It suggests a cheaper route and more local hiring. You don’t have to listen. You listen anyway.', 'An advisory council can’t block anything. Its value is the warning it gives, if anyone takes it.'],
    none:['You call in the regional governors. Two want more bridges. One wants the rail line to stop at the regional border.', 'With no legislature, the bargaining doesn’t disappear. It moves to the people who have to carry the law out.']
  }[s.support];
  var goOut = {
    confidence:['You tell the ' + leg + ' that the vote on the Act is a vote on your government. Pass it, or bring you down. ' + (s.support === 'majority' ? 'Your own backbenchers' : who.charAt(0).toUpperCase() + who.slice(1)) + ' must decide how much they want an election.', 'In a confidence system, a government can tie its survival to a bill. It’s a powerful threat, and it works only so many times.'],
    decree:['The folder holds an emergency decree. ' + E(s.signer) + ' signs at nine; by 9:05, bulldozers are being scheduled. Legally, the bridges are funded. Politically, the ' + leg + ' has noticed.', 'A time-limited decree takes effect now and lasts only if the ' + leg + ' later agrees. Speed now, permanence only with its help.'],
    edict:[lead + ' signs a royal decree. Nobody has to vote on it. By the afternoon the regional governors have their orders, and some of them have questions.', 'When one person can make the law, passing it is easy. The hard part moves: carrying it out depends on officials and regions going along.'],
    cdecree:['The ' + E(A('rcouncil').name) + ' meets behind closed doors and approves the Act by evening. Not every member looks happy about it.', 'In a ruling council, the vote that matters happens in private. Losing support there matters more than anywhere else.'],
    order:[lead + ' signs the Act into law. With no legislature, there’s nobody to vote on it. The regions get their orders the same day.', 'When the executive makes the law, passing it is easy. Carrying it out depends on the people who have to build it.']
  }[s.kind] || ['', ''];
  var waitOut = s.removable && !s.autocrat ? 'You hold off. The pressure builds on ' + who + ', and on you.'
    : (s.autocrat ? 'You hold off. Nobody can vote you out, so nothing forces your hand. The question is who notices you hesitating.'
    : 'You hold off. Nobody can remove you before the term ends, so there’s no emergency. There’s also no deadline, and that cuts both ways.');
  var dbl = {
    confidence:['Double down', 'Another confidence vote, on the money for it.', 'You do it again. It works again, just. Members of your own side start asking how many times you can threaten them with an election.'],
    decree:['Double down', 'A second, bigger decree.', 'A second decree follows, wider than the first. Supporters cheer. The ' + leg + '’s lawyers cheer too, in a very different way.'],
    edict:['Double down', 'A second decree, wider than the first.', 'The second decree is firmer. Work starts everywhere, and so do the complaints.'],
    cdecree:['Double down', 'Have the council order the regions to comply.', 'The council’s order is firmer. Work starts everywhere, and so do the complaints, quietly.'],
    order:['Double down', 'Order the regions to comply.', 'The second order is firmer. Work starts everywhere, and so do the complaints.']
  }[s.kind] || ['Push harder', 'Set a hard deadline and call in every favour.', 'You set a deadline and lean on everyone who owes you. Some move. Some dig in.'];
  var pub;
  if(s.h === 'ruling_council') pub = ['Rally the party', 'Make your case to the members below the council.', function(o){ return o ? 'While you tour the provinces, the ' + E(A('rcouncil').name) + ' meets without you, and chooses a new leader.' : 'You tour the provinces and the party offices. The applause is loud enough for the council to hear.'; }];
  else if(s.autocrat || s.support === 'none') pub = ['Tour the regions', 'Make the case in person, province by province.', function(){ return 'You take the plan on the road: town squares, building sites, a great many bridges photographed from flattering angles. Some of the doubters come round.'; }];
  else if(s.removable && !s.cohab) pub = [s.h === 'dual_executive' ? 'Ask for an early election' : 'Call an early election', 'Let the voters settle it.', function(o){ return o ? 'You call an election and campaign on the Act. The voters choose someone else.' : 'You call an election and campaign on the Act. You come back with a mandate, and the ' + leg + ' gets the message.'; }];
  else if(s.removable && s.cohab) pub = ['Ask for an early election', 'Only the President can call one.', function(){ return E(full('president')) + ' declines. The President’s party sees no reason to give you an election on your terms.'; }];
  else pub = ['Go to the public', 'Take your case to the voters and let pressure do the work.', function(){ return 'You take your case on the road: rallies, town halls, a great many bridges photographed from flattering angles. Pressure builds, slowly, on a ' + (s.legBlocks ? leg + ' that can’t be dissolved.' : 'government that answers to nobody in particular.'); }];
  var outBy = s.h === 'ruling_council' ? 'The ' + E(A('rcouncil').name) + ' meets without you and chooses a new leader.' : 'The ' + leg + ' votes no confidence in your government.';
  return {
    open:{
      paras:[
        'Eleven bridges and a new rail line, promised when ' + lead + ' took office, and stuck ever since. ' + cos + ' slides a folder across the desk.',
        {
          majority:'Your party, ' + E(s.party) + ', holds a majority in the ' + leg + '. But dozens of its members represent districts the rail line skips, and they’re restless.',
          coalition:E(s.partner) + ' keeps your side in power, and its voters don’t want the rail line through their towns.',
          minority:'Your side doesn’t have a majority in the ' + leg + '. ' + (s.oppLead ? E(s.oppLead) + ', who leads ' : '') + E(s.oppParty) + (s.oppLead ? ',' : '') + ' has the votes to stop you, and has said so.',
          lot:'The ' + leg + ' is made of citizens drawn by lot. None of them owes you a vote, and they’ve asked hard questions about the cost.',
          appointed:'Every member of the ' + leg + ' was appointed by ' + E(appointer()) + '. They’ll pass what they’re given. Whether anyone outside the chamber believes in it is another matter.',
          outside:'The ' + leg + ' is elected, and ' + E(s.largest) + ' is its biggest group. It can’t remove ' + lead + ', but laws normally pass through it, and it has doubts.',
          advisory:'The ' + leg + ' can advise but not block. The people who will actually build the bridges, in the regions, are less sure.',
          none:'There is no legislature. You can make the law. Getting the regions to build it is another matter.'
        }[s.support] + (s.upper === 'blocks' ? ' And the ' + E(s.upperName) + ', which your side doesn’t control, can block it.' : (s.upper === 'delays' ? ' The ' + E(s.upperName) + ', which your side doesn’t control, can delay it but not stop it.' : ''))
      ],
      aside: s.h === 'parliamentary_confidence' ? (s.removable ? 'Under your rules, the ' + leg + ' can remove ' + lead + '. That makes every big vote a test of survival.' : 'Under your rules, nobody can remove ' + lead + '. There’s no confidence vote to fear, and no one to share the blame with.')
        : s.h === 'direct_presidential' ? lead + ' and the ' + (s.legBlocks ? leg : 'voters') + (s.legBlocks ? ' are elected separately. Neither can fire the other.' : ' are all there is: no legislature, a fixed term.')
        : s.h === 'assembly_appointed' ? lead + ' was chosen by the ' + leg + ' for a fixed term. It can’t easily remove them, and they can’t dissolve it.'
        : s.h === 'dual_executive' ? (s.cohab ? 'Under your rules, power is shared. ' + E(full('president')) + ' is from the other side, so the government can’t lean on the President.' : 'Under your rules, power is shared between ' + E(full('president')) + ' and ' + lead + '. Today they’re on the same side.')
        : s.h === 'collegial_directorial' ? 'Under your rules, no single person governs. The ' + E(A('council').name) + ' decides together, and ' + lead + ' only chairs it this year.'
        : s.h === 'ruling_monarch' ? lead + ' governs by right of succession. No election can remove them. That buys time, and leaves the monarch answerable for what follows.'
        : lead + ' leads because the ' + E(A('rcouncil').name) + ' chose them, and the ' + E(A('rcouncil').name) + ' can choose again.'
    },
    steps:[
      { options:[ shortcutOpt(s),
          { id:'deal', title:'Make a deal', sub:'Give ' + who + ' something.' },
          { id:'wait', title:'Wait them out', sub:s.removable ? 'Let the pressure build on them.' : 'What’s the rush?' } ],
        outcome:{ go:{ p:goOut[0], a:goOut[1] }, deal:{ p:dealOut[0], a:dealOut[1] }, wait:{ p:waitOut } } },
      { prompt:{
          go:s.kind === 'confidence' ? 'The threat works, for now. But your own side is grumbling that you put the government on the line for bridges.'
            : s.kind === 'decree' ? (s.oppLead ? E(s.oppLead) : 'Critics in the ' + leg) + ' call' + (s.oppLead ? 's' : '') + ' it “government by memo.” Lawyers on both sides are already drafting.'
            : 'Two regions start work at once. A third says its budget can’t cover its share.',
          deal:who.charAt(0).toUpperCase() + who.slice(1) + ' agree to move forward, for a price: a say in the details. Some of your allies think you gave too much away.',
          wait:'A week later, nothing has moved. ' + (s.removable && !s.autocrat ? 'Newspapers ask whether the government can pass anything at all.' : 'The press calls the Act “quietly dying.”') },
        options:[ { id:'double', title:dbl[0], sub:dbl[1] },
          { id:'compromise', title:'Compromise', sub:legislative ? 'Hand them a bill they can amend.' : 'Let the regions reshape the plan.' },
          { id:'retreat', title:'Regroup', sub:'Pause the fight for now.' } ],
        outcome:{ double:{ p:dbl[2], a:s.kind === 'decree' ? 'Every decree is a bet that nobody with the power to undo it will bother.' : '' },
          compromise:{ p:legislative ? 'You invite them to amend your plan. They do, heavily. But what comes out has their names on it too.' : 'You let the regions redraw the routes. Fewer bridges, but every governor has a stake in them.', a:'A law that many people shaped is slower to make and harder to undo.' },
          retreat:{ p:'You shelve the fight and focus on what you can do alone. Less dramatic. Rather more durable.' } } },
      { prompt:'The budget deadline is Friday. ' + cos + ' puts three options on your desk. “Choose now. The calendar doesn’t care about our rules.”',
        options:[ { id:'press', title:'Press on', sub:'Keep using the tools you have.' },
          { id:'peace', title:'Make peace', sub:'Trade some control for their support.' },
          { id:'public', title:pub[0], sub:pub[1] } ],
        outcome:{ press:function(o){ return { p:o ? 'You push for one more vote. Your own side has had enough. ' + outBy : 'You keep using the tools you have: another push, another announcement, another late night.' }; },
          peace:function(o){ return { p:o ? 'You offer a deal, but your standing is spent. ' + outBy : 'You trade some control for some support. They bring the votes. You bring the pen.' }; },
          public:function(o){ return { p:pub[2](o) }; } } }
    ],
    outCause:{ press:outBy, peace:'Even the deal couldn’t repair your standing.', public:s.h === 'ruling_council' ? 'The council replaced you while you were away.' : 'You called an election and the voters chose someone else.' }
  };
}
function xFresh(){ var s = situation(); return { step:0, P:0, K:s.startK, U:0, out:false, flag:false, dealt:false, picks:[], last:null, done:false }; }
function xApply(s, X, id){
  var st = X.step, weak = s.support === 'minority' || s.support === 'outside';
  if(st === 0){
    if(id === 'go'){ X.P += 2; X.K -= weak ? 2 : 1; if(s.kind !== 'confidence'){ X.U += 2; X.flag = true; } }
    if(id === 'deal'){ X.P += (s.support === 'majority' || s.support === 'appointed') ? 2 : 1; X.dealt = true; if(s.support === 'lot') X.K += 1; }
    if(id === 'wait'){ X.K += 1; }
  }
  if(st === 1){
    if(id === 'double'){
      if(s.kind === 'confidence'){ X.P += 2; X.K -= 2; }
      else if(s.kind){ X.P += 2; X.U += s.kind === 'decree' ? 2 : 1; X.K -= 1; X.flag = true; }
      else { X.P += 1; X.K -= 1; }
    }
    if(id === 'compromise'){ X.P += 1; X.K += 1; X.U = 0; X.dealt = true; }
    if(id === 'retreat'){ X.K += 1; }
  }
  if(st === 2){
    if(id === 'press'){ if(s.removable){ if(X.K >= 1) X.P += 1; else X.out = true; } else { X.P += 1; X.K -= 1; if(X.flag) X.U += 1; } }
    if(id === 'peace'){ if(s.removable && X.K < 0) X.out = true; else { X.K += s.removable ? 2 : 1; X.P += 1; X.U = 0; X.dealt = true; } }
    if(id === 'public'){
      if(s.h === 'ruling_council'){ if(X.K >= 1){ X.U = Math.max(0, X.U - 1); X.K += 1; } else X.out = true; }
      else if(s.autocrat || s.support === 'none'){ X.U = Math.max(0, X.U - 1); X.K += 1; }
      else if(s.removable && !s.cohab){ if(X.K >= 2) X.P += 2; else X.out = true; }
      else if(s.removable && s.cohab){ X.K -= 1; }
      else { X.K += 1; if(s.support === 'lot') X.P += 1; }
    }
  }
}
function xResult(s, X){
  var P = Math.min(5, X.P), review = null, rows = [], E = esc;
  if(X.flag){
    if(s.kind === 'decree'){ review = X.U >= 3 ? 'struck' : (X.U >= 1 ? 'fragile' : 'durable'); if(review === 'struck') P = Math.max(0, P - X.U); }
    else { review = X.U >= 3 ? 'resisted' : (X.U >= 1 ? 'uneven' : 'carried'); if(review === 'resisted') P = Math.max(0, P - 2); }
  }
  var blocked = s.upper === 'blocks' && !X.dealt;
  if(blocked) P = Math.min(P, 1);
  var law = lawLevel(P);
  var title = s.leadTitle || (s.h === 'collegial_directorial' ? 'chair' : 'in office');
  var keep = s.h === 'direct_presidential' || s.h === 'assembly_appointed' ? ' (fixed term)' : s.h === 'ruling_monarch' ? ' (for life)' : s.h === 'collegial_directorial' ? ' (the chair rotates)' : (!s.removable ? ' (nobody can remove you)' : '');
  rows.push(['Your job', X.out ? 'Out of office' : 'Still ' + E(title) + keep, X.out ? 'bad' : 'good']);
  if(review && s.kind === 'decree') rows.push(['Your decree', review === 'struck' ? 'Undone by the ' + E(s.court) : (review === 'fragile' ? 'On thin ice' : 'Replaced by a law that holds'), review === 'durable' ? 'good' : 'bad']);
  if(review && s.kind !== 'decree') rows.push(['In the regions', review === 'resisted' ? 'Resisted: work stalls in several regions' : (review === 'uneven' ? 'Carried out unevenly' : 'Carried out'), review === 'carried' ? 'good' : 'bad']);
  if(s.upper === 'blocks') rows.push(['The ' + E(s.upperName), blocked ? 'Blocked it' : 'Passed it, with changes', blocked ? 'bad' : 'good']);
  if(s.upper === 'delays' && law !== 'stalled') rows.push(['The ' + E(s.upperName), 'Delayed it, then let it through', '']);
  rows.push(['The Act', review === 'struck' ? 'On hold' : lawText(law), '']);
  if(X.out) rows.push(['What did it', expSteps(s).outCause[X.picks[2]], '']);
  var risk = [];
  if(s.removable) risk.push(s.h === 'ruling_council' ? 'your place on the council' : 'your job');
  if(X.flag) risk.push(s.kind === 'decree' ? 'whether the decree would last' : 'whether the regions would carry it out');
  if(s.upper === 'blocks') risk.push('getting past the ' + s.upperName);
  if(!risk.length) risk.push(s.support === 'none' || s.support === 'advisory' ? 'whether the regions would go along' : 'how long agreement takes');
  var end;
  if(X.out) end = { full:['The Act passes. You don’t.', 'The bridges will get built. Someone else will cut the ribbon.'], partial:['A smaller Act passes, and you lose your job anyway.', 'Half a victory and a full exit. ' + E(s.cos) + ' sends flowers.'], stalled:['You’re out, and the bill goes with you.', 'A short tenure with a long to-do list.'] }[law];
  else if(review === 'struck') end = ['Your decree is undone.', 'The ' + E(s.court) + ' pulls it back. The bridges are on hold, and you’re still in office. A fixed term protects the person, not the policy.'];
  else if(review === 'resisted') end = ['The Act is law. Building it is another matter.', 'Some regions build. Others find reasons not to. Nobody can vote you out, and nobody can make them hurry.'];
  else if(blocked) end = ['The ' + E(s.upperName) + ' says no.', 'Your side controls one chamber, and every law needs both. Some call that a safeguard. Others call it gridlock.'];
  else {
    var shaky = review === 'fragile' || review === 'uneven';
    end = { full:[shaky ? 'The Act passes, on thin ice.' : (s.removable ? 'The Act passes. You’re still standing.' : 'The Act passes, and it sticks.'), shaky ? 'Most of your plan is real. Part of it depends on nobody deciding to object.' : 'Eleven bridges, one very smug ' + E(s.cos) + ', and a government that got its way. Goodwill isn’t renewable.'],
      partial:[shaky ? 'A smaller Act passes, on thin ice.' : 'A smaller Act passes.', 'Three bridges instead of eleven. Not the bill you promised. The bill you could pass.'],
      stalled:['Nothing passes. Nothing falls.', 'The bill is dead for now, and you’re still in office. Some call that stability. Others call it a stalled agenda. Both descriptions are fair.'] }[law];
  }
  return { head:end[0], body:end[1], rows:rows, risk:risk };
}
function rulesLine(rules, only){
  return D.levers.filter(function(l){ return !only || only.indexOf(l.id) >= 0; }).map(function(l){
    var o = option(l.id, rules[l.id]); return o ? o.label : 'Not applicable';
  });
}
function diffLevers(a, b){
  return D.levers.filter(function(l){ return (a[l.id] || null) !== (b[l.id] || null); }).map(function(l){ return l.id; });
}
function lawLevel(p){ return p >= 4 ? 'full' : (p >= 2 ? 'partial' : 'stalled'); }
function lawText(l){ return l === 'full' ? 'Passed in full' : (l === 'partial' ? 'Passed in part' : 'Stalled'); }
function dotsH(n){ n = Math.max(0, Math.min(5, n)); return new Array(n + 1).join('●') + new Array(6 - n).join('○'); }
function xMeters(s, X){
  var h = '<div class="meters" aria-label="Where things stand"><span>The Act <b aria-label="' + Math.max(0, Math.min(5, X.P)) + ' of 5">' + dotsH(X.P) + '</b></span><span>Political capital <b aria-label="' + Math.max(0, Math.min(5, X.K)) + ' of 5">' + dotsH(X.K) + '</b></span>';
  if(X.flag) h += '<span>' + (s.kind === 'decree' ? 'Legal exposure' : 'Resistance in the regions') + ' <b aria-label="' + Math.max(0, Math.min(5, X.U)) + ' of 5">' + dotsH(X.U) + '</b></span>';
  return h + '</div>';
}
function xParas(o){ return (o.p ? '<p>' + o.p + '</p>' : '') + (o.a ? '<div class="aside"><b>Why this matters</b>' + o.a + '</div>' : ''); }
function renderTest(){
  fillActors();
  if(!X) X = xFresh();
  var s = situation(), T = expSteps(s), prev = runs.length ? runs[runs.length - 1] : null;
  var h = '<header class="panel-head"><p class="kicker">Step 4 of 4 · ' + esc(C.country) + ' · Experiment 1</p><h1>Pass the Bridge and Rail Act</h1>';
  if(X.done){ app.innerHTML = h + '</header>' + xFinishHtml(s); return; }
  if(X.step === 0){
    h += T.open.paras.map(function(p){ return '<p class="lead">' + p + '</p>'; }).join('') + '</header>';
    h += '<div class="aside"><b>Why this matters</b>' + T.open.aside + '</div>';
    if(change) h += '<p class="changed">One rule changed: <b>' + esc(change.label) + '</b>, from ' + esc(change.from) + ' to ' + esc(change.to) + '. Same names, same draw.</p>';
  } else {
    h += '</header>' + xMeters(s, X);
    h += '<div class="happened"><span class="lbl">What happened</span>' + xParas(X.last) + '</div>';
    var pr = T.steps[X.step].prompt; if(typeof pr === 'object') pr = pr[X.picks[0]];
    h += '<p>' + pr + '</p>';
  }
  h += '<p class="pill">Decision ' + (X.step + 1) + ' of 3</p>';
  var lastTime = prev && prev.picks ? prev.picks[X.step] : null;
  h += '<div class="xopts">' + T.steps[X.step].options.map(function(o){
    var off = o.off ? ' disabled aria-describedby="off-' + o.id + '"' : '';
    return '<button type="button" class="xopt" data-pick="' + o.id + '"' + off + '><span class="t">' + o.title + '</span><span class="s">' + o.sub + '</span>' +
      (o.off ? '<span class="why" id="off-' + o.id + '">' + esc(o.off) + '</span>' : '') +
      (lastTime === o.id ? '<span class="was">Your choice last run</span>' : '') + '</button>';
  }).join('') + '</div>';
  app.innerHTML = h;
}
function xPick(id){
  var s = situation(), T = expSteps(s), stepDef = T.steps[X.step];
  var opt = stepDef.options.filter(function(o){ return o.id === id; })[0];
  if(!opt || opt.off) return;
  xApply(s, X, id);
  X.picks.push(id);
  var oc = stepDef.outcome[id]; if(typeof oc === 'function') oc = oc(X.out);
  X.last = oc; X.step++;
  if(X.step >= 3){
    X.done = true;
    var res = xResult(s, X);
    runs.push({ rules:JSON.parse(JSON.stringify(C.rules)), lead:s.lead, country:C.country, head:res.head, risk:res.risk, picks:X.picks.slice(), seed:C.seed });
    if(runs.length > 6) runs = runs.slice(-6);
  }
  render(true);
}
function xFinishHtml(s){
  var res = xResult(s, X), h = '';
  h += xMeters(s, X) + '<div class="happened"><span class="lbl">What happened</span>' + xParas(X.last) + '</div>';
  h += '<section class="result-card" aria-labelledby="resH"><p class="kicker">The result</p><h2 id="resH">' + res.head + '</h2><p>' + res.body + '</p><div class="result">' +
    res.rows.map(function(r){ return '<div class="row"><span>' + r[0] + '</span><span class="' + r[2] + '">' + r[1] + '</span></div>'; }).join('') + '</div>' +
    '<p class="risk"><b>Where the risk sat under your rules:</b> ' + esc(res.risk.join(', and ')) + '.</p>' +
    '<p class="quiet">No verdict here. Each design trades one risk for another. The outcomes come from a simple invented model, not a forecast.</p></section>';
  var cur = runs[runs.length - 1], before = runs.length > 1 ? runs[runs.length - 2] : null;
  var diff = before ? diffLevers(before.rules, cur.rules) : [];
  if(before && diff.length){
    var names = diff.map(function(id){ return lever(id).title.replace(/\?$/, ''); });
    h += '<section class="compare" aria-labelledby="cmpH"><h2 id="cmpH">Your two runs, side by side</h2><div class="twocol">' +
      [['Before', before], ['After', cur]].map(function(x){
        return '<div class="mini"><span class="lbl">' + x[0] + ': ' + esc(rulesLine(x[1].rules, diff).join(' · ')) + '</span><p class="h">' + x[1].head + '</p><p class="quiet">The risk sat in ' + esc(x[1].risk.join(', and ')) + '.</p></div>';
      }).join('') + '</div>';
    var same = before.risk.join('|') === cur.risk.join('|');
    h += '<p>' + (diff.length === 1 ? 'One rule changed: ' + esc(names[0].toLowerCase()) + '.' : 'Rules changed: ' + esc(names.join(', ').toLowerCase()) + '.') + ' ' +
      (same ? 'The risk sat in the same place both times. Try changing a different rule.' : 'The danger didn’t disappear. It moved somewhere else.') + ' Neither run is the “right” answer.</p></section>';
  }
  h += changeHtml();
  h += '<div class="actions"><button class="ghost" type="button" data-act="replay">Play again with the same rules</button><button class="ghost" type="button" data-act="toOffice">Back to your government</button><a class="ghost" href="../experiments/norland/">Experiment 01: Norland</a></div>';
  return h;
}
function changeHtml(){
  var h = '<section class="change" aria-labelledby="chH"><h2 id="chH">Change one rule and run it again</h2><p>Everything else stays the same: the names, the election draw, the bill. Pick one rule to change.</p><div class="chgrid">';
  D.levers.forEach(function(l){
    var applies = leverApplies(l);
    h += '<label class="chsel"><span>' + esc(l.title) + '</span><select data-change="' + l.id + '"' + (applies ? '' : ' disabled') + '>' +
      (applies ? '' : '<option>Not applicable</option>') +
      l.options.map(function(o){ return '<option value="' + o.id + '"' + (C.rules[l.id] === o.id && applies ? ' selected' : '') + '>' + esc(o.label) + '</option>'; }).join('') + '</select></label>';
  });
  h += '</div><p class="quiet" id="chNote" aria-live="polite"></p><div class="actions"><button class="go" type="button" data-act="rerun" disabled>Run it again with this change →</button></div></section>';
  return h;
}
function appliesTo(l, rules){
  if(!l.needs) return true;
  return Object.keys(l.needs).every(function(k){ return l.needs[k].indexOf(rules[k]) >= 0; });
}
function pendingRules(){
  var r = JSON.parse(JSON.stringify(C.rules));
  if(!pending) return r;
  app.querySelectorAll('select[data-change]').forEach(function(sel){
    var id = sel.getAttribute('data-change');
    if(id === pending || (!leverApplies(lever(id)) && appliesTo(lever(id), r))) r[id] = sel.value;
  });
  return r;
}
function refreshChange(){
  var sels = app.querySelectorAll('select[data-change]'), r = JSON.parse(JSON.stringify(C.rules)), note = [];
  if(pending){ var ps = app.querySelector('select[data-change="' + pending + '"]'); r[pending] = ps.value; if(ps.value === C.rules[pending]) pending = null; }
  sels.forEach(function(sel){
    var id = sel.getAttribute('data-change'), l = lever(id), was = leverApplies(l), now = appliesTo(l, r);
    if(!pending){
      sel.disabled = !was;
      if(was) sel.value = C.rules[id];
      else sel.innerHTML = '<option>Not applicable</option>' + l.options.map(function(o){ return '<option value="' + o.id + '">' + esc(o.label) + '</option>'; }).join('');
      return;
    }
    if(id === pending) return;
    if(!now){ sel.disabled = true; sel.innerHTML = '<option>Not applicable</option>'; note.push(l.title.replace(/\?$/, '') + ' no longer applies.'); return; }
    if(!was){ // newly needed: let the visitor choose it
      if(!sel.querySelector('option[value]') || sel.options[0].text === 'Not applicable') sel.innerHTML = l.options.map(function(o){ return '<option value="' + o.id + '">' + esc(o.label) + '</option>'; }).join('');
      sel.disabled = false; note.push('Your change means you also need to choose: ' + l.title.toLowerCase().replace(/\?$/, '') + '.');
      return;
    }
    sel.disabled = true; sel.value = C.rules[id];
  });
  var n = document.getElementById('chNote'); if(n) n.textContent = pending ? note.join(' ') || 'Everything else stays as it is.' : '';
  var b = app.querySelector('[data-act="rerun"]'); if(b) b.disabled = !pending;
}
function rerun(){
  if(!pending) return;
  var r = pendingRules(), l = lever(pending), from = option(pending, C.rules[pending]), to = option(pending, r[pending]);
  change = { lever:pending, label:l.title.replace(/\?$/, ''), from:from ? from.label : 'Not applicable', to:to.label };
  C.rules = r; pending = null; X = null;
  ['hog','president','pm','chair'].forEach(function(k){ if(C.actors[k]) delete C.actors[k].custom; });
  go('office');
}

/* ---------- rendering ---------- */
function renderStepper(){
  var steps = [['draft','1','Write the rules'],['form','2','Name your government'],['office','3','Take office'],['test','4','Run an experiment']];
  var reach = { draft:true, form:draftComplete(), office:draftComplete(), test:draftComplete() };
  stepper.innerHTML = steps.map(function(s){
    var cur = s[0] === step;
    return '<li><button type="button" data-goto="' + s[0] + '"' + (cur ? ' aria-current="step"' : '') + (reach[s[0]] ? '' : ' disabled') + '><span class="n">' + s[1] + '</span>' + s[2] + '</button></li>';
  }).join('');
}
function sourcesHtml(list){
  if(!list || !list.length) return '';
  return '<p class="src"><span>Sources:</span> ' + list.map(function(x){
    return '<a href="' + esc(x.url) + '" target="_blank" rel="noopener">' + esc(x.label) + '</a>';
  }).join(' · ') + '</p>';
}
function caseHtml(c){
  if(typeof c === 'string') return esc(c);
  var first = c.sources && c.sources[0];
  return first ? '<a href="' + esc(first.url) + '" target="_blank" rel="noopener">' + esc(c.label) + '</a>' : esc(c.label);
}
function watchHtml(){
  var w = watchFor();
  var h = '<section class="watch" aria-labelledby="watchH"><h2 id="watchH">Watch for</h2>';
  if(!w.length){
    h += '<p class="quiet">' + (draftComplete() ? 'No particular tensions between these three rules. Every design trades one risk for another; experiments will show yours.' : 'As you choose, notes appear here about how your rules interact. They are explanations, not warnings or scores.') + '</p>';
  } else {
    h += w.map(function(r){
      return '<div class="note"><h3>' + esc(r.then) + '</h3><p>' + esc(r.explanation) + '</p>' +
        (r.mitigations.length ? '<p class="mit"><b>Designs that soften this:</b> ' + r.mitigations.map(esc).join(' · ') + '</p>' : '') +
        (r.cases.length ? '<p class="mit"><b>Echoes:</b> ' + r.cases.map(caseHtml).join(' · ') + '</p>' : '') + '</div>';
    }).join('');
  }
  return h + '</section>';
}
function optionDetail(l, o){
  return '<div class="detail" id="detail-' + l.id + '"><dl>' +
    '<div><dt>How it works</dt><dd>' + esc(o.mechanism) + '</dd></div>' +
    '<div><dt>How it’s filled</dt><dd>' + esc(o.how_chosen) + '</dd></div>' +
    '<div><dt>How it ends</dt><dd>' + esc(o.how_removed) + '</dd></div></dl>' +
    '<details class="echoes"><summary>Real-world echoes</summary><p class="quiet">Each echo is about this one rule, never a whole country or your whole design.</p>' +
    o.echoes.map(function(e){ return '<div class="echo"><b>' + esc(e.place) + '</b><p>' + esc(e.text) + '</p>' + sourcesHtml(e.sources) + '</div>'; }).join('') +
    '<p class="quiet src-note">Rule links go to the constitutional text on the Constitute Project. <a href="../notes/#echo-sources">How we source echoes</a>.</p>' +
    '</details></div>';
}
function renderDraft(){
  var h = '<header class="panel-head"><p class="kicker">Step 1 of 4</p><h1>Write the rules</h1><p class="lead">Three rules to start: who runs the government, the legislature, and who chooses it. Any combination is allowed, including ones that don’t fit together. The lab will tell you what to watch for.</p></header>';
  D.levers.forEach(function(l){
    var applies = leverApplies(l), sel = C.rules[l.id];
    h += '<fieldset class="lever' + (applies ? '' : ' off') + '"><legend><span class="n">' + l.step + '</span>' + esc(l.title) + '</legend><p class="q">' + esc(l.question) + '</p>';
    if(!applies) h += '<p class="quiet">' + esc(l.skipped_note) + '</p>';
    h += '<div class="opts">' + l.options.map(function(o){
      var id = 'o-' + l.id + '-' + o.id;
      return '<label class="opt" for="' + id + '"><input type="radio" name="' + l.id + '" id="' + id + '" value="' + o.id + '"' + (sel === o.id ? ' checked' : '') + (applies ? '' : ' disabled') + '><span class="t">' + esc(o.label) + '</span><span class="s">' + esc(o.short) + '</span></label>';
    }).join('') + '</div>';
    if(applies && sel) h += optionDetail(l, option(l.id, sel));
    h += '</fieldset>';
  });
  h += watchHtml();
  h += '<p class="defaults">' + esc(D.defaults_note) + '</p>';
  h += '<div class="actions"><button class="go" type="button" data-act="toForm"' + (draftComplete() ? '' : ' disabled') + '>Name your government →</button>' +
       (draftComplete() ? '' : '<span class="quiet">Choose one option for each rule to continue.</span>') + '</div>';
  app.innerHTML = h;
}
function renderForm(){
  fillActors();
  var h = '<header class="panel-head"><p class="kicker">Step 2 of 4</p><h1>Name your government</h1><p class="lead">Your rules created these offices and bodies. Keep the suggested names, type your own, or press 🎲 to draw another.</p></header>';
  var groups = [], byGroup = {};
  roles().forEach(function(r){ if(!byGroup[r.group]){ byGroup[r.group] = []; groups.push(r.group); } byGroup[r.group].push(r); });
  groups.forEach(function(g){
    h += '<fieldset class="roles"><legend>' + esc(g) + '</legend>';
    var compact = byGroup[g].filter(function(r){ return r.compact; });
    byGroup[g].filter(function(r){ return !r.compact; }).forEach(function(r){ h += roleRow(r); });
    if(compact.length) h += '<div class="compact">' + compact.map(roleRow).join('') + '</div>';
    h += '</fieldset>';
  });
  h += '<div class="actions"><button class="ghost" type="button" data-act="toDraft">← Back to the rules</button><button class="ghost" type="button" data-act="rollAll">🎲 Draw all names</button><button class="go" type="button" data-act="toOffice">Take office →</button></div>';
  app.innerHTML = h;
}
function roleRow(r){
  var a = C.actors[r.key], id = 'f-' + r.key;
  var h = '<div class="role' + (r.party != null ? ' party' : '') + '"' + (r.party != null ? ' style="--pc:' + D.pools.parties[r.party].color + '"' : '') + '><span class="rl" id="' + id + '-l">' + esc(r.label) + '</span><div class="fields">';
  if(r.title){
    h += '<label class="fld t"><span>Title</span><input list="' + id + '-tl" data-key="' + r.key + '" data-field="title" value="' + esc(a.title) + '" aria-describedby="' + id + '-l" maxlength="40"></label>';
    h += '<datalist id="' + id + '-tl">' + r.title.map(function(t){ return '<option value="' + esc(t) + '">'; }).join('') + '</datalist>';
  }
  h += '<label class="fld n"><span>' + (r.body ? 'Name' : (r.key === 'country' ? 'Name' : 'Name')) + '</span><input data-key="' + r.key + '" data-field="name" value="' + esc(a.name) + '" aria-describedby="' + id + '-l" maxlength="48"></label>';
  h += '<button type="button" class="dice" data-roll="' + r.key + '" aria-label="Draw another name for ' + esc(r.label) + '" title="Draw another">🎲</button>';
  return h + '</div></div>';
}
function bar(ch){
  var need = Math.floor(ch.size / 2) + 1;
  var segs = ch.groups.filter(function(g){ return g.seats > 0; }).map(function(g){
    return '<span class="seg" style="flex:' + g.seats + ';background:' + g.color + '" title="' + esc(g.name) + ': ' + g.seats + '"></span>';
  }).join('');
  var legend = ch.groups.map(function(g){
    return '<li><span class="sw" style="background:' + g.color + '"></span>' + esc(g.name) + ' <b>' + g.seats + '</b>' + (g.votes != null ? ' <span class="quiet">(' + Math.round(g.votes * 100) + '% of votes)</span>' : '') + '</li>';
  }).join('');
  var desc = ch.groups.map(function(g){ return g.name + ' ' + g.seats; }).join(', ');
  return '<figure class="seats"><figcaption><b>' + esc(ch.label) + '</b> · ' + ch.size + ' seats' + (ch.kind === 'elected' ? ' · majority is ' + need : '') + '</figcaption>' +
    '<div class="bar" role="img" aria-label="' + esc(ch.label + ': ' + desc + '. Majority is ' + need + '.') + '">' + segs + (ch.kind === 'elected' ? '<span class="mid" style="left:' + (need / ch.size * 100) + '%"></span>' : '') + '</div>' +
    '<ul class="legend">' + legend + '</ul></figure>';
}
function renderOffice(){
  fillActors();
  var r = takeOffice(), lead = leader();
  var h = '<header class="panel-head"><p class="kicker">Step 3 of 4 · ' + esc(C.country) + '</p><h1>' + esc(full(lead)) + ' takes office.</h1></header>';
  if(change) h += '<p class="changed">One rule changed: <b>' + esc(change.label) + '</b>, from ' + esc(change.from) + ' to ' + esc(change.to) + '. Same names, same draw. Here’s the government your new rules produce.</p>';
  h += '<section class="how" aria-labelledby="howH"><h2 id="howH">How it happened</h2><ol>' + r.story.map(function(s){ return '<li>' + s + '</li>'; }).join('') + '</ol>';
  if(r.labels.length) h += '<p class="tags">' + r.labels.map(function(l){ return '<span class="tag">' + l + '</span>'; }).join('') + '</p>';
  h += '</section>';
  if(r.chambers.length) h += '<section class="chambers" aria-label="Seats">' + r.chambers.map(bar).join('') + (r.chambers.some(function(c){ return c.kind !== 'appointed'; }) ? '<p class="quiet">Draw #' + C.seed + '. The same number always produces the same result, so you can change one rule and compare.</p>' : '') + '</section>';
  h += '<section class="glance" aria-labelledby="glH"><h2 id="glH">Your constitution at a glance</h2><dl>';
  D.levers.forEach(function(l){ var o = option(l.id, C.rules[l.id]); h += '<div><dt>' + esc(l.title) + '</dt><dd>' + (leverApplies(l) && o ? esc(o.label) : '<span class="quiet">Not applicable</span>') + '</dd></div>'; });
  h += '</dl><h3>Cast</h3><ul class="cast">';
  roles().forEach(function(rr){
    if(rr.key === 'country' || rr.party != null) return;
    var line = rr.key === 'opp' && r.oppParty ? esc(A('opp').name) + ' <span class="quiet">leads ' + esc(r.oppParty) + '</span>' : esc(full(rr.key));
    h += '<li><span class="quiet">' + esc(rr.label) + '</span> ' + line + '</li>';
  });
  h += '</ul></section>';
  h += watchHtml();
  h += '<div class="actions"><button class="go" type="button" data-act="toDraft">Change one rule</button><button class="ghost" type="button" data-act="reroll">Hold the election again</button><button class="ghost" type="button" data-act="toForm">Rename people</button></div>';
  h += '<section class="next"><h2>' + (change ? 'Run the experiment again' : 'Run an experiment') + '</h2><p><b>Pass the Bridge and Rail Act.</b> Three decisions, played under your rules with your people. What a shortcut means, who you have to win over, and what can go wrong all depend on the constitution you wrote.</p>' +
    '<div class="actions"><button class="go" type="button" data-act="toTest">' + (change ? 'Run it again under the new rule →' : 'Start the experiment →') + '</button></div>' +
    '<p class="quiet">More experiments, losing a majority, an emergency, a court case, come next. <a href="../experiments/norland/">Experiment 01: Norland</a> is still in the Main Lab.</p></section>';
  app.innerHTML = h;
}
function render(focus){
  renderStepper();
  if(step === 'draft') renderDraft();
  else if(step === 'form') renderForm();
  else if(step === 'test') renderTest();
  else renderOffice();
  save();
  if(focus){
    var h1 = app.querySelector('h1');
    if(h1){ h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll:true }); }
    try{ window.scrollTo({ top:0, behavior:reduced() ? 'auto' : 'smooth' }); }catch(e){ window.scrollTo(0, 0); }
  }
}
function go(s){ step = s; render(true); }

/* ---------- events ---------- */
app.addEventListener('change', function(e){
  var t = e.target;
  if(t.matches && t.matches('select[data-change]')){
    var id = t.getAttribute('data-change');
    if(!pending || id === pending){ pending = id; }
    refreshChange();
    return;
  }
  if(t.type === 'radio'){
    C.rules[t.name] = t.value;
    X = null; change = null;
    if(t.name === 'hog'){ ['hog','president','pm','chair'].forEach(function(k){ if(C.actors[k]) delete C.actors[k].custom; }); }
    var y = window.scrollY;
    renderStepper(); renderDraft(); save();
    window.scrollTo(0, y);
    var again = document.getElementById(t.id); if(again) again.focus({ preventScroll:true });
  }
});
app.addEventListener('input', function(e){
  var t = e.target, k = t.getAttribute('data-key');
  if(!k) return;
  var f = t.getAttribute('data-field');
  C.actors[k] = C.actors[k] || {};
  C.actors[k][f] = t.value;
  if(f === 'title') C.actors[k].custom = true;
  if(k === 'country') C.country = t.value;
  save();
});
app.addEventListener('focusout', function(e){
  var t = e.target, k = t.getAttribute && t.getAttribute('data-key');
  if(!k) return;
  if(!t.value.trim()){ var f = t.getAttribute('data-field'); delete C.actors[k][f]; fillActors(); t.value = C.actors[k][f] || ''; save(); }
});
app.addEventListener('click', function(e){
  var b = e.target.closest('button');
  if(!b) return;
  var roll = b.getAttribute('data-roll'), act = b.getAttribute('data-act');
  if(roll){
    var r = roles().filter(function(x){ return x.key === roll; })[0];
    C.actors[roll].name = pick(r.name, usedNames(roll).concat([C.actors[roll].name]));
    if(roll === 'country') C.country = C.actors[roll].name;
    var inp = app.querySelector('input[data-key="' + roll + '"][data-field="name"]'); if(inp) inp.value = C.actors[roll].name;
    save();
  }
  if(act === 'toForm') go('form');
  if(act === 'toDraft') go('draft');
  if(act === 'toOffice') go('office');
  if(act === 'toTest') go('test');
  if(act === 'replay'){ X = null; change = null; go('test'); }
  if(act === 'rerun') rerun();
  var pk = b.getAttribute('data-pick'); if(pk) xPick(pk);
  if(act === 'reroll'){ C.seed = newSeed(); X = null; change = null; render(false); }
  if(act === 'rollAll'){
    roles().forEach(function(r){ if(r.party == null) delete C.actors[r.key].name; });
    roles().forEach(function(r){ if(r.party == null){ C.actors[r.key].name = pick(r.name, usedNames(r.key)); } });
    C.country = C.actors.country.name;
    render(false);
  }
});
stepper.addEventListener('click', function(e){
  var b = e.target.closest('button[data-goto]');
  if(b && !b.disabled) go(b.getAttribute('data-goto'));
});
var restart = document.getElementById('restart');
if(restart) restart.addEventListener('click', function(){ clearSaved(); C = fresh(); X = null; runs = []; change = null; pending = null; go('draft'); });

/* ---------- start ---------- */
fetch('data.json').then(function(r){ if(!r.ok) throw new Error(r.status); return r.json(); }).then(function(data){
  D = data;
  var s = load();
  if(s && s.C && s.C.version === 1){ C = s.C; step = s.step || 'draft'; X = s.X || null; runs = s.runs || []; change = s.change || null; } else { C = fresh(); }
  if(!C.seed) C.seed = newSeed();
  if(step !== 'draft' && !draftComplete()) step = 'draft';
  render(false);
}).catch(function(){
  app.innerHTML = '<div class="panel-head"><h1>The builder couldn’t load.</h1><p class="lead">Its rules file didn’t arrive. If you opened this file directly from disk, serve the folder instead (for example <code>python3 -m http.server</code>).</p></div>';
});
})();
