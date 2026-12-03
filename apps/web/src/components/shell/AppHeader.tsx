"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { useConnectionState } from "@/lib/connection";
import { HeaderSlot } from "@/lib/headerSlot";
import { CommandPalette } from "./CommandPalette";
import { ConnectionPill } from "./ConnectionPill";
import { useWorkspace } from "./WorkspaceShell";

const ROLE_TONE = { ADMIN: "success", EDITOR: "indigo", VIEWER: "warning" } as const;
const ROLE_TEXT = { ADMIN: "Admin", EDITOR: "Editor", VIEWER: "Viewer · read-only" } as const;

/**
 * 52 px header: breadcrumb, the caller's role and the search field, which opens the command
 * palette (Ctrl/Cmd + K). In a narrow window it also has the button that opens the sidebar and
 * the connection state the hidden sidebar would show.
 */
export function AppHeader({ section, onOpenNav }: { section?: string; onOpenNav?: () => void }) {
  const workspace = useWorkspace();
  const connection = useConnectionState();
  const narrow = onOpenNav !== undefined;
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen(true);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <header
      className={`flex h-[52px] items-center border-b border-border ${narrow ? "gap-2 px-3" : "gap-4 px-6"}`}
    >
      {narrow && (
        <button
          type="button"
          aria-label="Open navigation"
          onClick={onOpenNav}
          className="size-8 shrink-0 rounded-control text-heading-md text-text hover:bg-hover"
        >
          <span aria-hidden="true">☰</span>
        </button>
      )}
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <nav aria-label="Breadcrumb" className="min-w-0 truncate text-ui-sm text-text-muted">
          <span>{workspace.name}</span>
          {section && (
            <>
              {" / "}
              <span className="text-text">{section}</span>
            </>
          )}
        </nav>
        <span title="Your role in this workspace" className="shrink-0">
          <Badge tone={ROLE_TONE[workspace.role]}>{ROLE_TEXT[workspace.role]}</Badge>
        </span>
      </div>
      {narrow && connection && <ConnectionPill state={connection} compact />}
      <button
        type="button"
        aria-label="Search or jump to"
        aria-haspopup="dialog"
        onClick={() => setPaletteOpen(true)}
        className={`flex h-8 shrink-0 items-center rounded-control border border-border bg-surface px-3 text-left text-ui-sm text-text-muted hover:bg-hover ${narrow ? "" : "w-64"}`}
      >
        {narrow ? "Search" : <>Search or jump to...&nbsp; Ctrl K</>}
      </button>
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        workspace={workspace}
      />
      <HeaderSlot />
    </header>
  );
}
