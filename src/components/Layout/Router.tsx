import { Switch, Match, Suspense, lazy, type Component } from "solid-js";
import { uiStore } from "~/stores/uiStore";
import { LoadImagePage } from "~/pages/LoadImage";
import { WizardModePage } from "~/pages/WizardMode";
import { PaletteSelectionPage } from "~/pages/PaletteSelection";
import { ImageSegmentationPage } from "~/pages/ImageSegmentation";
import { EditSegmentationPage } from "~/pages/EditSegmentation";
import { PathSmoothingPage } from "~/pages/PathSmoothing";
import { RemoveBackgroundPage } from "~/pages/RemoveBackground";
import { ExportResultPage } from "~/pages/ExportResult";
import { BatchProcessingPage } from "~/pages/BatchProcessing";
import { SettingsPage } from "~/pages/Settings";
import { Placeholder } from "./Placeholder";

// paper.js (~250 KB) only ships when the user reaches the Vector
// Editor. See DECISIONS 043.
const VectorEditorPage = lazy(() => import("~/pages/VectorEditor"));

export const Router: Component = () => {
  return (
    <Switch fallback={<Placeholder title="Unknown page" />}>
      <Match when={uiStore.currentPage === "load-image"}>
        <LoadImagePage />
      </Match>
      <Match when={uiStore.currentPage === "wizard-mode"}>
        <WizardModePage />
      </Match>
      <Match when={uiStore.currentPage === "palette-selection"}>
        <PaletteSelectionPage />
      </Match>
      <Match when={uiStore.currentPage === "image-segmentation"}>
        <ImageSegmentationPage />
      </Match>
      <Match when={uiStore.currentPage === "edit-segmentation"}>
        <EditSegmentationPage />
      </Match>
      <Match when={uiStore.currentPage === "path-smoothing"}>
        <PathSmoothingPage />
      </Match>
      <Match when={uiStore.currentPage === "remove-background"}>
        <RemoveBackgroundPage />
      </Match>
      <Match when={uiStore.currentPage === "export-result"}>
        <ExportResultPage />
      </Match>
      <Match when={uiStore.currentPage === "vector-editor"}>
        <Suspense
          fallback={
            <Placeholder title="Loading Vector Editor…" subtitle="paper.js initialising" />
          }
        >
          <VectorEditorPage />
        </Suspense>
      </Match>
      <Match when={uiStore.currentPage === "batch-processing"}>
        <BatchProcessingPage />
      </Match>
      <Match when={uiStore.currentPage === "settings"}>
        <SettingsPage />
      </Match>
    </Switch>
  );
};
