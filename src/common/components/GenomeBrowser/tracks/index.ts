import type { TrackCollection } from "@weng-lab/genomebrowser";
import { bigBedModule } from "@weng-lab/genomebrowser-tracks/bigbed";
import { bigWigModule } from "@weng-lab/genomebrowser-tracks/bigwig";
import { geneModule } from "@weng-lab/genomebrowser-tracks/gene";
import { methylCModule } from "@weng-lab/genomebrowser-tracks/methylc";
import { rulerModule } from "@weng-lab/genomebrowser-tracks/ruler";
import { genesCollection } from "./genes";
import { loadMohdCollection, type MohdOme } from "./mohd";
import { MohdMethylTooltip, MohdPeakTooltip, MohdSignalTooltip } from "./mohdTooltips";

/**
 * Track modules the browser can render. v2 core ships no track types of its
 * own, so every type used by a collection must be registered here. The MOHD
 * track types are the first-party modules with tooltips that name the sample.
 */
export const TRACK_MODULES = [
  { ...bigWigModule, tooltipComponent: MohdSignalTooltip } satisfies typeof bigWigModule,
  { ...bigBedModule, tooltipComponent: MohdPeakTooltip } satisfies typeof bigBedModule,
  { ...methylCModule, tooltipComponent: MohdMethylTooltip } satisfies typeof methylCModule,
  geneModule,
  rulerModule,
];

export const RULER_TRACK_ID = "ruler";

/** UCSC hg38 reference genome, served with byte-range and CORS support. */
const HG38_2BIT_URL = "https://hgdownload.soe.ucsc.edu/goldenpath/hg38/bigZips/hg38.2bit";

/**
 * v1 drew the coordinate ruler implicitly; v2 makes it an ordinary track.
 *
 * With a 2bit source the ruler also draws reference bases once the view is
 * zoomed in far enough — by default 15 SVG pixels per base, so roughly 90bp at
 * our widest track width. Broader views make no sequence request at all.
 */
export function createRulerTrack() {
  return rulerModule.create({
    base: { id: RULER_TRACK_ID, title: "Coordinates" },
    config: { sequenceUrl: HG38_2BIT_URL },
  });
}

export type TrackCollections = {
  collections: TrackCollection[];
  mohdCollection: TrackCollection;
  /**
   * Every qualified track ID these collections can resolve. TrackSelect
   * rejects unknown IDs, so a restored selection has to be filtered against
   * this before it is passed back in.
   */
  validTrackIds: ReadonlySet<string>;
};

const loading = new Map<MohdOme | "all", Promise<TrackCollections>>();

/**
 * Collections offered in the Select Tracks dialog, optionally scoped to one ome.
 *
 * Each scope loads once and every call returns the same promise, so a component
 * can read it with `use` and TrackSelect keeps the same collections: rebuilding
 * them re-parses every collection and can restart its initialization.
 */
export function loadTrackCollections(mohdOme?: MohdOme): Promise<TrackCollections> {
  const key = mohdOme ?? "all";
  const cached = loading.get(key);
  if (cached) return cached;

  const promise = loadMohdCollection(mohdOme).then((mohdCollection) => {
    const collections = [genesCollection, mohdCollection];

    return {
      collections,
      mohdCollection,
      validTrackIds: new Set(
        collections.flatMap((collection) => collection.tracks.map((track) => `${collection.id}::${track.base.id}`))
      ),
    };
  });

  // A load that failed, such as a chunk that didn't arrive, is tried again the next time the browser mounts.
  promise.catch(() => loading.delete(key));
  loading.set(key, promise);

  return promise;
}

export { GENCODE_BASIC_TRACK_ID, genesCollection } from "./genes";
export { MOHD_COLLECTION_ID, qualifyMohdTrackId } from "./mohd";
export type { MohdOme } from "./mohd";
