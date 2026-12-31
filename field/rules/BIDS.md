# Purchasing opportunities and renewal watch

## What ships in this package

The dedicated bid reader in `bids.mjs` queries [SAM.gov Get Opportunities v2](https://open.gsa.gov/api/get-opportunities-public-api/) for one US state or territory and an optional exact city. The integrated territory feed in `engine.mjs` remains a separate, narrower discovery path. Use the dedicated reader for the status and deadline checks below. A saved lead, a search snippet or an old territory result cannot establish a current deadline.

```js
import {bids} from './bids.mjs';
const results = await bids(
  {state:'MI',city:'Detroit',days:90},
  {samKey:process.env.SAM_API_KEY,signal}
);
```

The server takes a US two-letter state code, optional city and 30, 90, 180 or 365 days by posting date. Omit the city for statewide coverage. The response includes `checkedAt` in UTC, `partial`, `warnings` and `notices`. Use the raw public ID and solicitation number for follow-up. Store each source link, posting date, original deadline including its offset, latest status, and retrieval time. The reader exposes only public notice metadata. It makes no recommendation about qualification.

- Each search uses two federal filters, NAICS 561710 and PSC S207, illustrated in this [published SAM record](https://sam.gov/opp/890095529f154e30ac61c696fe232a81/view). A record may match either. Codes are a way to find relevant records. Read the actual scope before making a decision.
- State and city refer to the work location. Agency offices and awardee addresses are never substituted. Statewide records with a confirmed state but missing a city can appear in a state search without a mapped address. Search statewide as well as by city for regional and multisite work.
- At most three pages of 1,000 per filter, a 22 second overall budget and no automatic retries. Expect two to six calls per search. Federal request limits depend on the account. Only configure an authorized key in the server secret manager. Never expose request URLs in telemetry, client responses or error reports. Keep browser requests to the authenticated host. Coalesce duplicate lookups per user and prevent accidental refresh loops.
- The response covers records SAM returned in the requested period. Federal postings outside these classifications, records without a usable state, prior versions, and local or private contracts can be missed. SAM publishes on its own refresh schedule. No returned records means no match in this search.
- Each result carries the official link, agency, set-aside field if published, classification, optional address, stage and next step. The reader never follows untrusted links in returned records, downloads attachments, submits a bid or emails an official. A blank set-aside means unverified. A PSC or NAICS identifier is not a scope of work.

## How to interpret a notice

| Status | Action |
| --- | --- |
| Open | Active solicitation or combined solicitation, unexpired exact time with zone at check time. Check the latest official notice and addenda before acting. |
| Verify | The precise deadline, status, amendments or completeness need confirmation. Never count this in an open total. |
| Watch | Potential early signal. A sources-sought notice can request a capability statement. A presolicitation may precede a later invitation. |
| Awarded | Historical award. Read the term and extensions before scheduling a review. |
| Closed or Canceled | Historical record, including expired, archived, withdrawn and no-award notices. Look for a replacement using the agency and solicitation number. |

Preserve the published time and zone. Convert for local display only when the offset is available. Date-only or timezone-free deadlines cannot receive an Open label. An equal or earlier closing instant is closed. Revalidate the timestamp and amendments before revisiting a saved record or enabling action. Never silently convert midnight or a missing deadline into the end of the business day. Flag partial results as needing verification. Same-day ambiguous updates or an unmatched newer action suppress an Open label. Deduplication only resolves versions that appear in the responses.

## Michigan source map for Claude

Use the official agency pages below for direct, manual verification. The federal adapter does not scan these sources. When adding an approved local connector, show each source separately with its coverage, last successful check and status. A portal link alone is not a connected feed.

| Buyer or source | Use |
| --- | --- |
| [Michigan SIGMA VSS](https://www.michigan.gov/en/dtmb/procurement/contractconnect/how-to-register) | State vendor registration and official solicitation route |
| [Michigan Vendor Opportunity Dashboard](https://www.michigan.gov/dtmb/procurement/contractconnect/vendor-opportunity-dashboard) | Planned buying and current state projects |
| [Michigan Contract List](https://www.michigan.gov/dtmb/procurement/contractconnect/contract-list) | Incumbent, term and extension research for listed active contracts |
| [City of Detroit](https://detroitmi.gov/departments/office-chief-financial-officer/ocfo-divisions/office-contracting-and-procurement/supplier-support) | City procurement and current Bonfire link |
| [Wayne County](https://www.waynecountymi.gov/Government/Departments/Management-Budget/Procurement) | County sourcing routes |
| [Detroit Public Schools Community District](https://www.detroitk12.org/services-and-supports/services/procurement) | School bids and official DemandStar link |
| [Detroit Housing Commission](https://dhcmi.org/doing-business/open-solicitations) | Housing procurements and MITN |
| [Detroit Building Authority](https://detroitmi.gov/departments/detroit-building-authority) | Commercial building and facilities projects |

An authentic renewal research exercise uses Michigan's [public agency contract register](https://www.michigan.gov/dmva/state-operations/financial-services/current-contracts). Find contract 230000001701 and compare the stated term, extensions and latest modification with a current solicitation search. A listed expiration date is an opportunity to research, never proof of a rebid. Keep this exercise out of production results.

## Next implementation work for Claude

1. Where data access permits, add other state, county, housing, school, airport, transit, university, public health and hospital procurement systems. Prefer documented APIs, official exports or permissioned feeds. Where no data feed exists, provide a clearly identified direct official link and an explicit user review step. Report failures and uncovered jurisdictions.
2. Expand keyword discovery to integrated pest management, pest exclusion, insect and rodent control, bed bug services, bird mitigation, wildlife exclusion, vector control and facilities management packages that explicitly include pest services. Treat broad facilities packages as potential subcontracting research until the scope confirms pest work.
3. Add a notice comparison view with direct evidence for the issuing authority, service locations, solicitation number, latest addendum, site walk date and whether attendance is mandatory, written-question cutoff, submission deadline and zone, procurement-only channel, portal, set-aside eligibility, insurance and licensing requirements, and service scope. Show unknown where documents are missing. Use permitted public attachments only. Never infer eligibility from company size or assume a site contact can accept a bid.
4. Keep a separate contract watchlist. Record incumbent, initial term, options, latest exercised extension, source and review date. Offer user-chosen reminders at 180, 120, 90 and 30 days. Refresh on demand, mark stale records and reconcile new amendments by issuer plus solicitation number. Do not claim a reminder is active until the host actually schedules it.
5. Ask the representative to review location, contract restrictions, addenda and timing before drafting any outreach. No submission or external communication is automatic. Avoid categorizing agency audit findings or pest citations as purchasing commitments.

## Validation

Run `node --test tests/bids.test.mjs` for isolated transport tests. Fixtures are absent from the browser bundle. With an authorized server key separately verify a state and city search, a publication with an amendment, a real time zone, a known historical record and empty results. Compare against the latest official notice. Do not declare live coverage until this succeeds.
