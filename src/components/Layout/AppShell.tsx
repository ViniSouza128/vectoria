import type { JSX, Component } from "solid-js";
import { TitleBar } from "./TitleBar";
import { Sidebar } from "./Sidebar";
import { useShortcut } from "~/lib/shortcuts";
import { saveProject, openProject, NoSourceError } from "~/lib/projectIO";

export const AppShell: Component<{ children: JSX.Element }> = (props) => {
  useShortcut("ctrl+s", () => {
    void saveProject().catch((e) => {
      if (e instanceof NoSourceError) return;
      console.error("save project failed:", e);
    });
  });
  useShortcut("ctrl+shift+s", () => {
    void saveProject(true).catch((e) => {
      if (e instanceof NoSourceError) return;
      console.error("save project failed:", e);
    });
  });
  useShortcut("ctrl+shift+o", () => {
    void openProject().catch((e) => console.error("open project failed:", e));
  });

  return (
    <div class="vm-shell flex h-full w-full flex-col">
      <TitleBar />
      <div class="flex min-h-0 flex-1">
        <Sidebar />
        <main class="vm-main relative flex min-w-0 flex-1 flex-col overflow-hidden">
          {props.children}
        </main>
      </div>
    </div>
  );
};
