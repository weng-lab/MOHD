# MOHD track collections

Generated, so don't hand-edit them. There's one track collection per ome, in the genome browser's
collection format (version 1):

| File        | Collection  | Tracks                                                                                         |
| ----------- | ----------- | ---------------------------------------------------------------------------------------------- |
| `atac.json` | `mohd-atac` | Four per sample: relaxed and stringent peaks (bigBed), fold-change and p-value signal (bigWig) |
| `rna.json`  | `mohd-rna`  | Four per sample: plus and minus strand × all and uniquely mapping reads (bigWig)               |
| `wgbs.json` | `mohd-wgbs` | One per sample: CpG methylation and coverage on both strands (methylC)                         |

Each track is complete: its type, display settings, file URLs and metadata. These files are the one
definition of MOHD's tracks, and two browsers read them:

- **MOHD's browser** (`../mohd.ts`) imports only the files a page shows, so each file is its own
  chunk. It merges the omes into a single `human-mohd` collection and qualifies the track IDs with
  that collection's ID.
- **The genome browser app's Library** imports the same files from GitHub at a pinned commit, so keep
  this path stable.

## Regenerating

```
yarn build-mohd-catalog <snapshotDir>
```

`<snapshotDir>` holds the manifests published by the data team, one per ome
(`atac_files_gb_updated.tsv`, `rna_files_gb_updated.tsv`, `wgbs_files_gb_updated.tsv`). The snapshot
itself isn't committed.

The manifests are read for the file set only. Each sample's metadata comes from the MOHD API
(`<ome>_metadata`), joined on sample ID, so the browser agrees with every other page: sex, site,
status, protocol (ATAC only) and age bin. The manifests carry sex, site, status and protocol columns
too, but they're published less often than the API is corrected, so the generator ignores them. The
API needs `MOHD_API_KEY` in `.env.local`, which the yarn script loads.

These cases are errors:

- a manifest sample the API doesn't have;
- one it records no sex, site, status or (ATAC) protocol for;
- a file no track would show;
- a collection that fails the genome browser's own validation.

A sample with no age recorded is a warning, and its tracks are written without `Age`. So are API
values with surrounding whitespace, which are trimmed.

## Shape

```jsonc
{
  "version": 1,
  "assembly": "hg38",
  "id": "mohd-atac",
  "label": "MOHD ATAC",
  "description": "…",
  "grouping": ["Site", "Sample ID"],
  "tracks": [
    {
      "type": "bigbed",
      "base": {
        "id": "MOHD_EA100001_peaks-FDR5_GRCh38_v0",
        "title": "ATAC MOHD_EA100001 Peaks at FDR < 0.05 threshold (relaxed)",
        "display": "dense",
        "height": 20,
        "color": "#02c7b9",
      },
      "config": { "url": "…", "bedSchema": "bed6" },
      "metadata": {
        "Description": "…",
        "Track Type": "Annotation",
        "Sample ID": "MOHD_EA100001",
        "Ome": "ATAC",
        "Site": "…",
        "Protocol": "…",
        "Sex": "Female",
        "Status": "Case",
        "Age": "30-39",
      },
    },
  ],
}
```

- **IDs:** a file's track ID is its filename without the extension. A methylC track combines a
  sample's files, so it takes the sample's stem, such as `MOHD_EB100001_DNAme_GRCh38_v0`.
- **Metadata:** keys are column labels, in the order the columns appear. Values are labeled as the
  site shows them (`Female`, `Prefer no answer`, `High risk`, `Buffy Coat`), so the tracks read the
  same anywhere they're copied. A field a sample has no value for is left off.
- **Grouping:** each file groups by site, then sample, since every track in a file is the same ome.
  MOHD's merged collection groups by ome first.
- **Layout:** one track per line, so a regenerated file's diff reads track by track.

The manifests list one row per _file_, but every per-file column can be derived from the sample ID
and the file's suffix, and every sample carries the same file set. The generator checks both
assumptions and writes nothing if either fails, so a snapshot that breaks them stops the build
instead of emitting wrong URLs. It also compares each manifest's header against the columns it
expects: a renamed column is an error, and a new one is a warning.
