# Transit Data Licence & Attribution (`public/data/`)

TransportHub's **source code** is licensed under the **MIT License** (see [LICENSE](../../LICENSE)).

The **processed transit data files** in this folder (`cmrl.json`, `suburban.json`) are **NOT** MIT-licensed. They are derivative open-data databases published under the following source licences:

## Included Feeds (Phase 5a)

- **CMRL Metro (`cmrl.json`)** — built from `chennai-one-cmrl-gtfs.zip`
  - SHA-256: `1F4C47E1A6BDED33D1FB7687BACB0DDB2A9E95905AC01B76E4CE859401266659`
  - Feed version: `chennai-one-2026-10-17+cumta` (`2026-01-01` to `2027-12-31`)
- **Southern Railway Chennai Suburban & MRTS (`suburban.json`)** — built from `chennai-one-suburban-gtfs.zip`
  - SHA-256: `99D072ECB83DAB4695F2B910F1C0E8BC3625E6D9DA1A06942F9FAD33CF3A6BC0`
  - Feed version: `chennai-one-2026-10-17+cumta` (`2026-01-01` to `2027-12-31`)

**Excluded:** No MTC bus data is included in Phase 5a (deferred to Phase 5b pending separate approval), and no `ungalsoththu/ChennaiGTFS` data is used.

## Pinned Source

- Repository: https://github.com/reclaimchennai/ChennaiGTFS
- Branch: `chennai-one-feeds`
- Commit SHA: `bd8fc2bf8bff4d58ba1ebc13e93939c8d1b59874` (`2026-11-23T12:59:11Z`)
- Unofficial compilation derived from the Chennai One app snapshot (`2026-10-17`) and CUMTA datasets.

## Governing Licences

1. **Open Database License (ODbL) v1.0** — https://opendatacommons.org/licenses/odbl/
   - Applies to the Reclaim Chennai / ChennaiGTFS compilation and OpenStreetMap-referenced station/track geometry. Any adapted database derived from `cmrl.json` or `suburban.json` must remain open under ODbL (share-alike) with attribution.
2. **Government Open Data Licence – India (GODL-India)** — https://data.gov.in/government-open-data-license-india
   - Applies to station codes, entrances, CMRL fare rules, and suburban service days / Sunday trains sourced from **CUMTA (Chennai Unified Metropolitan Transport Authority)**.

## Required UI Attribution

> Transit data: © Reclaim Chennai / ChennaiGTFS (ODbL); station, fare & suburban service data from CUMTA (GODL-India); © OpenStreetMap contributors (ODbL). Unofficial scheduled compilation — verify current timings and fares with CMRL and Southern Railway.
