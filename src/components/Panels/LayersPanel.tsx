import { For, Show, createSignal, type Component } from "solid-js";
import { Select } from "@kobalte/core/select";
import { Slider } from "@kobalte/core/slider";
import {
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Plus,
  Copy,
  ArrowDownToLine,
  Trash2,
  ChevronDown,
} from "lucide-solid";
import type { BlendMode, Layer, LayerKind } from "~/lib/ipc";
import { project, setProject } from "~/stores/projectStore";

const BLEND_OPTIONS: BlendMode[] = ["normal", "multiply", "screen", "overlay"];

export interface LayersPanelProps {
  onAdd: () => void;
  onDuplicate: (id: string) => void;
  onMergeDown: (id: string) => void;
  onDelete: (id: string) => void;
  onReorder: (fromId: string, toId: string) => void;
}

export const LayersPanel: Component<LayersPanelProps> = (props) => {
  // UI shows layers top-down (front of stack first). Internal store
  // keeps Vec[0] = bottom, Vec[last] = top, so we reverse on display.
  const orderedTopDown = () => [...project.layerStack.layers].reverse();
  const active = () =>
    project.layerStack.layers.find((l) => l.id === project.layerStack.activeId) ?? null;

  const setActive = (id: string) => setProject("layerStack", "activeId", id);

  const onDragStart = (e: DragEvent, id: string) => {
    e.dataTransfer?.setData("text/layer-id", id);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
  };
  const onDragOver = (e: DragEvent) => e.preventDefault();
  const onDrop = (e: DragEvent, targetId: string) => {
    e.preventDefault();
    const fromId = e.dataTransfer?.getData("text/layer-id");
    if (fromId && fromId !== targetId) props.onReorder(fromId, targetId);
  };

  return (
    <aside
      class="flex h-full min-h-0 w-full flex-col rounded-lg border"
      style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-border)" }}
    >
      <header
        class="flex items-center gap-2 border-b px-3 py-2 text-[11px] font-semibold uppercase tracking-wider"
        style={{ "border-color": "var(--vm-border)", color: "var(--vm-text-muted)" }}
      >
        Layers
        <span class="ml-auto tabular-nums" style={{ color: "var(--vm-text-faint)" }}>
          {project.layerStack.layers.length}
        </span>
      </header>

      <div class="min-h-0 flex-1 overflow-auto p-1.5">
        <Show
          when={orderedTopDown().length > 0}
          fallback={
            <div class="grid h-20 place-items-center text-center text-[11px]" style={{ color: "var(--vm-text-faint)" }}>
              No layers yet. Use the + button below.
            </div>
          }
        >
          <For each={orderedTopDown()}>
            {(layer) => (
              <LayerRow
                layer={layer}
                active={layer.id === project.layerStack.activeId}
                onSelect={() => setActive(layer.id)}
                onToggleVisible={() => toggleVisible(layer.id)}
                onToggleLocked={() => toggleLocked(layer.id)}
                onRename={(name) => renameLayer(layer.id, name)}
                onDragStart={(e) => onDragStart(e, layer.id)}
                onDragOver={onDragOver}
                onDrop={(e) => onDrop(e, layer.id)}
              />
            )}
          </For>
        </Show>
      </div>

      <Show when={active()}>
        {(layer) => (
          <PropertiesBlock
            layer={layer()}
            onOpacity={(v) => setProject("layerStack", "layers", (l) => l.id === layer().id, "opacity", v)}
            onBlend={(b) => setProject("layerStack", "layers", (l) => l.id === layer().id, "blend", b)}
          />
        )}
      </Show>

      <ActionsBar
        active={active()}
        onAdd={props.onAdd}
        onDuplicate={() => active() && props.onDuplicate(active()!.id)}
        onMergeDown={() => active() && props.onMergeDown(active()!.id)}
        onDelete={() => active() && props.onDelete(active()!.id)}
      />
    </aside>
  );
};

const LayerRow: Component<{
  layer: Layer;
  active: boolean;
  onSelect: () => void;
  onToggleVisible: () => void;
  onToggleLocked: () => void;
  onRename: (name: string) => void;
  onDragStart: (e: DragEvent) => void;
  onDragOver: (e: DragEvent) => void;
  onDrop: (e: DragEvent) => void;
}> = (props) => {
  const [editing, setEditing] = createSignal(false);
  let inputRef: HTMLInputElement | undefined;

  const commit = () => {
    const v = (inputRef?.value ?? "").trim();
    if (v && v !== props.layer.name) props.onRename(v);
    setEditing(false);
  };

  return (
    <div
      class="group flex h-8 cursor-pointer items-center gap-1.5 rounded px-2 text-xs transition-colors"
      classList={{ "vm-layer-active": props.active }}
      style={{
        "background-color": props.active ? "var(--vm-surface-hover)" : "transparent",
        color: props.active ? "var(--vm-text)" : "var(--vm-text-muted)",
      }}
      draggable={!props.layer.locked}
      onDragStart={props.onDragStart}
      onDragOver={props.onDragOver}
      onDrop={props.onDrop}
      onClick={props.onSelect}
      onMouseEnter={(e) => {
        if (!props.active) e.currentTarget.style.backgroundColor = "var(--vm-surface-2)";
      }}
      onMouseLeave={(e) => {
        if (!props.active) e.currentTarget.style.backgroundColor = "transparent";
      }}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          props.onToggleVisible();
        }}
        class="grid h-5 w-5 cursor-pointer place-items-center rounded"
        title={props.layer.visible ? "Hide" : "Show"}
        style={{ color: props.layer.visible ? "var(--vm-text)" : "var(--vm-text-faint)" }}
      >
        {props.layer.visible ? <Eye size={12} /> : <EyeOff size={12} />}
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          props.onToggleLocked();
        }}
        class="grid h-5 w-5 cursor-pointer place-items-center rounded"
        title={props.layer.locked ? "Unlock" : "Lock"}
        style={{ color: props.layer.locked ? "var(--vm-warning)" : "var(--vm-text-faint)" }}
      >
        {props.layer.locked ? <Lock size={12} /> : <Unlock size={12} />}
      </button>
      <Show
        when={editing()}
        fallback={
          <span
            class="min-w-0 flex-1 truncate"
            onDblClick={(e) => {
              e.stopPropagation();
              setEditing(true);
              queueMicrotask(() => inputRef?.select());
            }}
          >
            {props.layer.name}
          </span>
        }
      >
        <input
          ref={inputRef}
          type="text"
          value={props.layer.name}
          class="min-w-0 flex-1 rounded border px-1 text-xs outline-none"
          style={{
            "background-color": "var(--vm-surface-2)",
            "border-color": "var(--vm-accent)",
            color: "var(--vm-text)",
          }}
          onClick={(e) => e.stopPropagation()}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") setEditing(false);
          }}
        />
      </Show>
      <KindBadge kind={props.layer.kind} />
    </div>
  );
};

const KindBadge: Component<{ kind: LayerKind }> = (props) => {
  const short: Record<LayerKind, string> = {
    background: "BG",
    bitmap: "BM",
    segmentation: "SEG",
    fills: "FL",
    "user-edits": "EDT",
    custom: "CST",
  };
  return (
    <span
      class="rounded px-1 text-[9px] font-mono"
      style={{
        "background-color": "var(--vm-surface-2)",
        color: "var(--vm-text-faint)",
      }}
      title={props.kind}
    >
      {short[props.kind]}
    </span>
  );
};

const PropertiesBlock: Component<{
  layer: Layer;
  onOpacity: (v: number) => void;
  onBlend: (b: BlendMode) => void;
}> = (props) => {
  return (
    <div class="flex flex-col gap-2 border-t px-3 py-2" style={{ "border-color": "var(--vm-border)" }}>
      <div class="flex items-center justify-between text-[11px]" style={{ color: "var(--vm-text-muted)" }}>
        <span>Opacity</span>
        <span class="tabular-nums" style={{ color: "var(--vm-text)" }}>
          {Math.round(props.layer.opacity * 100)}%
        </span>
      </div>
      <Slider
        minValue={0}
        maxValue={1}
        step={0.01}
        value={[props.layer.opacity]}
        onChange={(v) => props.onOpacity(v[0] ?? 1)}
        class="relative flex select-none touch-none items-center"
      >
        <Slider.Track class="relative h-1.5 grow rounded-full" style={{ "background-color": "var(--vm-surface-hover)" }}>
          <Slider.Fill class="absolute h-full rounded-full" style={{ "background-color": "var(--vm-accent)" }} />
          <Slider.Thumb
            class="absolute -top-1.5 block h-4 w-4 rounded-full border-2 outline-none"
            style={{ "background-color": "var(--vm-surface)", "border-color": "var(--vm-accent)" }}
          >
            <Slider.Input />
          </Slider.Thumb>
        </Slider.Track>
      </Slider>
      <BlendSelect value={props.layer.blend} onChange={props.onBlend} />
    </div>
  );
};

const BlendSelect: Component<{ value: BlendMode; onChange: (b: BlendMode) => void }> = (props) => {
  return (
    <Select<BlendMode>
      value={props.value}
      onChange={(v) => {
        if (v) props.onChange(v);
      }}
      options={BLEND_OPTIONS}
      itemComponent={(itemProps) => (
        <Select.Item
          item={itemProps.item}
          class="flex cursor-pointer items-center justify-between rounded px-2 py-1 text-xs hover:bg-[var(--vm-surface-hover)]"
        >
          <Select.ItemLabel class="capitalize">{itemProps.item.rawValue}</Select.ItemLabel>
        </Select.Item>
      )}
    >
      <Select.Trigger
        class="flex h-7 w-full items-center justify-between rounded border px-2 text-xs"
        style={{
          "background-color": "var(--vm-surface-2)",
          "border-color": "var(--vm-border)",
          color: "var(--vm-text)",
        }}
      >
        <Select.Value<BlendMode>>{(state) => <span class="capitalize">{state.selectedOption()}</span>}</Select.Value>
        <Select.Icon>
          <ChevronDown size={12} />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content
          class="z-50 rounded border p-1 shadow-md"
          style={{
            "background-color": "var(--vm-surface)",
            "border-color": "var(--vm-border)",
            "box-shadow": "var(--vm-shadow)",
          }}
        >
          <Select.Listbox class="flex flex-col" />
        </Select.Content>
      </Select.Portal>
    </Select>
  );
};

const ActionsBar: Component<{
  active: Layer | null;
  onAdd: () => void;
  onDuplicate: () => void;
  onMergeDown: () => void;
  onDelete: () => void;
}> = (props) => {
  const can = () => props.active !== null;
  return (
    <div class="flex items-center gap-1 border-t p-1.5" style={{ "border-color": "var(--vm-border)" }}>
      <ActionButton title="Add layer" onClick={props.onAdd} Icon={Plus} />
      <ActionButton title="Duplicate (Ctrl+J)" onClick={props.onDuplicate} Icon={Copy} disabled={!can()} />
      <ActionButton title="Merge down (Ctrl+E)" onClick={props.onMergeDown} Icon={ArrowDownToLine} disabled={!can()} />
      <div class="flex-1" />
      <ActionButton title="Delete" onClick={props.onDelete} Icon={Trash2} disabled={!can()} danger />
    </div>
  );
};

const ActionButton: Component<{
  title: string;
  onClick: () => void;
  Icon: Component<{ size?: number }>;
  disabled?: boolean;
  danger?: boolean;
}> = (props) => {
  return (
    <button
      type="button"
      onClick={props.onClick}
      disabled={props.disabled}
      title={props.title}
      class="grid h-7 w-7 cursor-pointer place-items-center rounded transition-colors disabled:cursor-not-allowed disabled:opacity-40"
      style={{
        "background-color": "transparent",
        color: props.danger ? "var(--vm-danger)" : "var(--vm-text-muted)",
      }}
      onMouseEnter={(e) => {
        if (!props.disabled) e.currentTarget.style.backgroundColor = "var(--vm-surface-hover)";
      }}
      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
    >
      <props.Icon size={14} />
    </button>
  );
};

function toggleVisible(id: string) {
  setProject("layerStack", "layers", (l) => l.id === id, "visible", (v) => !v);
}
function toggleLocked(id: string) {
  setProject("layerStack", "layers", (l) => l.id === id, "locked", (v) => !v);
}
function renameLayer(id: string, name: string) {
  setProject("layerStack", "layers", (l) => l.id === id, "name", name);
}
