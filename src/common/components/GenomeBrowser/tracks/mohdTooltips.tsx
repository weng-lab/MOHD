import type { TrackRuntimeContext, TrackTooltipComponent } from "@weng-lab/genomebrowser";
import { bigBedModule, type BigBedConfig, type BigBedRow } from "@weng-lab/genomebrowser-tracks/bigbed";
import { bigWigModule, type BigWigConfig } from "@weng-lab/genomebrowser-tracks/bigwig";
import {
  methylCModule,
  type MethylCConfig,
  type MethylCShowRows,
  type MethylCTooltipItem,
} from "@weng-lab/genomebrowser-tracks/methylc";
import {
  TrackTooltip,
  formatGenomicInterval,
  formatOptionalBedValue,
  formatSignalValue,
  type SignalPoint,
  type TrackTooltipRow,
} from "@weng-lab/genomebrowser-tracks/shared";
import { fieldsFor, groupOf, labelOf, type SampleGroups } from "@/common/sampleFields/fields";
import { OmesList, type OmesDataType } from "@/common/types/globalTypes";

/**
 * Hovering a MOHD track names its sample and the sample's metadata, as a point on the ome's PCA
 * does: the same fields, labeled the same way, under the module's own rows. The metadata is the
 * track's own, as the collection files wrote it (see collections/README.md), so it includes any edit
 * made in the track's settings.
 */

const isOme = (value: string | undefined): value is OmesDataType => OmesList.some((ome) => ome === value);

/** The hovered track's sample as a title and rows, or null for a track that names no MOHD sample. */
function sampleTooltip({ metadata }: TrackRuntimeContext<unknown>) {
  const text = (field: string) => {
    const value = metadata[field];
    return typeof value === "string" ? value : undefined;
  };

  const sampleId = text("Sample ID");
  const ome = text("Ome");
  if (!sampleId || !isOme(ome)) return null;

  const sample: SampleGroups = {
    sample_id: sampleId,
    // Every sample in the catalog is a participant's: each has a status, which QC material lacks.
    qc: false,
    site: text("Site"),
    status: text("Status"),
    sex: text("Sex"),
    protocol: text("Protocol"),
    age_bin: text("Age"),
  };

  return {
    title: sampleId,
    // The values are labels already, which labelOf keeps as they are; groupOf names a missing one Unknown.
    rows: fieldsFor(ome).map(({ key, label }): TrackTooltipRow => ({
      label,
      value: labelOf(key, groupOf(key, sample)),
    })),
  };
}

// The modules' own tooltips, for tracks that name no MOHD sample.
const BigWigTooltip = bigWigModule.tooltipComponent!;
const BigBedTooltip = bigBedModule.tooltipComponent!;
const MethylCTooltip = methylCModule.tooltipComponent!;

/** bigWig's row - the hovered pixel's maximum - then the sample's. */
const MohdSignalTooltip: TrackTooltipComponent<SignalPoint, BigWigConfig> = (props) => {
  const sample = sampleTooltip(props.context);
  if (!sample) return <BigWigTooltip {...props} />;

  return (
    <TrackTooltip
      title={sample.title}
      rows={[{ label: "Signal", value: formatSignalValue(props.item.max) }, ...sample.rows]}
    />
  );
};

/** bigBed's rows, with the peak's name moved down from the title to make way for the sample. */
const MohdPeakTooltip: TrackTooltipComponent<BigBedRow, BigBedConfig> = (props) => {
  const sample = sampleTooltip(props.context);
  if (!sample) return <BigBedTooltip {...props} />;

  const { item } = props;
  const name = formatOptionalBedValue(item.name);
  const strand = formatOptionalBedValue(item.strand);
  const score = formatOptionalBedValue(item.score);

  return (
    <TrackTooltip
      title={sample.title}
      rows={[
        ...(name ? [{ label: "Name", value: name }] : []),
        {
          label: "Location",
          value: formatGenomicInterval(item.start, item.end, formatOptionalBedValue(item.chromosome)),
        },
        ...(strand ? [{ label: "Strand", value: strand }] : []),
        ...(score ? [{ label: "Score", value: score }] : []),
        ...sample.rows,
      ]}
    />
  );
};

/** MethylC's channel rows, in the module's order: tooltipValues is indexed by position here. */
const METHYLC_CHANNELS: { key: keyof MethylCShowRows; label: string; channel: keyof MethylCConfig["colors"] }[] = [
  { key: "fwdCpg", label: "Plus CpG", channel: "cpg" },
  { key: "fwdChg", label: "Plus CHG", channel: "chg" },
  { key: "fwdChh", label: "Plus CHH", channel: "chh" },
  { key: "fwdDepth", label: "Plus depth", channel: "depth" },
  { key: "revCpg", label: "Minus CpG", channel: "cpg" },
  { key: "revChg", label: "Minus CHG", channel: "chg" },
  { key: "revChh", label: "Minus CHH", channel: "chh" },
  { key: "revDepth", label: "Minus depth", channel: "depth" },
];

const MohdMethylTooltip: TrackTooltipComponent<MethylCTooltipItem, MethylCConfig> = (props) => {
  const sample = sampleTooltip(props.context);
  if (!sample) return <MethylCTooltip {...props} />;

  const { item, context } = props;
  const channels = METHYLC_CHANNELS.flatMap(({ key, label, channel }, index): TrackTooltipRow[] =>
    item.showRows[key]
      ? [{ label, value: formatSignalValue(item.tooltipValues[index]?.max), color: context.config.colors[channel] }]
      : []
  );

  return (
    <TrackTooltip
      title={sample.title}
      rows={[...(channels.length ? channels : [{ label: "Channels", value: "None enabled" }]), ...sample.rows]}
    />
  );
};

// Only components leave this file, so Fast Refresh can swap it in place - index.ts builds the modules.
export { MohdMethylTooltip, MohdPeakTooltip, MohdSignalTooltip };
