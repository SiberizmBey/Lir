import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
    Folder,
    FolderOpen,
    Pencil,
    Plus,
    Trash2,
} from "lucide-react";
import { SoundFolder } from "../types/sound";
import { useTranslation } from "../i18n";

interface FolderDrawerProps {
    folders: SoundFolder[];
    activeFolderId: string;
    counts: Record<string, number>;
    onSelect: (folderId: string) => void;
    onCreate: (name: string) => void;
    onRename: (folderId: string, name: string) => void;
    onDelete: (folderId: string) => void;
    floatingHeader?: boolean;
    backgroundImageEnabled?: boolean;
    transparency?: number;
    forceExpanded?: boolean;
}

// One-to-one with Sidebar.tsx: same 56px capsule column, same 236px expanded
// nav capsule, same spring / ease constants, same label and pill motion.
const NAV_WIDTH = 236;
const NAV_WIDTH_COLLAPSED = 56;

const navSpring = {
    type: "spring",
    stiffness: 420,
    damping: 32,
    mass: 0.85,
} as const;
const labelTransition = {
    duration: 0.16,
    ease: [0.22, 1, 0.36, 1],
} as const;
const pillSpring = { type: "spring", stiffness: 460, damping: 34 } as const;

export function FolderDrawer({
    folders,
    activeFolderId,
    counts,
    onSelect,
    onCreate,
    onRename,
    onDelete,
    floatingHeader = true,
    backgroundImageEnabled = false,
    transparency = 0,
    forceExpanded = false,
}: FolderDrawerProps) {
    const { t } = useTranslation();
    const [isOpen, setIsOpen] = useState(false);
    const [isCreating, setIsCreating] = useState(false);
    const [createDraft, setCreateDraft] = useState("");
    const [renamingId, setRenamingId] = useState<string | null>(null);
    const [renameDraft, setRenameDraft] = useState("");
    const createInputRef = useRef<HTMLInputElement | null>(null);

    const expanded = isOpen || isCreating || renamingId !== null || forceExpanded;

    useEffect(() => {
        if (isCreating) createInputRef.current?.focus();
    }, [isCreating]);

    const collapse = () => {
        setIsOpen(false);
        setIsCreating(false);
        setRenamingId(null);
    };

    const commitCreate = () => {
        const name = createDraft.trim();
        if (name) onCreate(name);
        setCreateDraft("");
        setIsCreating(false);
    };

    const commitRename = () => {
        const name = renameDraft.trim();
        if (renamingId && name) onRename(renamingId, name);
        setRenamingId(null);
        setRenameDraft("");
    };

    // Equal top/bottom padding keeps the folder capsule centered on the same
    // line as the sidebar's middle navigation capsule.
    const verticalPadding = floatingHeader ? "pt-[76px] pb-[76px]" : "pt-5 pb-5";

    const capsuleSurface =
        "border backdrop-blur-xl transition-colors";

    // Same island surface math as the sidebar capsules.
    const islandOpacity = backgroundImageEnabled ? 100 - transparency : 84;
    const capsuleStyle = {
        backgroundColor: backgroundImageEnabled
            ? `color-mix(in srgb, var(--bg-island) ${100 - transparency}%, transparent)`
            : `color-mix(in srgb, var(--bg-island) ${islandOpacity}%, transparent)`,
    };

    return (
        <div
            style={{ width: 80 }}
            className={`pointer-events-none relative z-40 flex h-full shrink-0 flex-col items-end justify-between pr-3 ${verticalPadding}`}
        >
            {/* Folder nav capsule, identical to the sidebar nav capsule. */}
            <div className="relative my-auto flex w-14 items-center justify-end overflow-visible">
                <motion.nav
                    data-tour="folder-drawer"
                    aria-label={t("soundboard.foldersTitle")}
                    onMouseEnter={() => setIsOpen(true)}
                    onMouseLeave={collapse}
                    initial={false}
                    animate={{ width: expanded ? NAV_WIDTH : NAV_WIDTH_COLLAPSED }}
                    transition={navSpring}
                    style={capsuleStyle}
                    className={`pointer-events-auto absolute right-0 top-1/2 z-50 -translate-y-1/2 overflow-y-auto overflow-x-hidden rounded-[28px] p-1.5 ${capsuleSurface} ${
                        expanded
                            ? "border-[var(--border-hover)]"
                            : "border-[var(--border-card)]"
                    }`}
                >
                    <div className="flex w-full flex-col gap-1">
                        {folders.map((folder) => {
                            const isActive = folder.id === activeFolderId;
                            const isRenaming = renamingId === folder.id;
                            const count = counts[folder.id] ?? 0;

                            return (
                                <motion.button
                                    key={folder.id}
                                    type="button"
                                    onClick={() => onSelect(folder.id)}
                                    whileTap={{ scale: 0.96 }}
                                    title={!expanded ? folder.name : undefined}
                                    className={`group/row relative flex h-11 w-full flex-row-reverse items-center justify-start px-[12px] transition-colors cursor-pointer rounded-[22px] ${
                                        isActive
                                            ? "font-semibold"
                                            : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] font-medium"
                                    }`}
                                    style={
                                        isActive
                                            ? { color: "var(--btn-primary-text)" }
                                            : undefined
                                    }
                                >
                                    {isActive && (
                                        <motion.span
                                            layoutId="folderDrawerActive"
                                            transition={pillSpring}
                                            aria-hidden="true"
                                            className="absolute inset-0 rounded-[22px] bg-[var(--btn-primary-bg)]"
                                        />
                                    )}

                                    <span className="relative z-10 flex h-[18px] w-[18px] shrink-0 items-center justify-center">
                                        {isActive ? (
                                            <FolderOpen className="h-[18px] w-[18px]" />
                                        ) : (
                                            <Folder className="h-[18px] w-[18px]" />
                                        )}
                                    </span>

                                    <AnimatePresence initial={false}>
                                        {expanded && (
                                            <motion.span
                                                key="label"
                                                initial={{ opacity: 0, x: 8 }}
                                                animate={{ opacity: 1, x: 0 }}
                                                exit={{ opacity: 0, x: 6 }}
                                                transition={labelTransition}
                                                className="relative z-10 mr-3 min-w-0 whitespace-nowrap text-[13px] truncate"
                                            >
                                                {isRenaming ? (
                                                    <input
                                                        autoFocus
                                                        value={renameDraft}
                                                        onClick={(event) =>
                                                            event.stopPropagation()
                                                        }
                                                        onChange={(event) =>
                                                            setRenameDraft(
                                                                event.target.value,
                                                            )
                                                        }
                                                        onKeyDown={(event) => {
                                                            event.stopPropagation();
                                                            if (
                                                                event.key ===
                                                                "Enter"
                                                            ) {
                                                                commitRename();
                                                            } else if (
                                                                event.key ===
                                                                "Escape"
                                                            ) {
                                                                setRenamingId(
                                                                    null,
                                                                );
                                                                setRenameDraft(
                                                                    "",
                                                                );
                                                            }
                                                        }}
                                                        onBlur={commitRename}
                                                        className="w-full min-w-0 bg-transparent text-[13px] font-semibold text-[var(--text-primary)] outline-none border-b border-[var(--accent-border)]"
                                                    />
                                                ) : (
                                                    folder.name
                                                )}
                                            </motion.span>
                                        )}
                                    </AnimatePresence>

                                    <AnimatePresence initial={false}>
                                        {expanded && (
                                            <motion.span
                                                key="badge"
                                                initial={{
                                                    opacity: 0,
                                                    scale: 0.8,
                                                }}
                                                animate={{
                                                    opacity: 1,
                                                    scale: 1,
                                                }}
                                                exit={{ opacity: 0, scale: 0.8 }}
                                                transition={{ duration: 0.15 }}
                                                className={`relative z-10 mr-auto flex items-center gap-1`}
                                            >
                                                <span
                                                    className={`px-2 py-0.5 whitespace-nowrap text-[11px] font-mono tabular-nums rounded-[22px] ${
                                                        isActive
                                                            ? "bg-black/20"
                                                            : "bg-[var(--bg-inner)] text-[var(--text-secondary)] border border-[var(--border-subtle)]"
                                                    }`}
                                                >
                                                    {count}
                                                </span>
                                                <span className="flex items-center opacity-0 transition-opacity group-hover/row:opacity-100 focus-within:opacity-100">
                                                    <span
                                                        role="button"
                                                        tabIndex={0}
                                                        onClick={(event) => {
                                                            event.stopPropagation();
                                                            setIsCreating(false);
                                                            setRenamingId(
                                                                folder.id,
                                                            );
                                                            setRenameDraft(
                                                                folder.name,
                                                            );
                                                        }}
                                                        onKeyDown={(event) => {
                                                            if (
                                                                event.key !==
                                                                "Enter"
                                                            )
                                                                return;
                                                            event.stopPropagation();
                                                            setIsCreating(false);
                                                            setRenamingId(
                                                                folder.id,
                                                            );
                                                            setRenameDraft(
                                                                folder.name,
                                                            );
                                                        }}
                                                        title={t(
                                                            "soundboard.renameFolder",
                                                        )}
                                                        className={`flex h-6 w-6 items-center justify-center rounded-[22px] transition-colors cursor-pointer ${
                                                            isActive
                                                                ? "hover:bg-black/20"
                                                                : "text-[var(--text-secondary)] hover:bg-[var(--bg-card-hover)] hover:text-[var(--text-primary)]"
                                                        }`}
                                                    >
                                                        <Pencil className="h-3 w-3" />
                                                    </span>
                                                    {folders.length > 1 && (
                                                        <span
                                                            role="button"
                                                            tabIndex={0}
                                                            onClick={(event) => {
                                                                event.stopPropagation();
                                                                onDelete(
                                                                    folder.id,
                                                                );
                                                            }}
                                                            onKeyDown={(
                                                                event,
                                                            ) => {
                                                                if (
                                                                    event.key !==
                                                                    "Enter"
                                                                )
                                                                    return;
                                                                event.stopPropagation();
                                                                onDelete(
                                                                    folder.id,
                                                                );
                                                            }}
                                                            title={`${t(
                                                                "soundboard.deleteFolder",
                                                            )} · ${t(
                                                                "soundboard.deleteFolderHint",
                                                            )}`}
                                                            className={`flex h-6 w-6 items-center justify-center rounded-[22px] transition-colors cursor-pointer ${
                                                                isActive
                                                                    ? "hover:bg-black/20"
                                                                    : "text-[var(--text-secondary)] hover:bg-rose-500/10 hover:text-rose-400"
                                                            }`}
                                                        >
                                                            <Trash2 className="h-3 w-3" />
                                                        </span>
                                                    )}
                                                </span>
                                            </motion.span>
                                        )}
                                    </AnimatePresence>
                                </motion.button>
                            );
                        })}

                        {/* New folder row: mirrors a sidebar nav row. */}
                        <motion.button
                            type="button"
                            onClick={() => {
                                setIsOpen(true);
                                setIsCreating(true);
                                setRenamingId(null);
                            }}
                            whileTap={{ scale: 0.96 }}
                            title={!expanded ? t("soundboard.newFolder") : undefined}
                            className="group/new relative flex h-11 w-full flex-row-reverse items-center justify-start rounded-[22px] px-[12px] font-medium text-[var(--text-secondary)] transition-colors cursor-pointer hover:bg-[var(--bg-card-hover)] hover:text-[var(--text-primary)]"
                        >
                            <span className="relative z-10 flex h-[18px] w-[18px] shrink-0 items-center justify-center">
                                <Plus className="h-[18px] w-[18px]" />
                            </span>

                            <AnimatePresence initial={false}>
                                {expanded && (
                                    <motion.span
                                        key="label"
                                        initial={{ opacity: 0, x: 8 }}
                                        animate={{ opacity: 1, x: 0 }}
                                        exit={{ opacity: 0, x: 6 }}
                                        transition={labelTransition}
                                        className="relative z-10 mr-3 min-w-0 whitespace-nowrap text-[13px] truncate"
                                    >
                                        {t("soundboard.newFolder")}
                                    </motion.span>
                                )}
                            </AnimatePresence>
                        </motion.button>

                        <AnimatePresence initial={false}>
                            {isCreating && (
                                <motion.div
                                    key="folder-create-row"
                                    initial={{ opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: "auto" }}
                                    exit={{ opacity: 0, height: 0 }}
                                    transition={navSpring}
                                    className="flex shrink-0 flex-row-reverse items-center gap-2 overflow-hidden rounded-[22px] border border-dashed border-[var(--accent-border)] bg-[var(--bg-inner)] px-3 py-2.5"
                                >
                                    <Plus className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                                    <input
                                        ref={createInputRef}
                                        value={createDraft}
                                        onChange={(event) =>
                                            setCreateDraft(event.target.value)
                                        }
                                        onKeyDown={(event) => {
                                            if (event.key === "Enter") {
                                                commitCreate();
                                            } else if (event.key === "Escape") {
                                                setCreateDraft("");
                                                setIsCreating(false);
                                            }
                                        }}
                                        onBlur={commitCreate}
                                        placeholder={t(
                                            "soundboard.folderNamePlaceholder",
                                        )}
                                        className="min-w-0 flex-1 bg-transparent text-[13px] font-semibold text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none"
                                    />
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                </motion.nav>
            </div>

        </div>
    );
}
