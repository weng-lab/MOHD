import type { AnyTrackInstance, TrackCollection, TrackStoreInstance } from "@weng-lab/genomebrowser";
import { TrackSortDialog, type TrackSortOption } from "@weng-lab/genomebrowser-ui";
import { AGE_BIN_LABELS } from "@/common/ageBins";
import { OmesList } from "@/common/types/globalTypes";
import type { MohdOme } from "../tracks";

/**
 * Each option reads a MOHD track's metadata. Tracks without the field - the genes track, and samples
 * the API records no age for - sort after the rest, in their current order.
 */

/** Cases first, then risk tiers from most to least, then controls, then those still pending; unlisted values follow. */
const STATUS_ORDER = ["case", "high risk", "low risk", "control", "pending"];

function textOf(track: AnyTrackInstance, field: string) {
  const value = track.metadata?.[field];
  return typeof value === "string" ? value : undefined;
}

/** A value's place in a fixed order, ignoring case; values outside it follow the listed ones. */
function rankIn(order: readonly string[], value: string | undefined) {
  if (value === undefined) return undefined;
  const index = order.findIndex((listed) => listed.toLowerCase() === value.toLowerCase());
  return index === -1 ? order.length : index;
}

function textOption(field: string): TrackSortOption {
  return { id: field, label: field, value: (track) => textOf(track, field) };
}

/**
 * Each file type's place: by ome, in the order the site lists omes, then by the file's place within
 * its ome. The collection lists every sample's files in their display order, so the order file types
 * first appear in is that order.
 */
function fileTypeRanks(collection: TrackCollection) {
  const ranks = new Map<string, number>();
  const filesPerOme = new Map<string, number>();

  for (const { metadata } of collection.tracks) {
    const fileType = metadata?.Description;
    const ome = metadata?.Ome;
    if (typeof fileType !== "string" || typeof ome !== "string" || ranks.has(fileType)) continue;

    const position = filesPerOme.get(ome) ?? 0;
    filesPerOme.set(ome, position + 1);
    // Fewer than a hundred files per ome, so the ome always outweighs the position.
    ranks.set(fileType, rankIn(OmesList, ome)! * 100 + position);
  }

  return ranks;
}

const STATUS_OPTION: TrackSortOption = {
  id: "Status",
  label: "Status",
  value: (track) => rankIn(STATUS_ORDER, textOf(track, "Status")),
};

const AGE_OPTION: TrackSortOption = {
  id: "Age",
  label: "Age",
  // Youngest first, by band.
  value: (track) => rankIn(AGE_BIN_LABELS, textOf(track, "Age")),
};

/** Options that can't separate a single ome's tracks are left off that ome's browser. */
function getSortOptions(mohdOme: MohdOme | undefined, mohdCollection: TrackCollection): TrackSortOption[] {
  const ranks = fileTypeRanks(mohdCollection);
  const fileTypeOption: TrackSortOption = {
    id: "File Type",
    label: "File Type",
    value: (track) => ranks.get(textOf(track, "Description") ?? ""),
  };

  return [
    textOption("Sample ID"),
    fileTypeOption,
    // Alphabetical: ATAC, RNA, WGBS, the order the picker lists them in.
    ...(mohdOme ? [] : [textOption("Ome")]),
    STATUS_OPTION,
    textOption("Site"),
    // Alphabetical order already puts "Prefer no answer" after female and male.
    textOption("Sex"),
    AGE_OPTION,
    // Only ATAC samples record a protocol.
    ...(!mohdOme || mohdOme === "ATAC" ? [textOption("Protocol")] : []),
  ];
}

export default function MohdSortDialog({
  mohdCollection,
  trackStore,
  open,
  onClose,
  mohdOme,
}: {
  mohdCollection: TrackCollection;
  trackStore: TrackStoreInstance;
  open: boolean;
  onClose: () => void;
  mohdOme: MohdOme | undefined;
}) {
  return (
    <TrackSortDialog
      trackStore={trackStore}
      open={open}
      onClose={onClose}
      options={getSortOptions(mohdOme, mohdCollection)}
    />
  );
}
