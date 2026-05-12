import { Show, For, createSignal, createEffect, onMount, onCleanup, type Component } from "solid-js";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { convertFileSrc } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { ImagePlus, FolderOpen, ClipboardPaste, Layers, X, ImageIcon, ChevronRight } from "lucide-solid";
import { ipc, type IngestedImage } from "~/lib/ipc";
import { recents, loadRecents, refreshRecents, removeRecent } from "~/stores/recentStore";
import { BitmapCanvas } from "~/components/Canvas/BitmapCanvas";
import { setProject } from "~/stores/projectStore";
import { setUiStore } from "~/stores/uiStore";
import { thumbnailUrl } from "~/lib/thumbnailCache";
import { t } from "~/i18n";
import { Tooltip } from "~/components/Common/Tooltip";
import { addFiles as addBatchFiles } from "~/stores/batchStore";

const SUPPORTED_EXT = ["png", "jpg", "jpeg", "bmp", "gif", "tif", "tiff", "webp"];

export const LoadImagePage: Component = () => {
  const [hover, setHover] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [loaded, setLoaded] = createSignal<IngestedImage | null>(null);
  const [filter, setFilter] = createSignal("");

  let unlistenDrag: (() => void) | null = null;
  onCleanup(() => unlistenDrag?.());

  const handleIngest = async (path: string) => {
    setBusy(true);
    setError(null);
    try {
      const ing = await ipc.ingestImage(path);
      setLoaded(ing);
      setProject("source", { path: ing.path, width: ing.width, height: ing.height });
      setProject("palette", []);
      await refreshRecents();
    } catch (e: unknown) {
      const msg = (e as { message?: string })?.message ?? String(e);
      setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const onPickFile = async () => {
    const picked = await openDialog({
      multiple: false,
      filters: [{ name: "Images", extensions: SUPPORTED_EXT }],
    });
    if (typeof picked === "string") void handleIngest(picked);
  };

  onMount(() => {
    void loadRecents();
    const win = getCurrentWebviewWindow();
    win
      .onDragDropEvent((event) => {
        if (event.payload.type === "over") setHover(true);
        else if (event.payload.type === "leave") setHover(false);
        else if (event.payload.type === "drop") {
          setHover(false);
          const paths = event.payload.paths;
          if (paths.length >= 2) {
            // Multi-file drop → seed the batch queue and route to the
            // Batch Processing page. The single-file ingest is reserved
            // for the wizard flow.
            addBatchFiles(paths);
            setUiStore("currentPage", "batch-processing");
          } else if (paths.length === 1) {
            void handleIngest(paths[0]!);
          }
        }
      })
      .then((handle) => (unlistenDrag = handle));
  });

  return (
    <div class="grid h-full grid-cols-[1fr_320px] gap-4 p-6">
      {/* main area */}
      <Show
        when={loaded()}
        fallback={
          <DropTarget hover={hover()} onClick={onPickFile} busy={busy()} error={error()} />
        }
      >
        {(img) => <LoadedView img={img()} onClear={() => setLoaded(null)} />}
      </Show>

      <aside class="flex min-h-0 flex-col gap-3">
        <Tooltip label={t("loadImage.importFromFile")} shortcut="open-file" placement="left">
          <SideAction Icon={FolderOpen} label={t("loadImage.importFromFile")} hint="Ctrl+O" onClick={onPickFile} />
        </Tooltip>
        <SideAction Icon={ClipboardPaste} label={t("loadImage.pasteFromClipboard")} hint={t("loadImage.phase1_2")} disabled />
        <SideAction Icon={Layers} label={t("loadImage.batchProcessing")} hint={t("loadImage.phase7")} disabled />

        <Recents
          filter={filter()}
          setFilter={setFilter}
          onPick={(p) => void handleIngest(p)}
          onRemove={(p) => void removeRecent(p)}
        />
      </aside>
    </div>
  );
};

const DropTarget: Component<{ hover: boolean; onClick: () => void; busy: boolean; error: string | null }> = (
  props,
) => {
  return (
    <button
      type="button"
      onClick={props.onClick}
      class="grid h-full place-items-center rounded-xl border-2 border-dashed text-center transition-colors"
      style={{
        "border-color": props.hover ? "var(--vm-accent)" : "var(--vm-border-strong)",
        "background-color": props.hover ? "color-mix(in srgb, var(--vm-accent) 8%, var(--vm-surface))" : "var(--vm-surface)",
      }}
    >
      <div class="flex flex-col items-center gap-3">
        <ImagePlus size={56} style={{ color: props.hover ? "var(--vm-accent)" : "var(--vm-text-faint)" }} />
        <div class="text-base font-medium">
          {props.busy ? t("common.loading") : t("loadImage.dropPrompt")}
        </div>
        <div class="text-xs" style={{ color: "var(--vm-text-muted)" }}>
          {t("loadImage.supportedFormats")}
        </div>
        <Show when={props.error}>
          <div class="mt-2 rounded px-3 py-1 text-xs" style={{ color: "var(--vm-danger)" }}>
            {props.error}
          </div>
        </Show>
      </div>
    </button>
  );
};

const LoadedView: Component<{ img: IngestedImage; onClear: () => void }> = (props) => {
  const src = convertFileSrc(props.img.path);
  return (
    <div class="flex h-full min-h-0 flex-col gap-3">
      <header
        class="flex items-center gap-3 rounded-lg border px-3 py-2"
        style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-border)" }}
      >
        <ImageIcon size={16} />
        <div class="flex min-w-0 flex-col">
          <div class="truncate text-sm font-medium">{basename(props.img.path)}</div>
          <div class="text-xs" style={{ color: "var(--vm-text-muted)" }}>
            {props.img.width}×{props.img.height} · {props.img.color} · {prettyBytes(props.img.bytes)}
          </div>
        </div>
        <div class="flex-1" />
        <button
          type="button"
          onClick={props.onClear}
          class="rounded px-2 py-1 text-xs"
          style={{ color: "var(--vm-text-muted)", "background-color": "transparent" }}
        >
          {t("common.close")}
        </button>
        <button
          type="button"
          onClick={() => setUiStore("currentPage", "wizard-mode")}
          class="flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors"
          style={{ "background-color": "var(--vm-accent)", color: "var(--vm-accent-fg)" }}
          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--vm-accent-hover)")}
          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "var(--vm-accent)")}
        >
          {t("wizard.continue")}
          <ChevronRight size={12} />
        </button>
      </header>
      <div class="min-h-0 flex-1 rounded-lg border" style={{ "border-color": "var(--vm-border)" }}>
        <BitmapCanvas src={src} width={props.img.width} height={props.img.height} />
      </div>
    </div>
  );
};

const SideAction: Component<{
  Icon: Component<{ size?: number }>;
  label: string;
  hint: string;
  disabled?: boolean;
  onClick?: () => void;
}> = (props) => {
  return (
    <button
      type="button"
      disabled={props.disabled}
      onClick={props.onClick}
      class="flex h-14 items-center gap-3 rounded-lg border px-4 text-left transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      classList={{ "cursor-pointer": !props.disabled }}
      style={{
        "background-color": "var(--vm-surface)",
        "border-color": "var(--vm-border)",
      }}
      onMouseEnter={(e) => {
        if (!props.disabled) e.currentTarget.style.backgroundColor = "var(--vm-surface-hover)";
      }}
      onMouseLeave={(e) => {
        if (!props.disabled) e.currentTarget.style.backgroundColor = "var(--vm-surface)";
      }}
    >
      <props.Icon size={20} />
      <span class="flex-1 text-sm font-medium">{props.label}</span>
      <span class="text-[11px]" style={{ color: "var(--vm-text-faint)" }}>
        {props.hint}
      </span>
    </button>
  );
};

const Recents: Component<{
  filter: string;
  setFilter: (s: string) => void;
  onPick: (p: string) => void;
  onRemove: (p: string) => void;
}> = (props) => {
  const filtered = () => {
    const q = props.filter.trim().toLowerCase();
    return q ? recents.files.filter((f) => f.path.toLowerCase().includes(q)) : recents.files;
  };
  return (
    <div
      class="mt-2 flex min-h-0 flex-1 flex-col rounded-lg border"
      style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-border)" }}
    >
      <div class="flex items-center gap-2 border-b px-3 py-2" style={{ "border-color": "var(--vm-border)" }}>
        <span class="text-xs font-semibold" style={{ color: "var(--vm-text-muted)" }}>
          {t("loadImage.recentFiles")}
        </span>
        <div class="flex-1" />
        <input
          type="text"
          placeholder={t("loadImage.filterPlaceholder")}
          value={props.filter}
          onInput={(e) => props.setFilter(e.currentTarget.value)}
          class="h-7 w-32 rounded border px-2 text-xs"
          style={{
            "background-color": "var(--vm-surface-2)",
            "border-color": "var(--vm-border)",
            color: "var(--vm-text)",
          }}
        />
      </div>
      <div class="min-h-0 flex-1 overflow-auto p-2">
        <Show
          when={filtered().length > 0}
          fallback={
            <div class="px-2 py-4 text-center text-xs" style={{ color: "var(--vm-text-faint)" }}>
              {t("loadImage.recentEmpty")}
            </div>
          }
        >
          <For each={filtered()}>
            {(f) => (
              <div
                class="group flex cursor-pointer items-center gap-2 rounded p-1.5 text-xs"
                onClick={() => props.onPick(f.path)}
                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--vm-surface-hover)")}
                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
              >
                <Thumbnail path={f.path} />
                <div class="flex min-w-0 flex-col">
                  <div class="truncate font-medium">{basename(f.path)}</div>
                  <div class="text-[10px]" style={{ color: "var(--vm-text-faint)" }}>
                    {f.width}×{f.height} · {prettyBytes(f.bytes)}
                  </div>
                </div>
                <div class="flex-1" />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    props.onRemove(f.path);
                  }}
                  class="opacity-0 group-hover:opacity-100"
                  style={{ color: "var(--vm-text-faint)" }}
                  title="Remove from list"
                >
                  <X size={12} />
                </button>
              </div>
            )}
          </For>
        </Show>
      </div>
    </div>
  );
};

const Thumbnail: Component<{ path: string }> = (props) => {
  const [url, setUrl] = createSignal<string | null>(null);
  const [failed, setFailed] = createSignal(false);

  createEffect(() => {
    const path = props.path;
    setUrl(null);
    setFailed(false);
    thumbnailUrl(path)
      .then((u) => setUrl(u))
      .catch(() => setFailed(true));
  });

  return (
    <div
      class="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded border"
      style={{
        "background-color": "var(--vm-surface-2)",
        "border-color": "var(--vm-border)",
      }}
    >
      <Show
        when={url() && !failed()}
        fallback={<ImageIcon size={14} style={{ color: "var(--vm-text-faint)" }} />}
      >
        <img
          src={url()!}
          alt=""
          draggable={false}
          class="h-full w-full"
          style={{ "object-fit": "cover" }}
        />
      </Show>
    </div>
  );
};

function basename(p: string): string {
  const i = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
  return i >= 0 ? p.slice(i + 1) : p;
}

function prettyBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(1)} GB`;
}
