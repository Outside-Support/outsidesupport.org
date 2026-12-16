# District bullying guides

One page per school district at `/report-bullying/<state>/<slug>/`, built from a data file.

```
_guides/districts/<state>-<slug>.json   one file per district (the only thing you write)
_guides/guide.css, guide.js             shared styling and chart code
_guides/build.py                        builds the pages, directory, sitemap entries and guide-sources.js
```

Build: `python3 _guides/build.py`. Never edit files under `report-bullying/` by hand; they are overwritten.

## Adding a district

1. Copy `districts/ny-nyc-doe-new-york-city.json` (no internal appeal, mayor-run) or
   `districts/md-mcps-montgomery-county.json` (elected board, four appeal levels) and rename it.
2. Research the district and replace every value. Rules below.
3. Run the build and open the page.
4. Second pass by someone else: open every URL in `facts` and confirm the claim is on that page.

`slug` is `<abbreviation parents search for>-<place>`, lower case, e.g. `lausd-los-angeles`.
`key` is a unique, stable, public analytics label such as `lausd`. Use the common acronym
as the first entry in `alternate_names`. Include it and the district name in `title`.
By default this supplies both the HTML title and the social preview title. For a shorter
HTML title trial, set `search_title` and keep the acronym there. The full district name
must remain visible above the main heading and in the social preview title.

Set `published` once to the original publication date. Set `updated` to the last substantive
revision. Both use YYYY-MM-DD. The initial 25 publication dates come from the Article
markup in commit `2d99b25`. A new guide needs its own dates, even when copied from a template.

Set `location` to [latitude, longitude] for the district, rounded to two decimal places.
The first 25 pairs use INTPTLAT and INTPTLONG from the [Census Bureau’s 2026 unified school
district Gazetteer](https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2026_Gazetteer/2026_Gaz_unsd_national.zip).
These points are used only at build time. The generator favors same-state and nearby guides,
exchanging pairs of links to keep the same number of incoming and outgoing recommendations
for every guide. The directory link is separate.

## Testing changes

Run from the repository root with Python 3 and Node.js 18 or later.

```sh
python3 _guides/build.py
python3 -B -m unittest discover -s _guides
node --test _guides/test_*.js
```

The contact tests simulate the form endpoint and Google tags. The homepage, directory and
district inquiry forms send `generate_lead` to GA4 only after the server confirms success.
School referrals retain their existing Ads conversion. Opening a guide form sends
`guide_cta_click`. A click on a parent email link sends `guide_email_click` with
`email_placement` set to `form` or `page_bottom`. This records a click only. It does
not confirm delivery or trigger a lead or Ads conversion. All three guide events
use the same public `guide` key and a `lead_source` of
`district_guide` or `guide_directory`. For homepage submissions, the script recognizes
direct referrals from a known guide or the directory. Other visits default to `website`.
The event parameters contain no form values. No tracking cookies or storage are added by this code.

## Guide actions

GA4 enhanced measurement already collects outbound `click` events and `file_download`.
Count sessions with either event once. A reporting PDF may trigger both. Check the
link destination to separate a reporting form or portal from a policy or source.
Use the landing page to group arrivals and the page path to locate the outbound link.

Two additional events go only to GA4 with the public `guide` key. Neither is a lead
or an Ads conversion. They add no clipboard text, addresses, URLs, or visitor IDs.

- `guide_sample_email_copy` fires when the Copy email button successfully writes
  the sample to the clipboard. It misses manual copies and cannot establish delivery.
- `guide_return_after_click` fires once when a guide becomes visible again after
  an external HTTP(S) link click followed by a page hide or tab switch within five
  seconds. A fixed flag on the current navigation entry covers uncached Back in
  supporting browsers. The flag clears on return, expiry, cancellation or reload.
  No cookies or web storage are added. Older browsers may miss some returns. A
  quick unrelated tab switch after a click can look like a return.

In GA4 use sessions rather than event totals. A return can occur in a later session.
No recorded return does not establish permanent departure or form completion.

## Guide feedback

Each district guide offers one optional question after the eight steps. In GA4, compare
event counts for `guide_feedback_yes` and `guide_feedback_not_yet`. Break them down by
page path for district results. Both events use the existing public guide key and
`district_guide` source. Neither starts an inquiry or sends a conversion to Ads.

The first answer hides the choices for that page load. The site adds no identifiers
or storage to prevent repeat votes. Counts reflect responses, not unique families.
Report both counts alongside the share of Yes answers among respondents. Readers who
skip the question or block analytics may be absent from the results.

## Research rules

- Every phone number, email, form name, deadline and URL must come from an official page opened during
  the research. Nothing from memory. If it cannot be confirmed, leave it out.
- Record each one in `facts` as `{"claim": "...", "url": "..."}`. A page with no `facts` is not ready.
- Anything used but not confirmed on an official page goes in `unverified`, in plain words. The build
  prints a note for each file that has any. Clear the list before publishing.
- Prefer the district's current regulation or policy over its summary web pages when they disagree, and
  note the conflict in `unverified`.
- Show phone numbers and email addresses as text. Link forms, lookups and regulations.

## Writing rules

- Only district-specific facts and actions. No advice that would be true in any district, no sentences
  that explain why a step matters, no reassurance.
- Steps 1 and 2 stay as short as they are in the two examples.
- Plain words, short sentences, sentence-case headings. No em dashes used as asides.
- Never name staff other than elected officials whose office is the contact, and prefer the office.
- Do not mention Outside Support's researchers or university partners.

## The eight steps

The frame is fixed; the content is whatever is true for the district.

| # | Step | Must contain |
|---|------|--------------|
| 1 | Collect evidence and talk to the school | One paragraph. Name the district's own role if it has one (e.g. a bullying liaison). |
| 2 | File the form or report | The official form or portal, who receives it, phone alternative if any. |
| 3 | Hold the school to its deadlines | A table of what the school must do and by when, from the regulation. The copyable email. |
| 4 | Go above the school | The offices above the principal, with contacts and any escalation form. |
| 5 | Formal complaint and appeals | Every level, with the parent's deadline and the agency's deadline. Say so if none exists. |
| 6 | Go to the people you elect | Who is actually accountable: elected board, mayor, council, state legislators. Lookup links. |
| 7 | Use agencies outside the district | Civil rights, special education, police, staff-misconduct bodies, with deadlines. |
| 8 | Change schools | The transfer route a bullied student can use, what it needs, how long it takes. |

Block types inside a step: `{"p": html}`, `{"ul": [html, ...]}`, `{"table": {"head": [...], "rows": [[...]]}}`,
`{"email": {"summary": text, "text": text}}`, `{"note": html}`. `move_on` is optional.

## The data section

One measure only: the share of students who say they were bullied at school, from a student survey.

- First choice is the CDC Youth Risk Behavior Survey, question H23, which covers about 45 large districts.
  `https://yrbs-explorer.services.cdc.gov/api/locations` lists them, and
  `.../api/ChartData?QuestionId=H23&LocationId=<code>&Yr=<year>` returns each year (use the `Total` row).
- Otherwise use a state survey that publishes the same question for the district or county.
- Compare with the state, the U.S. and a few other large districts that have every year in the range.
- The verdict answers "better or worse?" in one sentence from the numbers. Three tiles: long-run change,
  recent change, comparison.
- If there is no student survey for the district, delete the `data` key and the section is left out.
  Do not substitute counts of reports filed.

## Before publishing a batch

- `unverified` is empty in every file and a second pass has checked `facts`.
- Link check every outbound URL (some state sites block scripts; open those in a browser).
- The homepage or site footer links to `/report-bullying/`.
- Re-verify each page at least twice a year and update `updated`; that date is shown on the page.

## Launch shortlist (23 districts, plus the two built)

Chosen by size and by whether a student survey trend exists. Search volume was not measured; reorder with keyword data.
Survey values for the CDC group are already in `data/yrbs-h23.json`.

| # | District | State | Trend data |
|---|----------|-------|------------|
| 1 | LAUSD (Los Angeles) | CA | CDC, 2011–2025 |
| 2 | CPS (Chicago) | IL | CDC, 2011–2025 (no 2015) |
| 3 | HISD (Houston) | TX | CDC, 2011–2025 |
| 4 | School District of Philadelphia | PA | CDC, 2011–2025 (no 2021) |
| 5 | SDUSD (San Diego) | CA | CDC, 2011–2025 |
| 6 | SFUSD (San Francisco) | CA | CDC, 2011–2025 |
| 7 | BPS (Boston) | MA | CDC, 2011–2025 |
| 8 | DCPS (District of Columbia) | DC | CDC, 2013–2025 |
| 9 | SPS (Seattle) | WA | CDC, 2011–2025 (no 2015, 2017) |
| 10 | HIDOE (Hawaii, one statewide district) | HI | CDC state series, 2011–2025 |
| 11 | MNPS (Nashville) | TN | CDC, 2019–2025 |
| 12 | PPS (Portland) | OR | CDC, 2019–2025 |
| 13 | APS (Albuquerque) | NM | CDC, 2019–2025 |
| 14 | NPS (Newark) | NJ | CDC, 2019–2025 |
| 15 | CMSD (Cleveland) | OH | CDC, 2015–2023 |
| 16 | PGCPS (Prince George's County) | MD | Maryland survey by county, as used for MCPS (to pull) |
| 17 | BCPS (Baltimore County) | MD | Maryland survey by county (to pull) |
| 18 | AACPS (Anne Arundel County) | MD | Maryland survey by county (to pull) |
| 19 | FCPS (Fairfax County) | VA | Fairfax County Youth Survey (to confirm) |
| 20 | CCSD (Clark County / Las Vegas) | NV | Nevada survey by county (to confirm) |
| 21 | GCPS (Gwinnett County) | GA | Georgia Student Health Survey (to confirm) |
| 22 | M-DCPS (Miami-Dade) | FL | CDC ends 2017; likely no chart |
| 23 | BCPS (Broward County) | FL | CDC ends 2021; likely no chart |

Large districts left out because no survey trend was found: Dallas ISD, Wake County, Charlotte-Mecklenburg,
Hillsborough, Orange and Palm Beach counties (FL, CDC ends 2021), Cypress-Fairbanks.

## `unverified` vs `notes`

`unverified` is only for things the published page states or depends on that a parent could act on wrongly (a phone, email, deadline, where to send something, whether a route exists). Everything else goes in `notes`: background, things left off the page on purpose, and records of sites that block scripts. Neither list is rendered.
