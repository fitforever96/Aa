/* Turns the rows of SAM.gov's public daily file into the few notices a pest control rep can use.
   Every version of a notice is a row of its own there, and later versions often leave out where the work is.
   So the versions of one solicitation are read together: the newest one counts, and it keeps the place an earlier one named. */

const DAY = 86400000;
const CODES = { naics: '561710', psc: 'S207' };
// A service in the title or the text. Words like "insect screen" or "rodent cages" are goods, not a service.
const service = /\b(?:(?:integrated )?pest (?:control|management|maintenance|abatement|services?|exclusion|elimination)|(?:rodents?|insects?|mosquito(?:es)?|termites?|roach(?:es)?|cockroach(?:es)?|vermin|bed ?bugs?|birds?|bats?|geese|goose|pigeons?|wildlife|animals?)[ -](?:\w+ )?(?:control|abatement|exclusion|extermination|removal|mitigation|treatments?|eradication|management services?)|exterminat(?:ion|ing|or)s?|fumigation|falconry|pest and rodent)\b/i;
const goods = /\b(?:bird control netting|bed bug ovens?|insect screens?|insect[- ]repell\w+|pest management plans?|pest controller|animal (?:care|control board))\b/gi;
export const namesService = (text) => service.test(String(text).replace(goods, ' '));

const zip3 = '005 005 NY 006 007 PR 008 008 VI 009 009 PR 010 027 MA 028 029 RI 030 038 NH 039 049 ME 050 054 VT 055 055 MA 056 059 VT 060 069 CT 070 089 NJ 100 149 NY 150 196 PA 197 199 DE 200 200 DC 201 201 VA 202 205 DC 206 219 MD 220 246 VA 247 268 WV 270 289 NC 290 299 SC 300 319 GA 320 339 FL 341 349 FL 350 369 AL 370 385 TN 386 397 MS 398 399 GA 400 427 KY 430 459 OH 460 479 IN 480 499 MI 500 528 IA 530 549 WI 550 567 MN 569 569 DC 570 577 SD 580 588 ND 590 599 MT 600 629 IL 630 658 MO 660 679 KS 680 693 NE 700 714 LA 716 729 AR 730 732 OK 733 733 TX 734 749 OK 750 799 TX 800 816 CO 820 831 WY 832 838 ID 840 847 UT 850 865 AZ 870 884 NM 885 885 TX 889 898 NV 900 961 CA 967 968 HI 969 969 GU 970 979 OR 980 994 WA 995 999 AK'.split(' ');
const states = new Set([...zip3.filter((x) => /^[A-Z]/.test(x)), 'AS', 'MP']);
/** The first three digits of a ZIP code belong to one state. */
export function stateOfZip(zip) {
  const n = /^\d{5}/.test(zip) ? Number(zip.slice(0, 3)) : -1;
  for (let i = 0; i < zip3.length; i += 3) if (n >= Number(zip3[i]) && n <= Number(zip3[i + 1])) return zip3[i + 2];
  return '';
}

// The rest of a package: cleaning, grounds, base and building services. A lease or a lab chemical that mentions pests is none.
const packages = /^(?:S|M1|Z1|F0|F1|$)/;
/** A piece of a string keeps the whole text it was cut from in memory. This is a real copy. */
const copy = (o) => JSON.parse(JSON.stringify(o));

const plain = (s, n = 300) => String(s ?? '').replace(/<[^>]{1,200}>/g, ' ').replace(/&(?:nbsp|#160);/gi, ' ').replace(/&amp;/gi, '&').replace(/&(?:quot|ldquo|rdquo);/gi, '"').replace(/&(?:#39|rsquo|lsquo);/gi, "'").replace(/&[a-z]+;/gi, ' ').replace(/[<>\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const key = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const day = (s) => (/^\d{4}-\d\d-\d\d/.test(s) ? s.slice(0, 10) : '');

/** Who to write to stays in the notice itself. Sentences that name a person, a phone or a mailbox are left out. */
const personal = /@|\(?\b\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b|\b(?:Mr|Ms|Mrs|Dr|Sgt|Capt|Maj|Lt|Col|[TSM]Sgt)\b\.?\s+[A-Z]|\b(?:contact|attention|attn|poc|point of contact|contracting officer|contract specialist|cor|submit\w*|e-?mail\w*|address(?:ed)?|send|sent|direct(?:ed)?|call|questions? to)\b[^.]{0,60}?\b[A-Z][a-z]+(?: [A-Z]\.?)? [A-Z][a-z]+/;
const boiler = /combined synopsis|FAR (?:Part|Subpart|\d)|Federal Acquisition|incorporated provisions|written solicitation will not|size standard|System for Award Management|sam\.gov|NAICS|North American Industry|All (?:prospective )?(?:contractors|offerors|vendors) must be registered|published by|see attach|https?:|www\.|DUNS|CAGE/i;
// "Mr. Example" and "the U.S. Army" are no ends of a sentence. Cut there, a name would lose the title that gives it away.
const short = /\b(Mr|Ms|Mrs|Dr|Sgt|Capt|Maj|Lt|Col|[TSM]Sgt|St|Ft|Mt|No|Inc|Ltd|Co|Corp|vs|approx|Attn|[A-Z])\.(?=\s)/g;
export const sentences = (text) => [...new Set(plain(text, 60000).replace(short, '$1\u0001').split(/(?<=[.!?])\s+(?=[A-Z0-9"(*])|\s*(?:\*{2,}|_{3,}|~{3,}|={3,}|-{3,}|\/{2,})\s*|\s+[-•▪]\s+/).map((s) => s.replaceAll('\u0001', '.').trim()).filter((s) => s.length > 14))];
const cut = (s, n) => (s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, '') + '…');

/** The scope as the agency wrote it, shortened: first the sentences that name the service. */
export function scopeText(text, max = 420) {
  const usable = sentences(text).filter((s) => !personal.test(s) && !boiler.test(s) && !/^Question\b|\?$/i.test(s));
  const best = [...usable.filter((s) => namesService(s)), ...usable.filter((s) => !namesService(s))];
  const chosen = new Set();
  let size = 0;
  for (const s of best) {
    if (size && size + s.length > max) break;
    chosen.add(s);
    size += s.length + 1;
  }
  return cut(usable.filter((s) => chosen.has(s)).join(' '), max);
}

/** What decides whether a bid is worth it. Always a sentence of the notice, never a conclusion of ours. */
const asks = [
  ['visit', /\bsite (?:visit|survey|walk)|\bwalk-?through|\bpre-?(?:bid|proposal|quote|quotation|award) (?:conference|meeting)/i],
  ['questions', /\bquestions?\b[^.]{0,120}\b(?:due|deadline|no later than|by|until|before|cut-?off)\b/i],
  ['term', /\boption (?:years?|periods?)|\bbase (?:year|period)|\bperiod of performance|\b\d+[- ](?:month|year) (?:base|ordering|contract)|\b5-year BPA/i],
  ['license', /\blicen[cs]ed?\b|\blicenses\b|\bcertified applicator|\bapplicator certif/i],
  ['insurance', /\binsurance\b/i],
  ['eligibility', /\bset[- ]aside\b/i],
  ['incumbent', /\bincumbent\b/i],
];
export function factsOf(text) {
  // A question of another bidder and a list of clauses decide nothing.
  const all = sentences(text).filter((s) => !personal.test(s) && s.length > 24 && s.length < 900 && !/^Question\b|\?$|\bFAR \d|DFARS|\(DEVIATION/i.test(s));
  return asks.flatMap(([kind, words]) => {
    const s = all.find((x) => words.test(x));
    return s ? [{ kind, text: cut(s, 240) }] : [];
  });
}

/** The file writes the winner's name and address in one piece. Only the name of the business is kept. */
export function winner(text) {
  const s = plain(text, 200);
  const legal = /^(.{2,120}?\b(?:LLC|L\.L\.C\.|INC\.?|INCORPORATED|CORP\.?|CORPORATION|COMPANY|CO\.|LTD\.?|LLP|L\.?P\.?|PLLC))(?=[\s,]|$)/i.exec(s);
  if (legal) return legal[1].trim();
  const number = /^(\D{3,80}?)\s+(?:P\.?O\.? BOX|\d)/i.exec(s);
  return number && !/\b[A-Z]{2}$/.test(number[1]) ? number[1].trim() : '';
}

const small = new Set(['of', 'the', 'and', 'for', 'in', 'at', 'on']);
/** "VETERANS AFFAIRS, DEPARTMENT OF" and "DEPT OF THE ARMY" in the order people say them. */
export function agencyName(text) {
  const s = plain(text, 160).replace(/^(.+), (DEPARTMENT OF(?: THE)?)$/i, '$2 $1').replace(/\bDEPT\b/i, 'DEPARTMENT');
  return s === s.toUpperCase() ? s.toLowerCase().replace(/[a-z][a-z']*/g, (w, i) => (i && small.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))) : s;
}
/** Some agencies put their service code in front of the title. */
const titleOf = (s) => plain(s, 300).replace(/^[A-Z0-9]{1,4}--\s*/, '');

export const COLUMNS = ['NoticeId', 'Title', 'Sol#', 'Department/Ind.Agency', 'Sub-Tier', 'Office', 'PostedDate', 'Type', 'ArchiveDate', 'SetASide', 'ResponseDeadLine', 'NaicsCode', 'ClassificationCode', 'PopStreetAddress', 'PopCity', 'PopState', 'PopZip', 'PopCountry', 'Active', 'AwardNumber', 'AwardDate', 'Award$', 'Awardee', 'Description'];

function placeOf(r) {
  const country = plain(r.PopCountry, 4).toUpperCase(), zip = /^\d{5}(?:-\d{4})?$/.test(r.PopZip?.trim()) ? r.PopZip.trim() : '';
  let state = plain(r.PopState, 8).toUpperCase(), city = plain(r.PopCity, 90), from = '';
  if ((country && !/^(?:US|USA)$/.test(country)) || (state && !states.has(state))) return { abroad: true };
  if (!state && zip) { state = stateOfZip(zip); from = state && 'zip'; }
  if (!state) {
    // Some agencies name the place only in the text, always in this form.
    const said = /\bLocation:\s*([A-Z][A-Za-z .'-]{1,40}),\s*([A-Z]{2})\b/.exec(plain(r.Description, 20000));
    // Or only at the end of the title: "Falconry services, San Diego, CA".
    const named = said ?? /(?:,|\bin|\bat|\s[-\u2013])\s+([A-Z][A-Za-z.'-]*(?: [A-Z][A-Za-z.'-]*){0,3}),\s*([A-Z]{2})\s*$/.exec(plain(r.Title, 300));
    if (named && states.has(named[2])) { city = named[1].trim(); state = named[2]; from = 'text'; }
  }
  if (!state) return;
  const street = plain(r.PopStreetAddress, 155);
  // Without a city column the street column often holds the name of the base. It's no street then.
  return { state, city, zip, street: city && /\d/.test(street) ? street : '', ...(from ? { from } : {}) };
}

/** Collects while the file streams by. Only light notes are kept of all the other notices, to catch a later cancellation. */
export function collector({ now = Date.now(), keepDays = 400, closedDays = 120 } = {}) {
  const today = new Date(now).toISOString().slice(0, 10);
  const wanted = new Map(), others = new Map();
  let rows = 0, newest = '';
  const groupOf = (r) => { const k = key(r['Sol#']); return k.length > 3 && !/^(?:NA|NONE|TBD|UNKNOWN|PENDING)$/.test(k) ? k : 'ID' + r.NoticeId; };
  function row(r) {
    rows++;
    const posted = r.PostedDate.slice(0, 19), group = groupOf(r);
    if (day(posted) > newest && day(posted) <= today) newest = day(posted);
    const coded = r.NaicsCode === CODES.naics || r.ClassificationCode === CODES.psc;
    const match = coded ? 'code' : namesService(r.Title) ? 'title' : packages.test(r.ClassificationCode) && namesService(r.Description) ? 'text' : '';
    if (match) wanted.set(group, [...(wanted.get(group) ?? []), copy({ ...r, match })]);
    else if (!group.startsWith('ID')) {
      const light = copy({ NoticeId: r.NoticeId, Title: r.Title.slice(0, 160), PostedDate: r.PostedDate, Type: r.Type, ArchiveDate: r.ArchiveDate, ResponseDeadLine: r.ResponseDeadLine, 'Department/Ind.Agency': r['Department/Ind.Agency'], Active: r.Active });
      const list = others.get(group);
      if (list) list.push(light); else others.set(group, [light]);
    }
  }
  function result() {
    const notices = [];
    for (const [group, own] of wanted) {
      const agency = key(own[0]['Department/Ind.Agency']);
      const versions = [...own, ...(others.get(group) ?? []).filter((r) => key(r['Department/Ind.Agency']) === agency)].sort((a, b) => a.PostedDate.localeCompare(b.PostedDate));
      const last = versions.at(-1);
      // The newest action counts, also when it no longer says what the work is. Its scope comes from the newest one that does.
      const full = [...own].sort((a, b) => a.PostedDate.localeCompare(b.PostedDate)).at(-1);
      const posted = day(last.PostedDate), deadline = plain(last.ResponseDeadLine, 40);
      const ends = Date.parse(/[+-]\d\d:?\d\d$|Z$/.test(deadline) ? deadline : day(deadline));
      if (!posted || posted > today || Date.parse(posted) < now - keepDays * DAY && !(ends > now)) continue;
      if (ends < now - closedDays * DAY && Date.parse(posted) < now - closedDays * DAY) continue;
      let place, from;
      for (const v of [...own].sort((a, b) => b.PostedDate.localeCompare(a.PostedDate))) {
        const p = placeOf(v);
        if (!p) continue;
        place = p;
        from = p.from ?? (v.NoticeId !== last.NoticeId ? 'earlier' : undefined);
        break;
      }
      if (place?.abroad) continue;
      const texts = [...own].sort((a, b) => b.PostedDate.localeCompare(a.PostedDate)).map((v) => v.Description).filter((d) => d && d.trim().length > 20);
      const text = texts.map((d) => scopeText(d)).find(Boolean) ?? '';
      const facts = [];
      for (const d of texts) for (const f of factsOf(d)) if (!facts.some((x) => x.kind === f.kind)) facts.push(f);
      const award = versions.filter((v) => v.AwardNumber?.trim() || v.Awardee?.trim()).at(-1);
      const steps = [];
      for (const v of versions) {
        const s = { posted: day(v.PostedDate), type: plain(v.Type, 60), deadline: plain(v.ResponseDeadLine, 40) };
        const before = steps.at(-1);
        if (!before || before.type !== s.type || before.deadline !== s.deadline) steps.push(s);
      }
      notices.push({
        noticeId: last.NoticeId, solicitationNumber: plain(full['Sol#'], 80), title: titleOf(/\bcancel|\bno award|\bwithdraw/i.test(last.Title) ? last.Title : full.Title),
        fullParentPathName: [...new Set([full['Department/Ind.Agency'], full['Sub-Tier']].map(agencyName).filter(Boolean))].join(' · '), office: plain(full.Office, 160),
        postedDate: posted, type: plain(last.Type, 60), typeOfSetAsideDescription: plain(full.SetASide || versions.map((v) => v.SetASide).filter(Boolean).at(-1), 160), responseDeadLine: deadline,
        archiveDate: day(last.ArchiveDate), naicsCode: full.NaicsCode, classificationCode: full.ClassificationCode, active: last.Active,
        placeOfPerformance: place ? { streetAddress: place.street, city: { name: place.city }, state: { code: place.state }, zip: place.zip, country: { code: 'USA' } } : null,
        ...(from ? { placeFrom: from } : {}), match: full.match, ...(text ? { text } : {}), ...(facts.length ? { facts } : {}),
        ...(award ? { award: { number: plain(award.AwardNumber, 60), date: day(award.AwardDate), ...(Number(award['Award$']) > 0 ? { amount: Number(award['Award$']) } : {}), awardee: winner(award.Awardee) } } : {}),
        ...(steps.length > 1 ? { versions: steps.slice(-12) } : {}), actions: versions.length,
      });
    }
    return { rows, newest, notices: notices.sort((a, b) => b.postedDate.localeCompare(a.postedDate) || a.noticeId.localeCompare(b.noticeId)) };
  }
  return { row, result };
}
