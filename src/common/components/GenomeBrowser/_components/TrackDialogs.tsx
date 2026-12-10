"use client";
import { use, useEffect, useState } from "react";
import type { TrackStoreInstance } from "@weng-lab/genomebrowser";
import { TrackSelect, type TrackSelectColumnOverrides } from "@weng-lab/genomebrowser-ui";
import { MOHD_COLLECTION_ID, type MohdOme, type TrackCollections } from "../tracks";
import { loadTrackIds, saveTrackIds } from "../trackSelectStorage";
import MohdSortDialog from "./MohdSortDialog";

/** The description tells a sample's files apart, and the default width cuts it to a few letters. */
const COLUMN_OVERRIDES: TrackSelectColumnOverrides = { [MOHD_COLLECTION_ID]: { Description: { width: 320 } } };

/**
 * The dialogs that need the page's track collections, which load after the page does: render it
 * under Suspense. TrackSelect adds the default or saved tracks when it mounts, so the tracks appear
 * once the collections arrive.
 */
export default function TrackDialogs({
  trackStore,
  trackCollections,
  mohdOme,
  sessionStorageKey,
  defaultTrackIds,
  maxTracks,
  trackSelectOpen,
  onTrackSelectClose,
  sortOpen,
  onSortClose,
}: {
  trackStore: TrackStoreInstance;
  /** From loadTrackCollections, which returns the same promise for a page every time. */
  trackCollections: Promise<TrackCollections>;
  mohdOme: MohdOme | undefined;
  /** sessionStorage key used to persist the user's track selection; keep unique per browser instance. */
  sessionStorageKey: string;
  defaultTrackIds: readonly string[];
  maxTracks: number;
  trackSelectOpen: boolean;
  onTrackSelectClose: () => void;
  sortOpen: boolean;
  onSortClose: () => void;
}) {
  const { collections, mohdCollection, validTrackIds } = use(trackCollections);
  const [restoredTrackIds, setRestoredTrackIds] = useState<readonly string[] | undefined>(undefined);

  // Restore the saved selection after mount. Reading sessionStorage while
  // rendering would disagree with what the server rendered, so — as with the
  // download tray — the restore has to land one paint late.
  // react-doctor-disable-next-line react-doctor/rendering-hydration-no-flicker
  useEffect(() => {
    // Deliberate: a lazy useState initializer would read storage during render.
    // react-doctor-disable-next-line react-hooks-js/set-state-in-effect
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRestoredTrackIds(loadTrackIds(sessionStorageKey, validTrackIds, maxTracks));
  }, [sessionStorageKey, validTrackIds, maxTracks]);

  return (
    <>
      <TrackSelect
        trackCollections={collections}
        useTrackStore={trackStore}
        initialTrackIds={restoredTrackIds}
        defaultTrackIds={defaultTrackIds}
        onCommittedTrackIds={(trackIds) => saveTrackIds(sessionStorageKey, trackIds)}
        maxTracks={maxTracks}
        columnOverrides={COLUMN_OVERRIDES}
        open={trackSelectOpen}
        onClose={onTrackSelectClose}
        title="Select Tracks"
      />
      <MohdSortDialog
        mohdCollection={mohdCollection}
        mohdOme={mohdOme}
        trackStore={trackStore}
        open={sortOpen}
        onClose={onSortClose}
      />
    </>
  );
}
