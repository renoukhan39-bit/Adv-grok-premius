import { t } from "@/lib/i18n";
import { memo, useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { Keyboard, MessageSquare, Search, Settings, SquarePen, Users, X, type LucideIcon } from "lucide-react";
import { BotAvatar } from "./Avatar";
import { api, openBot, type Action } from "@/state/store";
import { useBotsApartFromTurns, useGroupsApartFromTurns, type BotApartFromTurns, type GroupApartFromTurns } from "@/state/apart-from-turns";
import { useStoreRef } from "@/state/store-ref";
import { useStoreSelector } from "@/state/store-select";
import { useActiveLocale } from "@/lib/use-active-locale";
import { rankByName } from "@/lib/palette-rank";
import { useShowThreads } from "@/lib/thread-preferences";
import { cn } from "@/lib/cn";
import type { SearchHit } from "@/lib/search-hit";
import { landOnSearchHit } from "@/lib/focus-message";
import { imeComposing } from "@/lib/send-key";
import { useModalDialog } from "@/hooks/use-modal-dialog";
import { MENU_HEADING, MENU_ROW } from "./menu-recipe";

type PaletteEntry =
  | { kind: "command"; command: PaletteCommand }
  | { kind: "bot"; bot: BotApartFromTurns }
  | { kind: "room"; group: GroupApartFromTurns }
  | { kind: "message"; hit: SearchHit };

type PaletteCommand = {
  name: string;
  icon: LucideIcon;
  action: Extract<Action, { type: "toggleAppSettings" | "toggleShortcuts" | "newTask" }>;
};

type MessageSearch =
  | { query: string; status: "pending" | "failed" }
  | { query: string; status: "done"; hits: SearchHit[] };

const OPEN_EVENT = "omb:open-command-palette";

function PaletteGroup({ label, children }: { label: string; children: ReactNode }) {
  return <div role="group" aria-label={label}>
    <div className={MENU_HEADING} aria-hidden="true">{label}</div>
    {children}
  </div>;
}

export function openCommandPalette() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

export const CommandPalette = memo(function CommandPalette({ onOpenChange }: { onOpenChange?: (open: boolean) => void }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || imeComposing(e) || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "k" || e.shiftKey || e.altKey) return;
      e.preventDefault();
      if (!e.repeat) setOpen((o) => !o);
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, []);

  useEffect(() => {
    onOpenChange?.(open);
  }, [onOpenChange, open]);

  return open && <PaletteDialog onClose={() => setOpen(false)} />;
});

function PaletteDialog({ onClose }: { onClose: () => void }) {
  const store = useStoreRef(), dispatch = store.dispatch;
  const allBots = useBotsApartFromTurns(), groups = useGroupsApartFromTurns();
  const selectedBotId = useStoreSelector((state) => state.selectedId);
  useActiveLocale();
  const showThreads = useShowThreads();
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState<MessageSearch | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [cursor, setCursor] = useState<number | null>(null);
  const listId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const selectedRef = useRef<HTMLButtonElement>(null);
  useModalDialog(dialogRef, onClose);
  useEffect(() => { inputRef.current?.focus(); }, []);

  const q = query.trim().toLowerCase();

  useEffect(() => {
    if (!q) return;
    setSearch({ query: q, status: "pending" });
    const request = new AbortController();
    const timer = setTimeout(() => {
      api<{ hits?: SearchHit[] }>(`/api/search?q=${encodeURIComponent(q)}&limit=12`, { signal: request.signal, timeoutMs: 10_000 })
        .then(({ hits }) => {
          if (!request.signal.aborted) setSearch({ query: q, status: "done", hits: hits ?? [] });
        })
        .catch(() => {
          if (!request.signal.aborted) setSearch({ query: q, status: "failed" });
        });
    }, 150);
    return () => {
      clearTimeout(timer);
      request.abort();
    };
  }, [q, attempt]);

  const visibleBots = allBots.filter((b) => !b.hidden);
  const currentBot = visibleBots.find((bot) => bot.id === selectedBotId && bot.yourAccess !== "view");
  const availableCommands: PaletteCommand[] = [
    { name: t("settings.title"), icon: Settings, action: { type: "toggleAppSettings", open: true, section: "overview" } },
    { name: t("sidebar.menu.shortcuts"), icon: Keyboard, action: { type: "toggleShortcuts", open: true } },
  ];
  if (currentBot) availableCommands.push({
    name: t("sidebar.newConversationWith", { name: currentBot.name }),
    icon: SquarePen,
    action: { type: "newTask", botId: currentBot.id },
  });
  const commands = rankByName(availableCommands, q);
  const bots = rankByName(visibleBots, q);
  const rooms = rankByName(groups, q);
  const currentSearch = search?.query === q ? search : null;
  const searching = Boolean(q) && (!currentSearch || currentSearch.status === "pending");
  const searchFailed = currentSearch?.status === "failed";
  const messageHits = currentSearch?.status === "done" ? currentSearch.hits : [];
  const entries: PaletteEntry[] = [
    ...commands.map((command): PaletteEntry => ({ kind: "command", command })),
    ...bots.map((bot): PaletteEntry => ({ kind: "bot", bot })),
    ...rooms.map((group): PaletteEntry => ({ kind: "room", group })),
    ...messageHits.map((hit): PaletteEntry => ({ kind: "message", hit })),
  ];
  const botOffset = commands.length;
  const roomOffset = botOffset + bots.length;
  const messageOffset = roomOffset + rooms.length;
  const defaultCursor = bots.length > 0 || rooms.length > 0 ? botOffset : 0;
  const selected = Math.min(cursor ?? defaultCursor, entries.length - 1);
  const optionId = (index: number) => `${listId}-${index}`;
  const selectedEntry = entries[selected];

  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: "nearest" });
  }, [selected, search, q]);

  const activate = async (entry: PaletteEntry) => {
    onClose();
    if (entry.kind === "command") {
      dispatch(entry.command.action);
    } else if (entry.kind === "message") {
      const hit = entry.hit;
      try {
        await landOnSearchHit(hit, store.state(), dispatch, showThreads);
      } catch (error) {
        dispatch({ type: "error", message: error instanceof Error ? error.message : String(error) });
      }
    } else if (entry.kind === "bot") {
      const bot = store.state().bots.find((candidate) => candidate.id === entry.bot.id);
      if (bot) openBot(dispatch, bot, showThreads);
    } else {
      dispatch({ type: "select", id: entry.group.id });
    }
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (imeComposing(e.nativeEvent)) { e.stopPropagation(); return; }
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setCursor(entries.length ? (selected + 1) % entries.length : 0);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setCursor(entries.length ? (selected - 1 + entries.length) % entries.length : 0);
    } else if (!query && (e.key === "Home" || e.key === "End")) {
      e.preventDefault();
      setCursor(e.key === "Home" ? 0 : Math.max(0, entries.length - 1));
    } else if (e.key === "Enter" && selectedEntry) {
      e.preventDefault();
      if (!e.repeat) void activate(selectedEntry);
    }
  };

  const row = (key: string, index: number, children: ReactNode, twoLine = false) => (
    <button
      key={key}
      type="button"
      role="option"
      tabIndex={-1}
      id={optionId(index)}
      aria-selected={index === selected}
      ref={index === selected ? selectedRef : undefined}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => void activate(entries[index]!)}
      // mousemove, not mouseenter: rows shifting under a resting pointer must not steal the keyboard selection.
      onMouseMove={() => setCursor(index)}
      className={cn(
        MENU_ROW,
        twoLine && "h-auto flex-col items-stretch gap-0.5 py-2",
        index === selected && "bg-menu-active",
      )}
    >
      {children}
    </button>
  );

  return (
    <div
      className="ui-scrim fixed inset-0 z-50 flex items-start justify-center p-4 pt-[14vh] motion-reduce:animate-none [:root[data-reduced-motion=true]_&]:animate-none"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog" data-look="dialog"
        aria-modal="true"
        aria-label={t("palette.label")}
        className="ui-modal flex max-h-[min(480px,70dvh)] w-full max-w-[560px] flex-col overflow-hidden"
      >
        <div className="flex items-center gap-2 p-2">
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-hairline bg-inset px-2 focus-within:border-focus">
            <Search size={16} className="shrink-0 text-ink-secondary" aria-hidden="true" />
            <input
              ref={inputRef}
              role="combobox"
              aria-autocomplete="list"
              aria-controls={listId}
              aria-expanded={entries.length > 0}
              aria-activedescendant={selectedEntry ? optionId(selected) : undefined}
              dir="auto"
              autoComplete="off"
              value={query}
              onChange={(event) => { setQuery(event.target.value); setCursor(null); }}
              onKeyDown={onKeyDown}
              aria-label={t("palette.searchLabel")}
              placeholder={t("palette.searchPlaceholder")}
              className="h-9 w-full min-w-0 bg-transparent text-[14px] text-ink placeholder:text-ink-secondary focus:outline-none"
            />
          </div>
          <button type="button" className="ui-icon-button size-9 shrink-0 touch:size-11" aria-label={t("common.close")} onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          <div id={listId} role="listbox" aria-label={t("palette.label")} hidden={entries.length === 0}>
            {commands.length > 0 && <PaletteGroup label={t("palette.commands")}>
              {commands.map((command, i) => row(command.action.type, i, <>
                <command.icon size={16} className="shrink-0 text-ink-secondary" aria-hidden="true" />
                <span className="truncate" dir="auto">{command.name}</span>
              </>))}
            </PaletteGroup>}
            {bots.length > 0 && <PaletteGroup label={t("palette.bots")}>
              {bots.map((bot, i) => row(`bot:${bot.id}`, botOffset + i, <>
                <BotAvatar bot={bot} state="happy" size={22} animated={false} />
                <span className="truncate text-[14px] text-ink" dir="auto">{bot.name}</span>
                {bot.title && <span className="min-w-0 truncate text-[13px] text-ink-secondary" dir="auto">{bot.title}</span>}
              </>))}
            </PaletteGroup>}
            {rooms.length > 0 && <PaletteGroup label={t("palette.groups")}>
              {rooms.map((group, i) => row(`room:${group.id}`, roomOffset + i, <>
                <Users size={16} className="shrink-0 text-ink-secondary" aria-hidden="true" />
                <span className="truncate text-[14px] text-ink" dir="auto">{group.name}</span>
              </>))}
            </PaletteGroup>}
            {messageHits.length > 0 && <PaletteGroup label={t("palette.messages")}>
              {messageHits.map((hit, i) => {
                const before = hit.snippet.slice(0, hit.matchStart);
                const match = hit.snippet.slice(hit.matchStart, hit.matchStart + hit.matchLength);
                const after = hit.snippet.slice(hit.matchStart + hit.matchLength);
                return row(`msg:${hit.threadId}:${hit.messageId}`, messageOffset + i, <>
                  <span className="flex items-center gap-2 truncate text-[13px] font-medium text-ink">
                    <MessageSquare size={14} className="shrink-0 text-ink-secondary" aria-hidden="true" />
                    {hit.name}
                    {hit.task ? <span className="font-normal text-ink-secondary"> · {hit.task}</span> : null}
                  </span>
                  <span className="line-clamp-2 text-[13px] text-ink-secondary" dir="auto">
                    {before}<mark className="rounded-sm bg-accent/25 px-0.5 text-ink">{match}</mark>{after}
                  </span>
                </>, true);
              })}
            </PaletteGroup>}
          </div>
          {searchFailed ? (
            <div className="flex items-center justify-between gap-2 px-2 py-1 text-[13px] text-ink-secondary">
              <span role="status">{t("palette.searchFailed")}</span>
              <button type="button" className="ui-button ui-button-sm" onClick={() => {
                setAttempt((value) => value + 1);
                inputRef.current?.focus();
              }}>{t("chat.retry")}</button>
            </div>
          ) : (searching || entries.length === 0) && (
            <div role="status" className="px-2 py-2 text-[13px] text-ink-secondary">
              {searching ? t("chat.find.searching") : t("sidebar.noMatch", { query })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
