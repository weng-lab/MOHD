"use client";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Stack, useMediaQuery } from "@mui/system";
import { ScreenApolloWrapper } from "@/common/apollo/apollo-wrapper";
import { GenomeBrowser, createBrowserStore, createTrackStore } from "@weng-lab/genomebrowser";
import BrowserControls from "./_components/BrowserControls";
import DomainDisplay from "./_components/DomainDisplay";
import { DEFAULT_BROWSER_STATE } from "./defaultBrowserState";
import { REGION_PARAM, formatRegion, parseRegionParam } from "./regionParam";
import {
  GENCODE_BASIC_TRACK_ID,
  RULER_TRACK_ID,
  TRACK_MODULES,
  createRulerTrack,
  loadTrackCollections,
  type MohdOme,
} from "./tracks";

const MAX_TRACKS = 30;

export type GenomeBrowserViewProps = {
  /** Tracks selected by default when the browser first loads (and no session-stored selection exists). */
  initialSelectedIds: readonly string[];
  /** sessionStorage key used to persist the user's track selection; keep unique per browser instance. */
  sessionStorageKey: string;
  /** Restricts the MOHD collection (in the browser tracks and the Select Tracks dialog) to a single ome's experiments. */
  mohdOme?: MohdOme;
};

/** Opens on the region in ?region= when there is one (see regionParam.ts). */
export default function GenomeBrowserView(props: GenomeBrowserViewProps) {
  // The address isn't known when the page is prerendered, so the static HTML holds the browser at
  // its default region. Client navigations have the address already and never show the fallback.
  return (
    <Suspense fallback={<Browser {...props} regionParam={null} />}>
      <LinkedBrowser {...props} />
    </Suspense>
  );
}

function LinkedBrowser(props: GenomeBrowserViewProps) {
  return <Browser {...props} regionParam={useSearchParams().get(REGION_PARAM)} />;
}

function Browser({
  initialSelectedIds,
  sessionStorageKey,
  mohdOme,
  regionParam,
}: GenomeBrowserViewProps & { regionParam: string | null }) {
  const [useBrowserStore] = useState(() =>
    createBrowserStore({
      ...DEFAULT_BROWSER_STATE,
      region: parseRegionParam(regionParam) ?? DEFAULT_BROWSER_STATE.region,
    })
  );

  // A link followed while the browser is open, such as a gene from the header search, moves the view
  // rather than remounting the browser. Keyed on the string, so a re-render can't snap a pan back.
  useEffect(() => {
    const linked = parseRegionParam(regionParam);
    const { region, setRegion } = useBrowserStore.getState();
    if (linked && formatRegion(linked) !== formatRegion(region)) setRegion(linked);
  }, [regionParam, useBrowserStore]);

  // The address follows the view, so a reload or a copied link opens where the user is, and a link
  // back to a region they've panned away from changes the parameter, which the effect above needs.
  // Regions commit once per pan or zoom, not per frame, which keeps this under replaceState's limits.
  useEffect(
    () =>
      useBrowserStore.subscribe(({ region }, previous) => {
        if (region === previous.region) return;
        // Rather than router.replace: Next keeps useSearchParams in step, with no server round trip.
        window.history.replaceState(null, "", `?${REGION_PARAM}=${formatRegion(region)}`);
      }),
    [useBrowserStore]
  );

  // v2 core ships no track types of its own, and the coordinate ruler is now an
  // ordinary (pinned) track rather than browser chrome.
  const [useTrackStore] = useState(() =>
    createTrackStore({
      modules: TRACK_MODULES,
      tracks: [createRulerTrack()],
      // The genes track holds none of the fields the sort dialog offers, so unpinned it would sort
      // to the bottom every time. A pin outlasts the track being removed and added again, and people
      // can unpin it from its settings.
      pinnedTrackIds: [RULER_TRACK_ID, GENCODE_BASIC_TRACK_ID],
    })
  );

  const isMedium = useMediaQuery("(max-width:900px)");
  const isSmall = useMediaQuery("(max-width:600px)");
  const trackWidth = isSmall ? 550 : isMedium ? 950 : 1400;
  const titleSize = isSmall ? 18 : isMedium ? 14 : 12;
  const fontSize = titleSize - 2;

  useEffect(() => {
    const current = useBrowserStore.getState();

    if (current.trackWidth === trackWidth && current.titleSize === titleSize && current.fontSize === fontSize) {
      return;
    }

    useBrowserStore.setState({ trackWidth, titleSize, fontSize });
  }, [trackWidth, titleSize, fontSize, useBrowserStore]);

  return (
    <ScreenApolloWrapper>
      <Stack sx={{ overflow: "hidden", px: { xs: 2, md: 4, lg: 6 }, py: 2 }}>
        <BrowserControls
          browserStore={useBrowserStore}
          trackStore={useTrackStore}
          // The page's omes load after it does; the same promise on every render.
          trackCollections={loadTrackCollections(mohdOme)}
          mohdOme={mohdOme}
          sessionStorageKey={sessionStorageKey}
          defaultTrackIds={initialSelectedIds}
          maxTracks={MAX_TRACKS}
        />
        <DomainDisplay useBrowserStore={useBrowserStore} />
        <GenomeBrowser browserStore={useBrowserStore} trackStore={useTrackStore} />
      </Stack>
    </ScreenApolloWrapper>
  );
}
