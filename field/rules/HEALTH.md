# Healthcare search

Use the exported `health(input, options)` in health.mjs for an on-demand, server-side CMS lookup. No CMS token or paid model call is required. The function uses fixed CMS hosts, ignores browser credentials, rejects redirects, accepts a cancellation signal and times out after 30 seconds. Send the minimum public search fields. Keep API failures separate from a genuine zero-result search.

## Requests

```js
import { health } from './health.mjs'
const a = await health({kind:'nursing', state:'MI', pestOnly:true})
const b = await health({kind:'nursing', state:'MI', city:'Detroit', sanitationOnly:true})
const c = await health({kind:'hospital', state:'MI', city:'Detroit'})
// After the rep selects one result, send only its kind, state and six-character identifier.
const detail = await health({kind:chosen.kind, state:chosen.state, ccn:chosen.ccn}, {signal})
```

- Search by state, optionally with a city, ZIP, facility name or chain name. City and ZIP are exact filters. The facility, legal and chain name filters accept a substring. Preserve leading zeroes in ZIPs and identifiers. Nursing territory searches may include one of two mutually exclusive filters, explained below.
- The server reads up to three pages of 1,500 rows per dataset. The adapter applies location and operator filters before displaying up to 100 matching facilities. Narrow the search if a limit is reached. Display partial-result warnings. Do not run per-facility lookups while a user is typing or for every pin.
- The result contains `facilities`, `records` and `warnings`. A facility has its own `records`, a full display address, separate street, city, state and ZIP, an identifier, source, and business phone when available. CMS processing dates indicate data vintage. Survey, correction and penalty dates are independent.
- Opening a nursing result by CCN refreshes the listing, then reads relevant survey categories and financial actions independently. A conflicting operator, street, city, state or ZIP suppresses that historical record. This conservative match can omit records after a rename, relocation or address-format change.
- A search for a hospital retrieves its CMS directory entry. Selecting its ID additionally queries the 2024 CMS Hospital Provider Cost Report, using a fixed annual release. Require matching provider ID, street, city, state and ZIP. Keep the latest matching fiscal year end, and withhold missing or conflicting bed counts. Check for a newer CMS release before changing this versioned source.

## What to show

| Field | Correct label |
| --- | --- |
| certifiedBeds | CMS certified nursing beds |
| occupancy | Average nursing residents per day, a historical headcount that may have a decimal |
| hospitalBeds | Reported hospital beds at fiscal period end, with bedPeriodEnd and bedSource |
| chain, legalName, ownership | Published organizational context. Confirm purchasing responsibility. |

A bed is not a room, and the latest annual hospital figure need not describe an individual campus or current staffed or licensed capacity. Never estimate rooms from beds. Use separate dated facility or licensing sources for current campus counts. Never use public facility metrics to set prices or service time automatically.

## Survey categories and actions

- **pestOnly** requests the CMS zero-padded tag 0925, then requires prefix F. A historical F925 citation concerns a pest-control program requirement. Confirm its disposition. Do not claim a current infestation, a recurring issue, a pest species or a vendor vacancy.
- **sanitationOnly** requests 0812 with prefix F. This is a food safety and handling category. Selected nursing facilities also include F814 refuse, F584 living environment and F921 physical environment when available. All four are related questions to investigate. None establishes a pest finding. The adapter keeps broad survey category labels and correction status and excludes narrative case histories.
- **Monetary actions** are all-cause CMS nursing fines and payment denials. Keep financial actions in a distinct context section. A common date does not prove any connection to a citation. Do not add their amounts to projected revenue or scoring. Never describe an amount as paid, unpaid, under appeal or pest-related without separate, explicit evidence.
- CMS publishes a limited period and covers participating providers. This reader does not retrieve all state licensing orders, hospital surveys, assisted-living inspections, private audits, individual statements of deficiencies or a complete compliance history. Use the applicable regulator for those. Preserve citation and correction dates, dispute flags and source links. No match does not establish compliance. Never copy these records into customer documents automatically.

## Official references

- [CMS query syntax and limits](https://data.cms.gov/provider-data/about/faq)
- [Nursing home provider information](https://data.cms.gov/provider-data/dataset/4pq5-n9py)
- [Nursing home survey citations](https://data.cms.gov/provider-data/dataset/r5ix-sfxw)
- [Nursing home financial actions](https://data.cms.gov/provider-data/dataset/g6vv-u9sr)
- [Hospital directory](https://data.cms.gov/provider-data/dataset/xubh-q36u)
- [Hospital annual reports](https://data.cms.gov/provider-compliance/cost-reports/hospital-provider-cost-report)
- [Hospital bed definition, page 3](https://data.cms.gov/sites/default/files/2023-12/21a52401-8dde-4661-97e2-a0195592f4db/Hospital%20Cost%20Report%20Data%20Dictionary_508_Updated.9.23..pdf#page=3)
- [CMS State Operations Manual, Appendix PP](https://www.cms.gov/medicare/provider-enrollment-and-certification/guidanceforlawsandregulations/downloads/appendix-pp-state-operations-manual.pdf)

## Verification

Run `node --test tests/health.test.mjs`. The seven network-independent checks use test-only rows. Separately, on December 31, 2026, direct Node requests to the CMS endpoints returned Michigan nursing facilities with F925 history, Detroit nursing facilities with F812 history, Detroit hospital listings and a matched historical bed count. Repeat these actions in the deployed host. Verify corrected records and at least one facility with unreported capacity. Results change as CMS refreshes its data.
