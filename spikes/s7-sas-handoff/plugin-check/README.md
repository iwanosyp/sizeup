# Plugin check

Runs the published launchnavigator plugin's own Android code on a simulated phone, to see which apps `availableApps()` reports and what the `GEO` option sends. Findings: `docs/spikes/s7-sas-handoff.md` (not in the public copy).

```
(cd ../../../examples/other-map-app && npm install)
gradle test
```
