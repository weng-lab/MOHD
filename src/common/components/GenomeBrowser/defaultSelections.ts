import { GENCODE_BASIC_TRACK_ID, qualifyMohdTrackId } from "./tracks";

/**
 * Track IDs are the qualified `${collectionId}::${trackId}` form that
 * TrackSelect and the track store use.
 *
 * The session keys carry a version suffix. v1 and v2 persisted IDs in older
 * formats (v2's were `${sampleId}::${filename}`), so bumping the key discards
 * saved selections that can no longer resolve instead of silently dropping
 * tracks.
 */
const SESSION_KEY_VERSION = "v3";

function sessionKey(suffix?: string) {
  return ["mohd-browser-track-select", suffix, SESSION_KEY_VERSION].filter(Boolean).join("-");
}

const GENE_TRACK_IDS = [GENCODE_BASIC_TRACK_ID];

/**
 * A track's ID is its file's name without the extension; a methylation track
 * takes the sample's stem (see tracks/collections/README.md).
 */
function mohdTrackId(sampleId: string, fileName: string) {
  return qualifyMohdTrackId(`${sampleId}_${fileName}_GRCh38_v0`);
}

/** Every track a sample has in its ome. */
function atacTrackIds(sampleId: string) {
  return ["peaks-FDR5", "peaks-pseudorep", "signal-FC", "signal-pvalue"].map((file) => mohdTrackId(sampleId, file));
}

function rnaTrackIds(sampleId: string) {
  return ["signal-plus-all", "signal-minus-all", "signal-plus-unique", "signal-minus-unique"].map((file) =>
    mohdTrackId(sampleId, file)
  );
}

function wgbsTrackIds(sampleId: string) {
  // One methylation track covers all of a sample's context and strand files.
  return [mohdTrackId(sampleId, "DNAme")];
}

// Default sample per ome, shown on first load of its Genome Browser tab and, together, of the
// all-omes Genome Browser.
const ATAC_DEFAULT_SAMPLE_ID = "MOHD_EA100004";
const RNA_DEFAULT_SAMPLE_ID = "MOHD_ER100004";
const WGBS_DEFAULT_SAMPLE_ID = "MOHD_EB100004";

export const TRACK_SELECT_SESSION_KEY = sessionKey();

export const DEFAULT_SELECTED_TRACK_IDS: readonly string[] = [
  ...GENE_TRACK_IDS,
  ...atacTrackIds(ATAC_DEFAULT_SAMPLE_ID),
  ...rnaTrackIds(RNA_DEFAULT_SAMPLE_ID),
  ...wgbsTrackIds(WGBS_DEFAULT_SAMPLE_ID),
];

export const ATAC_TRACK_SELECT_SESSION_KEY = sessionKey("atac");

export const ATAC_DEFAULT_SELECTED_TRACK_IDS: readonly string[] = [
  ...GENE_TRACK_IDS,
  ...atacTrackIds(ATAC_DEFAULT_SAMPLE_ID),
];

export const WGBS_TRACK_SELECT_SESSION_KEY = sessionKey("wgbs");

export const WGBS_DEFAULT_SELECTED_TRACK_IDS: readonly string[] = [
  ...GENE_TRACK_IDS,
  ...wgbsTrackIds(WGBS_DEFAULT_SAMPLE_ID),
];

export const RNA_TRACK_SELECT_SESSION_KEY = sessionKey("rna");

export const RNA_DEFAULT_SELECTED_TRACK_IDS: readonly string[] = [
  ...GENE_TRACK_IDS,
  ...rnaTrackIds(RNA_DEFAULT_SAMPLE_ID),
];
