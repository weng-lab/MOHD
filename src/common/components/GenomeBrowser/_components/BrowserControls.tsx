"use client";
import { Suspense, useState } from "react";
import { Box, LinearProgress } from "@mui/material";
import { createTheme, ThemeProvider, type Theme } from "@mui/material/styles";
import type { BrowserStoreInstance, TrackStoreInstance } from "@weng-lab/genomebrowser";
import { ControlToolbar, HighlightDialog } from "@weng-lab/genomebrowser-ui";
import type { MohdOme, TrackCollections } from "../tracks";
import TrackDialogs from "./TrackDialogs";

const ASSEMBLY = "GRCh38";

// Menu scroll locking changes the responsive browser's width and redraws its tracks.
const toolbarTheme = (theme: Theme) =>
  createTheme(theme, {
    components: {
      MuiSelect: { defaultProps: { MenuProps: { disableScrollLock: true } } },
    },
  });

/** Shown while the page's track collections load. It holds no space, so nothing moves when they arrive. */
function TracksLoading() {
  return (
    <Box sx={{ position: "relative", height: 0, width: "100%", maxWidth: 1440, mx: "auto" }}>
      <LinearProgress aria-label="Loading tracks" sx={{ position: "absolute", top: 4, left: 0, right: 0 }} />
    </Box>
  );
}

export default function BrowserControls({
  browserStore,
  trackStore,
  trackCollections,
  mohdOme,
  sessionStorageKey,
  defaultTrackIds,
  maxTracks,
}: {
  browserStore: BrowserStoreInstance;
  trackStore: TrackStoreInstance;
  trackCollections: Promise<TrackCollections>;
  mohdOme: MohdOme | undefined;
  sessionStorageKey: string;
  defaultTrackIds: readonly string[];
  maxTracks: number;
}) {
  const [highlightOpen, setHighlightOpen] = useState(false);
  const [trackSelectOpen, setTrackSelectOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);

  return (
    <>
      <Box
        sx={{
          width: "100%",
          maxWidth: 1440,
          mx: "auto",
          "& > [role='group']": { justifyContent: "space-evenly" },
        }}
      >
        <ThemeProvider theme={toolbarTheme}>
          <ControlToolbar
            browserStore={browserStore}
            search={{
              assembly: ASSEMBLY,
              graphqlUrl: "/api/screen-graphql",
              queries: ["Gene", "SNP", "cCRE", "Coordinate"],
            }}
            onManageHighlights={() => setHighlightOpen(true)}
            onSelectTracks={() => setTrackSelectOpen(true)}
            onSortTracks={() => setSortOpen(true)}
          />
        </ThemeProvider>
      </Box>
      <HighlightDialog browserStore={browserStore} open={highlightOpen} onClose={() => setHighlightOpen(false)} />
      <Suspense fallback={<TracksLoading />}>
        <TrackDialogs
          trackStore={trackStore}
          trackCollections={trackCollections}
          mohdOme={mohdOme}
          sessionStorageKey={sessionStorageKey}
          defaultTrackIds={defaultTrackIds}
          maxTracks={maxTracks}
          trackSelectOpen={trackSelectOpen}
          onTrackSelectClose={() => setTrackSelectOpen(false)}
          sortOpen={sortOpen}
          onSortClose={() => setSortOpen(false)}
        />
      </Suspense>
    </>
  );
}
