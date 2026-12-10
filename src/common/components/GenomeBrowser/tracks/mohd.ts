import { hg38, type TrackCollection } from "@weng-lab/genomebrowser";

/**
 * MOHD track catalog.
 *
 * Genome Browser v1 shipped this catalog inside `@weng-lab/genomebrowser-ui` (as
 * `foldersByAssembly`). v2 made TrackSelect generic, so MOHD owns its catalog.
 *
 * The tracks are defined once, in ./collections: one generated track collection per ome, complete
 * with settings and metadata (see the README there). The genome browser app's Library reads the same
 * files. A page imports only the omes it shows, so each file is a chunk of its own and none sits in a
 * page's main bundle.
 */

export const MOHD_COLLECTION_ID = "human-mohd";

/** In the order the all-omes browser lists them. */
const OME_COLLECTIONS = {
  ATAC: () => import("./collections/atac.json"),
  RNA: () => import("./collections/rna.json"),
  WGBS: () => import("./collections/wgbs.json"),
};

export type MohdOme = keyof typeof OME_COLLECTIONS;

const MOHD_OMES = Object.keys(OME_COLLECTIONS) as MohdOme[];

/** Site first is a regroup away in the dialog's Group by field. */
const MOHD_GROUPING = ["Ome", "Site", "Sample ID"];

/** Qualified ID that TrackSelect and the track store use: `${collectionId}::${trackId}`. */
export function qualifyMohdTrackId(trackId: string) {
  return `${MOHD_COLLECTION_ID}::${trackId}`;
}

/**
 * The MOHD collection the Select Tracks dialog offers: every ome's tracks merged into one
 * collection, or one ome's on that ome's browser. The files' own collection fields are for the
 * Library; here the omes share one ID, so saved and default selections name tracks the same way on
 * every page.
 */
export async function loadMohdCollection(ome?: MohdOme): Promise<TrackCollection> {
  const files = await Promise.all((ome ? [ome] : MOHD_OMES).map((name) => OME_COLLECTIONS[name]()));

  return {
    version: 1,
    assembly: hg38.id,
    id: MOHD_COLLECTION_ID,
    label: "MOHD",
    description: "Public MOHD signal, methylation, and annotation tracks.",
    grouping: MOHD_GROUPING,
    // Asserted, not inferred: TypeScript's type for the JSON doesn't fit the format (it gives the
    // samples without an age `Age?: undefined`). The generator validates each file against the
    // genome browser before writing it, and TrackSelect validates the collection when it loads.
    tracks: files.flatMap((file) => (file.default as TrackCollection).tracks),
  };
}
