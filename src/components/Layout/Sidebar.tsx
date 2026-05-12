import { For, type Component } from "solid-js";
import {
  Image as ImageIcon,
  Wand2,
  Palette,
  Grid3x3,
  Pencil,
  Spline,
  Eraser,
  Download,
  PenTool,
  Save,
  FolderOpen,
  Layers,
  Settings as SettingsIcon,
} from "lucide-solid";
import { uiStore, setUiStore, type WizardPage } from "~/stores/uiStore";
import { project } from "~/stores/projectStore";
import { saveProject, openProject } from "~/lib/projectIO";
import { t } from "~/i18n";
import { Tooltip } from "~/components/Common/Tooltip";

interface NavItem {
  id: WizardPage;
  /** i18n key under `nav.*`. */
  key: string;
  Icon: Component<{ size?: number; class?: string }>;
}

const NAV: NavItem[] = [
  { id: "load-image", key: "nav.loadImage", Icon: ImageIcon },
  { id: "wizard-mode", key: "nav.wizardMode", Icon: Wand2 },
  { id: "palette-selection", key: "nav.paletteSelection", Icon: Palette },
  { id: "image-segmentation", key: "nav.imageSegmentation", Icon: Grid3x3 },
  { id: "edit-segmentation", key: "nav.editSegmentation", Icon: Pencil },
  { id: "path-smoothing", key: "nav.pathSmoothing", Icon: Spline },
  { id: "remove-background", key: "nav.removeBackground", Icon: Eraser },
  { id: "export-result", key: "nav.exportResult", Icon: Download },
  { id: "vector-editor", key: "nav.vectorEditor", Icon: PenTool },
  { id: "batch-processing", key: "nav.batchProcessing", Icon: Layers },
];

export const Sidebar: Component = () => {
  return (
    <aside
      class="vm-sidebar flex h-full w-56 shrink-0 flex-col border-r"
      style={{
        "background-color": "var(--vm-surface-2)",
        "border-color": "var(--vm-border)",
      }}
    >
      <nav class="flex flex-col gap-0.5 p-2">
        <For each={NAV}>
          {(item) => {
            const active = () => uiStore.currentPage === item.id;
            return (
              <button
                type="button"
                onClick={() => setUiStore("currentPage", item.id)}
                class="vm-nav-item group flex h-9 cursor-pointer items-center gap-3 rounded-md px-3 text-left text-[13px] transition-colors"
                classList={{ "vm-nav-active": active() }}
                style={{
                  "background-color": active() ? "var(--vm-surface-hover)" : "transparent",
                  color: active() ? "var(--vm-text)" : "var(--vm-text-muted)",
                }}
                onMouseEnter={(e) => {
                  if (!active()) e.currentTarget.style.backgroundColor = "var(--vm-surface-hover)";
                }}
                onMouseLeave={(e) => {
                  if (!active()) e.currentTarget.style.backgroundColor = "transparent";
                }}
              >
                <item.Icon size={16} />
                <span>{t(item.key)}</span>
              </button>
            );
          }}
        </For>
      </nav>
      <div class="flex-1" />
      <div class="flex flex-col gap-0.5 border-t p-2" style={{ "border-color": "var(--vm-border)" }}>
        <Tooltip label={t("nav.saveProject")} shortcut="save" placement="right">
          <ProjectButton
            Icon={Save}
            label={t("nav.saveProject")}
            hint="Ctrl+S"
            disabled={!project.source.path}
            onClick={() => {
              void saveProject().catch((e) => console.error(e));
            }}
          />
        </Tooltip>
        <Tooltip label={t("nav.openProject")} shortcut="open-project" placement="right">
          <ProjectButton
            Icon={FolderOpen}
            label={t("nav.openProject")}
            hint="Ctrl+Shift+O"
            onClick={() => {
              void openProject().catch((e) => console.error(e));
            }}
          />
        </Tooltip>
        <Tooltip label={t("nav.settings")} placement="right">
          <button
            type="button"
            onClick={() => setUiStore("currentPage", "settings")}
            class="flex h-9 w-full cursor-pointer items-center gap-3 rounded-md px-3 text-left text-[13px] transition-colors"
            style={{
              "background-color":
                uiStore.currentPage === "settings" ? "var(--vm-surface-hover)" : "transparent",
              color: "var(--vm-text-muted)",
            }}
          >
            <SettingsIcon size={16} />
            <span>{t("nav.settings")}</span>
          </button>
        </Tooltip>
      </div>
    </aside>
  );
};

const ProjectButton: Component<{
  Icon: Component<{ size?: number }>;
  label: string;
  hint: string;
  disabled?: boolean;
  onClick: () => void;
}> = (props) => {
  return (
    <button
      type="button"
      disabled={props.disabled}
      onClick={props.onClick}
      class="flex h-9 w-full items-center gap-3 rounded-md px-3 text-left text-[13px] transition-colors disabled:cursor-not-allowed disabled:opacity-50"
      classList={{ "cursor-pointer": !props.disabled }}
      style={{ "background-color": "transparent", color: "var(--vm-text-muted)" }}
      onMouseEnter={(e) => {
        if (!props.disabled) e.currentTarget.style.backgroundColor = "var(--vm-surface-hover)";
      }}
      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
    >
      <props.Icon size={16} />
      <span class="flex-1">{props.label}</span>
      <span class="text-[10px]" style={{ color: "var(--vm-text-faint)" }}>
        {props.hint}
      </span>
    </button>
  );
};
