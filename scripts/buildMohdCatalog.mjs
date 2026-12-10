/**
 * Builds the MOHD genome browser's track collections from the published file manifests and the
 * MOHD API.
 *
 * Usage:
 *   yarn build-mohd-catalog <snapshotDir>
 *
 * `snapshotDir` holds the per-ome TSVs as published by the data team
 * (`<ome>_files_gb_updated.tsv`). Output is one track collection per ome under
 * src/common/components/GenomeBrowser/tracks/collections/, in the genome browser's collection
 * format (version 1). Each track is complete - type, settings, URLs and metadata - so the files are
 * the one definition of MOHD's tracks: MOHD's browser loads them as they are, and the genome browser
 * app's Library imports the same files.
 *
 * The manifests say which files each sample has; the API says who the sample is. Its sex, site,
 * status, protocol (ATAC only) and age bin are read from the API's `<ome>_metadata` and joined on
 * sample ID, so the browser agrees with every other page. The manifests carry sex, site, status and
 * protocol too, but they're published less often than the API is corrected - the Sep 2026 snapshot
 * still had three participants' case/control status the API had since changed - so those columns
 * are ignored. Only the API's age bins are stored - raw age is never fetched. The API needs
 * MOHD_API_KEY, which the yarn script loads from .env.local.
 *
 * The manifests list one row per FILE, but every per-file column is derivable: filename is
 * `${sample_id}_${suffix}`, url is `${BASE}/${downloadPath}/${sample_id}/${filename}`, and file_type
 * is a function of the suffix alone. Every sample also carries the identical set of files. Those
 * properties are assumptions about the upstream data, so each one is asserted below, as is every
 * collection against the genome browser's own validation. A snapshot that breaks them fails the
 * build loudly rather than silently dropping files.
 */

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { hg38, validateTrackCollection } from "@weng-lab/genomebrowser";
import { bigBedModule } from "@weng-lab/genomebrowser-tracks/bigbed";
import { bigWigModule } from "@weng-lab/genomebrowser-tracks/bigwig";
import { methylCModule } from "@weng-lab/genomebrowser-tracks/methylc";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(REPO_ROOT, "src/common/components/GenomeBrowser/tracks/collections");
const BASE_URL = "https://downloads.mohdconsortium.org";
const MOHD_API_URL = JSON.parse(readFileSync(join(REPO_ROOT, "src/common/config.json"), "utf8")).API.MOHDAPI;

/** The modules the collections' tracks use, which they're validated against. */
const TRACK_MODULES = [bigWigModule, bigBedModule, methylCModule];

/** The bins the API groups ages into - see src/common/ageBins.ts. */
const AGE_BINS = new Set(["8-12", "13-18", "18-29", "30-39", "40-49", "50-59", "60-69", "70-79", "80+"]);

/** The manifest columns the catalog is built from, whatever the ome. */
const FILE_COLUMNS = ["sample_id", "filename", "file_type", "open_access", "url"];

/** Sample metadata the manifests also carry, which is read from the API instead - see the top of this file. */
const IGNORED_COLUMNS = ["sex", "site", "status", "protocol"];

/**
 * Per ome: where its files are, the sample metadata read from the API, and its collection.
 *
 * `fileOrder` is the order a sample's files are listed in, by filename prefix; unlisted files follow
 * alphabetically. Tracks are written sample by sample in this order, which is the order TrackSelect
 * lists them and adds them to the browser.
 */
const OMES = [
  {
    ome: "atac",
    label: "ATAC",
    color: "#02c7b9",
    downloadPath: "2_ATAC",
    sampleFields: ["sex", "site", "status", "protocol"],
    fileOrder: ["peaks-FDR5", "peaks-pseudorep", "signal-FC", "signal-pvalue"],
    collection: {
      id: "mohd-atac",
      label: "MOHD ATAC",
      description: "Chromatin accessibility peaks and signal from MOHD ATAC-seq samples.",
    },
  },
  {
    ome: "rna",
    label: "RNA",
    color: "#00aa00",
    downloadPath: "3_RNA",
    sampleFields: ["sex", "site", "status"],
    fileOrder: ["signal-plus-all", "signal-plus-unique", "signal-minus-all", "signal-minus-unique"],
    collection: {
      id: "mohd-rna",
      label: "MOHD RNA",
      description: "Stranded RNA-seq signal from MOHD samples, from all reads and from uniquely mapping reads.",
    },
  },
  {
    ome: "wgbs",
    label: "WGBS",
    color: "#648bd8",
    downloadPath: "1_WGBS",
    sampleFields: ["sex", "site", "status"],
    fileOrder: [],
    collection: {
      id: "mohd-wgbs",
      label: "MOHD WGBS",
      description: "CpG methylation and coverage from MOHD whole-genome bisulfite sequencing samples.",
    },
  },
];

/**
 * How TrackSelect first groups each collection, outermost first: every track in a file is the same
 * ome, so the ome isn't a level. MOHD's own browser merges the omes and groups by ome first.
 */
const GROUPING = ["Site", "Sample ID"];

/** Track defaults carried over from the v1 folder definitions. */
const BIGWIG_BASE = { display: "full", height: 30 };
const BIGBED_BASE = { display: "dense", height: 20 };

/**
 * MOHD's bigBed files are MACS3 narrowPeak (BED6+4), so columns 7-10 are signalValue, pValue,
 * qValue, and the summit offset.
 *
 * The module's default schema is bed9, which reads columns 7-9 as thickStart, thickEnd, and itemRgb.
 * The first two coerce from the float values without complaint, but qValue then fails itemRgb's
 * `R,G,B` pattern and the track renders a validation error in place of its peaks. Parsing as bed6
 * stops at strand and leaves the four peak columns in `BigBedRow.fields`.
 *
 * The files are written as `bed3+7` (definedFieldCount 3, no narrowPeak autoSql), so nothing in the
 * header identifies the layout - it has to be stated here.
 */
const BIGBED_SCHEMA = "bed6";

const WGBS_DESCRIPTION = "DNA methylation (CpG) and coverage";

/**
 * Half of v1's 75px: this release publishes CpG and coverage only, so each strand renders two
 * channel rows rather than four.
 */
const METHYLC_BASE = { display: "split", height: 50 };
const METHYLC_COLORS = { cpg: "#648bd8", chg: "#ff944d", chh: "#ff00ff", depth: "#525252" };

/** Methylation is a fraction at each CpG; without a fixed range the track stretches 0.2 to full height. */
const METHYLC_RANGE = { min: 0, max: 1 };

/**
 * Filename marker identifying each MethylC channel. CHG and CHH are not part of this release; their
 * lookups find nothing and the channel's URL is left empty, which the module skips without issuing a
 * request. Reinstating those files is therefore a data-only change. CpG and coverage are required.
 */
const METHYLC_CHANNEL_MARKERS = {
  plusStrand: { cpg: "DNAme-CpG-plus", chg: "DNAme-CHG-plus", chh: "DNAme-CHH-plus", depth: "coverage-plus" },
  minusStrand: { cpg: "DNAme-CpG-minus", chg: "DNAme-CHG-minus", chh: "DNAme-CHH-minus", depth: "coverage-minus" },
};
const REQUIRED_METHYLC_CHANNELS = ["cpg", "depth"];

const capitalize = (value) => value.charAt(0).toUpperCase() + value.slice(1);

/**
 * API values as the site shows them, so the collections read the same in MOHD's browser and in the
 * genome browser app. Keep in step with labelOf in src/common/sampleFields/fields.ts and
 * VALUE_LABEL_OVERRIDES in src/common/colors.ts.
 */
const VALUE_LABELS = {
  sex: (value) => (value === "prefer_not_to_answer" ? "Prefer no answer" : capitalize(value)),
  site: (value) => value,
  status: capitalize,
  protocol: (value) => value.replace(/ method$/, ""),
};

const problems = [];
const warnings = [];

function check(condition, message) {
  if (!condition) problems.push(message);
}

/**
 * Columns are read by name, so a renamed or dropped column would otherwise read as `undefined` for
 * every row — which looks uniform and non-empty to the checks below, and silently omits the field
 * from the emitted JSON. Compare the header up front instead, and say exactly what moved.
 */
function checkHeader(ome, header) {
  const actual = new Set(header);
  const missing = FILE_COLUMNS.filter((column) => !actual.has(column));
  const extra = header.filter((column) => !FILE_COLUMNS.includes(column) && !IGNORED_COLUMNS.includes(column));

  check(
    missing.length === 0,
    `${ome}: manifest is missing expected column(s): ${missing.join(", ")}. ` +
      `Header is: ${header.join(", ")}. Update FILE_COLUMNS if the rename is intentional.`
  );

  if (extra.length > 0) {
    warnings.push(`${ome}: manifest has new column(s) not carried into the catalog: ${extra.join(", ")}`);
  }
}

function parseTsv(path, onHeader) {
  const lines = readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.length > 0);
  const header = lines[0].split("\t");
  onHeader(header);

  return lines.slice(1).map((line) => {
    const cells = line.split("\t");
    check(cells.length === header.length, `${path}: expected ${header.length} columns, got ${cells.length}`);
    return Object.fromEntries(header.map((column, index) => [column, cells[index] ?? ""]));
  });
}

/** The part of a filename after the sample ID, e.g. "signal-FC_GRCh38_v0.bigWig". */
function fileSuffix(row) {
  return row.filename.slice(row.sample_id.length + 1);
}

/** Sample ID -> the sample's metadata row, for every sample the API has for the ome. */
async function fetchMetadata({ ome, sampleFields }) {
  const response = await fetch(MOHD_API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.MOHD_API_KEY}` },
    body: JSON.stringify({ query: `{ ${ome}_metadata { sample_id ${sampleFields.join(" ")} age_bin } }` }),
  });
  const body = await response.json().catch(() => ({}));

  if (!response.ok || body.errors || !body.data) {
    throw new Error(`${ome}: metadata query failed (HTTP ${response.status}): ${JSON.stringify(body.errors ?? body)}`);
  }

  return new Map(body.data[`${ome}_metadata`].map((row) => [row.sample_id, row]));
}

/** Files in the ome's display order: listed prefixes first, the rest alphabetically. */
function orderFiles(files, fileOrder) {
  const rankOf = (file) => {
    const index = fileOrder.findIndex((prefix) => file.suffix.startsWith(prefix));
    return index === -1 ? fileOrder.length : index;
  };

  return [...files].sort((a, b) => rankOf(a) - rankOf(b) || a.suffix.localeCompare(b.suffix));
}

const MODULE_BY_EXTENSION = { ".bigWig": "bigwig", ".bigBed": "bigbed" };

function extensionOf(suffix) {
  return suffix.slice(suffix.lastIndexOf("."));
}

/**
 * Keys are the grid's column labels, in the order the columns appear: a collection UI makes a column
 * of each key, in the order the tracks first use them. Fields a sample has no value for are left off.
 */
function toMetadata(omeConfig, sample, description, trackType) {
  return {
    Description: description,
    "Track Type": trackType,
    "Sample ID": sample.id,
    Ome: omeConfig.label,
    Site: sample.site,
    ...(sample.protocol ? { Protocol: sample.protocol } : {}),
    Sex: sample.sex,
    Status: sample.status,
    ...(sample.ageBin ? { Age: sample.ageBin } : {}),
  };
}

function fileUrl(omeConfig, sampleId, suffix) {
  return `${BASE_URL}/${omeConfig.downloadPath}/${sampleId}/${sampleId}_${suffix}`;
}

/** One track per file. The ID is the filename without its extension, which carries the version. */
function fileTracks(omeConfig, sample, files) {
  return files.map((file) => {
    const type = MODULE_BY_EXTENSION[extensionOf(file.suffix)];
    const isAnnotation = type === "bigbed";

    return {
      type,
      base: {
        id: `${sample.id}_${file.suffix.slice(0, -extensionOf(file.suffix).length)}`,
        // The ome leads because the omes' signal files are named much alike.
        title: `${omeConfig.label} ${sample.id} ${file.fileType}`,
        ...(isAnnotation ? BIGBED_BASE : BIGWIG_BASE),
        color: omeConfig.color,
      },
      config: {
        url: fileUrl(omeConfig, sample.id, file.suffix),
        ...(isAnnotation ? { bedSchema: BIGBED_SCHEMA } : {}),
      },
      metadata: toMetadata(omeConfig, sample, file.fileType, isAnnotation ? "Annotation" : "Signal"),
    };
  });
}

/**
 * The suffix every file of the ome ends in after its name, without the extension: "_GRCh38_v0".
 * A sample's methylation track combines several files, so its ID is built from it.
 */
function sharedSuffixEnd(ome, files) {
  const ends = new Set(
    files.map((file) => file.suffix.slice(file.suffix.indexOf("_"), -extensionOf(file.suffix).length))
  );
  check(ends.size === 1, `${ome}: files don't share one suffix after their name: ${[...ends].join(", ")}`);
  return [...ends][0];
}

/**
 * WGBS files are grouped per sample: one MethylC track covers both strands across every published
 * context plus coverage. Its ID is the sample's stem, e.g. "MOHD_EB100001_DNAme_GRCh38_v0".
 */
function methylTrack(omeConfig, sample, files, suffixEnd) {
  const channelUrls = (markers) =>
    Object.fromEntries(
      Object.entries(markers).map(([channel, marker]) => {
        const file = files.find((candidate) => candidate.suffix.startsWith(marker));
        return [channel, { url: file ? fileUrl(omeConfig, sample.id, file.suffix) : "" }];
      })
    );

  return {
    type: "methylc",
    base: {
      id: `${sample.id}_DNAme${suffixEnd}`,
      title: `${omeConfig.label} ${sample.id} ${WGBS_DESCRIPTION}`,
      ...METHYLC_BASE,
      color: omeConfig.color,
    },
    config: {
      urls: {
        plusStrand: channelUrls(METHYLC_CHANNEL_MARKERS.plusStrand),
        minusStrand: channelUrls(METHYLC_CHANNEL_MARKERS.minusStrand),
      },
      colors: METHYLC_COLORS,
      maskCpgByCoverage: true,
      range: METHYLC_RANGE,
    },
    metadata: toMetadata(omeConfig, sample, WGBS_DESCRIPTION, "Methylation"),
  };
}

/** Every file of the ome must become a track: a file no rule places would otherwise drop silently. */
function checkFilesPlaced(omeConfig, files) {
  if (omeConfig.ome === "wgbs") {
    const markers = Object.values(METHYLC_CHANNEL_MARKERS).flatMap(Object.values);
    for (const file of files) {
      check(
        markers.some((marker) => file.suffix.startsWith(marker)),
        `wgbs: ${file.suffix} matches no MethylC channel`
      );
    }
    for (const [strand, channels] of Object.entries(METHYLC_CHANNEL_MARKERS)) {
      for (const channel of REQUIRED_METHYLC_CHANNELS) {
        check(
          files.some((file) => file.suffix.startsWith(channels[channel])),
          `wgbs: no ${strand} ${channel} file (${channels[channel]})`
        );
      }
    }
    return;
  }

  for (const file of files) {
    check(
      MODULE_BY_EXTENSION[extensionOf(file.suffix)] !== undefined,
      `${omeConfig.ome}: ${file.suffix} is neither a bigWig nor a bigBed file`
    );
  }
}

/**
 * The API's value for a sample field, without surrounding whitespace: it has sent some with a
 * trailing space ("pending ", Dec 2026), which would otherwise be a value of its own.
 */
function apiValue(field, value, padded) {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (trimmed !== value) padded.add(`${field} "${value}"`);
  return trimmed;
}

function buildOme(omeConfig, snapshotDir, metadata) {
  const { ome, downloadPath, sampleFields } = omeConfig;
  const rows = parseTsv(join(snapshotDir, `${ome}_files_gb_updated.tsv`), (header) => checkHeader(ome, header));
  const rowsBySample = new Map();

  for (const row of rows) {
    // Files behind an access request must not reach a public catalog.
    check(row.open_access === "True", `${ome}/${row.filename}: open_access is "${row.open_access}", not True`);
    check(row.filename.startsWith(`${row.sample_id}_`), `${ome}/${row.filename}: does not start with its sample ID`);

    const expectedUrl = `${BASE_URL}/${downloadPath}/${row.sample_id}/${row.filename}`;
    check(row.url === expectedUrl, `${ome}/${row.filename}: url is ${row.url}, expected ${expectedUrl}`);

    const existing = rowsBySample.get(row.sample_id);
    if (existing) existing.push(row);
    else rowsBySample.set(row.sample_id, [row]);
  }

  // Tracks are built from one file set for the whole ome, so every sample must carry it in full.
  const firstSampleRows = rowsBySample.values().next().value ?? [];
  const files = firstSampleRows
    .map((row) => ({ suffix: fileSuffix(row), fileType: row.file_type }))
    .sort((a, b) => a.suffix.localeCompare(b.suffix));
  const fileSetKey = JSON.stringify(files);

  checkFilesPlaced(omeConfig, files);
  const orderedFiles = orderFiles(files, omeConfig.fileOrder);
  const suffixEnd = ome === "wgbs" ? sharedSuffixEnd(ome, files) : undefined;

  const samples = [];
  const ageless = [];
  const padded = new Set();

  for (const [sampleId, sampleRows] of rowsBySample) {
    const sampleFiles = sampleRows
      .map((row) => ({ suffix: fileSuffix(row), fileType: row.file_type }))
      .sort((a, b) => a.suffix.localeCompare(b.suffix));

    check(
      JSON.stringify(sampleFiles) === fileSetKey,
      `${ome}/${sampleId}: file set differs from the ome's file set — the shared-file-set assumption no longer holds`
    );

    const apiRow = metadata.get(sampleId);
    check(apiRow !== undefined, `${ome}/${sampleId}: not in the API's ${ome}_metadata, so it has no metadata`);
    if (!apiRow) continue;

    const sample = { id: sampleId };

    for (const field of sampleFields) {
      const value = apiValue(field, apiRow[field], padded);
      check(value != null && value !== "", `${ome}/${sampleId}: the API records no ${field}`);
      sample[field] = VALUE_LABELS[field](value ?? "");
    }

    // Left off where the API records none, as protocol is on the omes without one.
    const ageBin = apiValue("age_bin", apiRow.age_bin, padded);
    check(ageBin == null || AGE_BINS.has(ageBin), `${ome}/${sampleId}: unrecognized age bin "${ageBin}"`);
    if (ageBin == null) ageless.push(sampleId);
    else sample.ageBin = ageBin;

    samples.push(sample);
  }

  if (padded.size > 0) {
    warnings.push(`${ome}: trimmed surrounding whitespace from API values: ${[...padded].join(", ")}`);
  }

  if (ageless.length > 0) {
    warnings.push(`${ome}: ${ageless.length} sample(s) with no age recorded: ${ageless.join(", ")}`);
  }

  samples.sort((a, b) => a.id.localeCompare(b.id));

  const tracks = samples.flatMap((sample) =>
    ome === "wgbs" ? [methylTrack(omeConfig, sample, files, suffixEnd)] : fileTracks(omeConfig, sample, orderedFiles)
  );

  const collection = {
    version: 1,
    assembly: hg38.id,
    ...omeConfig.collection,
    grouping: GROUPING,
    tracks,
  };

  try {
    validateTrackCollection(collection, TRACK_MODULES);
  } catch (error) {
    problems.push(`${ome}: the collection fails the genome browser's validation: ${error.message}`);
  }

  return { ome, outFile: `${ome}.json`, fileCount: rows.length, sampleCount: samples.length, collection };
}

/**
 * Collection fields indented, then one track per line, so a regenerated file's diff reads track by
 * track rather than as thousands of lines of nesting.
 */
function formatCollection({ tracks, ...fields }) {
  const head = JSON.stringify(fields, null, 2).slice(0, -2);
  const lines = tracks.map((track) => `    ${JSON.stringify(track)}`).join(",\n");
  return `${head},\n  "tracks": [\n${lines}\n  ]\n}\n`;
}

if (!process.argv[2]) {
  console.error(
    "Usage: node scripts/buildMohdCatalog.mjs <snapshotDir>\n\n" +
      "  <snapshotDir>  directory holding the published manifests, one per ome:\n" +
      OMES.map(({ ome }) => `                   ${ome}_files_gb_updated.tsv`).join("\n") +
      "\n\nThe snapshot is not committed; get the current one from the data team."
  );
  process.exit(2);
}

const snapshotDir = resolve(process.argv[2]);

if (!existsSync(snapshotDir)) {
  console.error(`No such directory: ${snapshotDir}`);
  process.exit(2);
}

if (!process.env.MOHD_API_KEY) {
  console.error("MOHD_API_KEY is not set. Run through `yarn build-mohd-catalog`, which loads .env.local.");
  process.exit(2);
}

console.log(`Reading files from the manifests in ${snapshotDir}, sample metadata from ${MOHD_API_URL}\n`);

const metadataByOme = await Promise.all(OMES.map(fetchMetadata));
const built = OMES.map((config, index) => buildOme(config, snapshotDir, metadataByOme[index]));
const formatted = built.map(({ collection }) => formatCollection(collection));

built.forEach(({ ome, collection }, index) => {
  check(
    isDeepStrictEqual(JSON.parse(formatted[index]), collection),
    `${ome}: the written JSON doesn't read back the same`
  );
});

if (problems.length > 0) {
  console.error(`${problems.length} problem(s) found — nothing written:\n`);
  for (const problem of problems.slice(0, 40)) console.error(`  - ${problem}`);
  if (problems.length > 40) console.error(`  ...and ${problems.length - 40} more`);
  process.exit(1);
}

if (warnings.length > 0) {
  console.warn(`${warnings.length} warning(s):`);
  for (const warning of warnings) console.warn(`  - ${warning}`);
  console.warn("");
}

mkdirSync(OUT_DIR, { recursive: true });

built.forEach(({ outFile, fileCount, sampleCount, collection }, index) => {
  const json = formatted[index];
  writeFileSync(join(OUT_DIR, outFile), json);
  const digest = createHash("sha256").update(json).digest("hex").slice(0, 12);
  console.log(
    `${outFile.padEnd(10)} ${String(sampleCount).padStart(4)} samples  ${String(fileCount).padStart(5)} files  ` +
      `${String(collection.tracks.length).padStart(5)} tracks  ${(json.length / 1024).toFixed(0).padStart(5)} KiB  ` +
      `sha256:${digest}`
  );
});
