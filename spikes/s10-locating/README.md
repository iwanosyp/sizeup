# S10 locating the job

Findings: `docs/spikes/s10-locating.md` (not in the public copy).

- `fetch.py`: Vicmap Address, roads and localities for a box, from the Vicmap open data WFS.
- `address.ts`: the matcher (text to point) as tested here. The app's copy, `app/src/address.ts`, is the current one: it adds crossings found by segment intersection, cross streets in a neighbouring locality, and dropping words in front of a road name.
- `evaluate.ts`: tests on addresses picked by a fixed seed from the data. No address is kept in the repo.
- `build_pack.py`: the address pack as SQLite, and its gzipped size; with a box, only that area (the app's pack).

```sh
python fetch.py 143.85,-38.15,144.25,-37.80 /tmp/s10
node --experimental-strip-types evaluate.ts /tmp/s10
python build_pack.py /tmp/s10 /tmp/s10/pack.sqlite
```
