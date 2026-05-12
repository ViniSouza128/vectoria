import { For, Show, createSignal, type Component } from "solid-js";
import { writeText, readText } from "@tauri-apps/plugin-clipboard-manager";
import { DropdownMenu } from "@kobalte/core/dropdown-menu";
import {
  Copy,
  Download,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from "lucide-solid";
import {
  addPreset,
  deletePreset,
  duplicatePreset,
  exportPresetsStore,
  persistExportPresets,
  renamePreset,
  setActivePreset,
  setExportPresetsStore,
  type ExportPreset,
} from "~/stores/exportPresetsStore";

/**
 * Left column of the Export Result page. Lists every preset, lets the
 * user pick one, plus per-row CRUD via a Kobalte DropdownMenu. JSON
 * import/export uses the system clipboard so the user can paste a
 * preset across machines without a dedicated file dialog round-trip.
 */
export const PresetList: Component = () => {
  const [editingId, setEditingId] = createSignal<string | null>(null);
  return (
    <aside
      class="flex h-full min-h-0 w-60 shrink-0 flex-col gap-1 rounded-md border p-2"
      style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-border)" }}
    >
      <header class="flex items-center justify-between px-1 pb-1">
        <h2 class="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--vm-text-muted)" }}>
          Presets
        </h2>
        <button
          type="button"
          class="grid h-6 w-6 cursor-pointer place-items-center rounded transition-colors"
          title="Create a new preset"
          style={{ color: "var(--vm-text-muted)" }}
          onClick={() => addPreset("New preset")}
          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--vm-surface-hover)")}
          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
        >
          <Plus size={14} />
        </button>
      </header>
      <ul class="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
        <For each={exportPresetsStore.presets}>
          {(p) => (
            <PresetRow
              preset={p}
              active={exportPresetsStore.activeId === p.id}
              editing={editingId() === p.id}
              setEditing={(v) => setEditingId(v ? p.id : null)}
            />
          )}
        </For>
      </ul>
    </aside>
  );
};

const PresetRow: Component<{
  preset: ExportPreset;
  active: boolean;
  editing: boolean;
  setEditing: (v: boolean) => void;
}> = (props) => {
  let inputEl: HTMLInputElement | undefined;
  const onSelect = () => {
    if (props.editing) return;
    setActivePreset(props.preset.id);
  };
  const onSubmitName = () => {
    const v = inputEl?.value.trim();
    if (v) renamePreset(props.preset.id, v);
    props.setEditing(false);
  };
  return (
    <li>
      <div
        class="group flex h-8 cursor-pointer items-center gap-1 rounded px-2 text-[12px] transition-colors"
        style={{
          "background-color": props.active ? "var(--vm-surface-hover)" : "transparent",
          color: "var(--vm-text)",
          "border-left": props.active ? "2px solid var(--vm-accent)" : "2px solid transparent",
        }}
        onClick={onSelect}
        onMouseEnter={(e) => {
          if (!props.active) e.currentTarget.style.backgroundColor = "var(--vm-surface-hover)";
        }}
        onMouseLeave={(e) => {
          if (!props.active) e.currentTarget.style.backgroundColor = "transparent";
        }}
      >
        <Show
          when={props.editing}
          fallback={
            <span class="flex-1 truncate" title={props.preset.name}>
              {props.preset.name}
            </span>
          }
        >
          <input
            ref={inputEl!}
            value={props.preset.name}
            class="h-6 flex-1 rounded border px-1 text-[12px] outline-none"
            style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-border)" }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Enter") onSubmitName();
              if (e.key === "Escape") props.setEditing(false);
            }}
            onBlur={onSubmitName}
            autofocus
          />
        </Show>
        <RowMenu preset={props.preset} onRename={() => props.setEditing(true)} />
      </div>
    </li>
  );
};

const RowMenu: Component<{ preset: ExportPreset; onRename: () => void }> = (props) => {
  const onExport = async () => {
    const payload = JSON.stringify(props.preset, null, 2);
    try {
      await writeText(payload);
    } catch (e) {
      console.warn("clipboard write failed", e);
    }
  };
  const onImport = async () => {
    try {
      const text = await readText();
      if (!text) return;
      const parsed = JSON.parse(text) as ExportPreset;
      // Treat the pasted JSON as a duplicate of the current preset
      // with the inbound fields applied — generates a fresh id and
      // forces `builtin = false` so accidental clipboard imports
      // can't shadow defaults.
      setExportPresetsStore("presets", (list) => [
        ...list,
        {
          ...props.preset,
          ...parsed,
          id: `prst_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`,
          builtin: false,
        },
      ]);
      void persistExportPresets();
    } catch (e) {
      console.warn("preset import failed", e);
    }
  };
  return (
    <DropdownMenu gutter={4}>
      <DropdownMenu.Trigger
        class="grid h-6 w-6 cursor-pointer place-items-center rounded opacity-0 transition-opacity group-hover:opacity-100 data-[expanded]:opacity-100"
        style={{ color: "var(--vm-text-muted)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <MoreHorizontal size={12} />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          class="z-50 min-w-[180px] rounded border p-1 shadow-md"
          style={{
            "background-color": "var(--vm-surface)",
            "border-color": "var(--vm-border)",
            "box-shadow": "var(--vm-shadow)",
          }}
        >
          <MenuItem icon={Pencil} label="Rename" onSelect={props.onRename} disabled={props.preset.builtin} />
          <MenuItem icon={Copy} label="Duplicate" onSelect={() => duplicatePreset(props.preset.id)} />
          <MenuItem icon={Download} label="Copy JSON to clipboard" onSelect={onExport} />
          <MenuItem icon={Upload} label="Paste JSON from clipboard" onSelect={onImport} />
          <DropdownMenu.Separator
            class="my-1 h-px"
            style={{ "background-color": "var(--vm-border)" }}
          />
          <MenuItem
            icon={Trash2}
            label="Delete"
            danger
            onSelect={() => deletePreset(props.preset.id)}
            disabled={props.preset.builtin}
          />
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu>
  );
};

const MenuItem: Component<{
  icon: Component<{ size?: number }>;
  label: string;
  onSelect: () => void;
  disabled?: boolean;
  danger?: boolean;
}> = (props) => {
  return (
    <DropdownMenu.Item
      onSelect={props.onSelect}
      disabled={props.disabled}
      class="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-[12px] outline-none data-[highlighted]:bg-[var(--vm-surface-hover)] data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50"
      style={{ color: props.danger ? "var(--vm-danger)" : "var(--vm-text)" }}
    >
      <props.icon size={12} />
      {props.label}
    </DropdownMenu.Item>
  );
};
