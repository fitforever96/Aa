# Detroit food service records

## What a representative can do

Search Detroit Health Department food licenses by business name, street, full street address or Detroit ZIP. Choose the correct establishment and confirm its current operator. A hospital can have several separately licensed restaurants or cafeterias at the same street address. A kitchen record speaks only to that licensed operation.

Leave the query blank for a bounded citywide search. Choose **Pest citations**, **Sanitation** or **Prevention**. Prevention covers storage, equipment cleaning, plumbing and exterior protection. Use the category to plan questions, then check the underlying observation and follow-up. Plumbing codes alone cannot establish a leak, standing water or pest activity. An exterior opening code alone cannot establish a gap. Open the inspection, review later reports and check the correction status. The same inspection can have a compliance marker and a citation. A code alone cannot establish pest presence, current conditions, an active fine, buying intent or an unmet need.

Use a neutral conversation starter. For example, “Who reviews the receiving, cleaning and waste area checks across shifts, and how are follow-up actions recorded?” Keep cited findings internal. Confirm anything relevant to a proposal on the actual site.

## Server contract

```js
import { food } from './food.mjs';
const history = await food({ query: '3990 John R St, Detroit, MI 48201', days: 365 });
const leads = await food({ query: '', days: 90, signal: 'sanitation' });
const prevention = await food({ query: '', days: 90, signal: 'prevention' });
```

- Inputs are `query` (up to 120 characters), `days` (30, 90, 180 or 365 calendar days ending today in Detroit) and an optional `signal` of `pest` (default), `sanitation` or `prevention`. The second argument's `signal` is the AbortSignal. Named or address searches show history covering all three discovery groups. Use address matching if a business uses several trading names.
- Returns `{facilities,warnings}`. Each location carries a stable establishment identifier, listed status, public location, source, available coordinates, records and `citationDays` with separate counts for pest, sanitation and prevention. The exclusion count is a subset of prevention. Do not add it to the total. Citywide searches select locations by the chosen code family and return history across all three. The field profile then groups findings by the inspection questions they raise. Its sanitation date count combines cleaning, waste, storage and drainage across discovery groups. Two rows on the same date count as one date per topic. Several dates could be one matter and its follow-up. Deduplicate by inspection and citation identifiers.
- Each inspection summary has relevance `context` and category counts. Each selected citation has its own `code`, `topic`, status, source URL, agency date and optional validated `correctedDate`. Show geographic, correction and compliance details separately. Never label a missing correction as a continuing issue.
- Date-ordered discovery checks up to 300 qualifying citations for up to 24 establishments. Manual lookup returns up to 24 location candidates. Both can retrieve up to 500 inspection rows and 1,000 citation rows. Limits and unavailable detail appear in warnings. Refine a broad search. The source may lag. No match means no matching published record surfaced in this search.
- Only fixed food service establishments and shared kitchens in Detroit are returned. A listed status other than Open requires verification before outreach. No monetary fine fields are available here. Use separate official enforcement orders to document a penalty, including agency, factual basis, disposition and source. Keep amounts unconfirmed if no order is available.
- The adapter does not upload records, write files or require API credentials. It accepts search fields only. It uses fixed HTTPS endpoints, bounded GETs, no redirects, paired agency keys and operator checks. It excludes free-text reports, inspector and owner names, patient data and unrecognized location, item and problem labels.

## Topic rules

These groupings support internal research. They are not agency severity rankings or regulatory interpretations. Review the [Michigan food code](https://www.michigan.gov/mdard/-/media/Project/Websites/mdard/documents/food-dairy/laws/mi_modified_2009_food_code.pdf?rev=fff7e01364af4bed846a1cafa52b40fa) and the actual citation for context.

| Topic | Exact Detroit codes | Interpretation |
| --- | --- | --- |
| Pest | 6-501.111, 6-501.112, 6-202.13 | Pest control, dead or trapped pests, or device practices. A citation can relate to documentation or equipment. |
| Sanitation | 6-501.12, 6-501.13, 6-501.114 | Premises cleaning, floor cleaning or clutter. |
| Sanitation | 5-501.110 through 5-501.116, 5-502.11, 6-202.110 | Waste storage, receptacles, enclosures, refuse collection and drainage. |
| Prevention · storage | 3-305.11, 4-903.11 | Food storage, clean equipment and supply storage. |
| Prevention · cleaning | 4-601.11, 4-602.11, 4-602.12, 4-602.13 | Equipment and utensil cleanliness, cleaning of food contact surfaces, cooking equipment and nonfood contact surfaces. |
| Prevention · drainage | 5-205.15, 6-501.18, 6-202.19 | Plumbing maintenance, plumbing fixture cleaning and outdoor surface drainage. Verify whether water was involved. |
| Prevention · exclusion | 6-202.15, 6-202.16 | Exterior openings, walls and roof. Check the precise finding before deciding if sealing is in scope. |
| Context | Other inspection items | Summarized in aggregate counts. No pest conclusion. |

## Official sources

Automated Detroit queries use the [City of Detroit’s ArcGIS service](https://services2.arcgis.com/qvkbeam7Wirps6zC/arcgis/rest/services/food_service_establishment_inspections/FeatureServer/layers). Layer 0 provides licensed establishments. Tables 1 and 2 supply inspection summaries and individual citations. Match establishment ID, inspection ID, date and available operator name. [Detroit Health Department](https://detroitmi.gov/departments/detroit-health-department/programs-and-services/food-safety) links to its public restaurant inspection search.

The following local and state sources require separate review. They do not become connected feeds by appearing on this list.

- [Michigan MDARD](https://www.michigan.gov/mdard/about/foia) links to the state food inspection postings system and explains records requests. Check grocery stores, processors and food warehouses here.
- [Oakland County](https://www.oakgov.com/community/health/public-health-services/environmental-health/food-safety) publishes its food program and current licensing and inspection access routes. Verify report availability.
- [Wayne County](https://www.waynecountymi.gov/Government/Departments/Health-Human-Veterans-Services/Public-Health/Environmental-Health) links to a county food service inspection search.
- [Macomb County](https://www.macombgov.org/departments/health-department/environmental-health-services/food-safety-program/food-3) links to recent routine inspections by ZIP.
- [Washtenaw County](https://www.washtenaw.org/restaurant-inspection-reports) distinguishes county, University of Michigan and state food reports.

## Verification

Run `node --test tests/food.test.mjs`. As of December 31, 2026, a live public adapter check reached all three tables. With a 90-day window, pest discovery returned 15 locations with 16 direct citations and sanitation discovery returned 21 locations with 23 sanitation citations. Separate searches can overlap. A separate prevention search returned 23 locations and 34 prevention citations. One citation URL from each search returned exactly one row. One selected business matched the same ID and history when queried by name and address. These are bounded test observations, not totals or expected results for future requests.
