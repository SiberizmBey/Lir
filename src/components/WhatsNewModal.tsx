import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
    AppWindow,
    ChevronLeft,
    ChevronRight,
    Clock,
    KeyRound,
    MessageCircle,
    Minimize2,
    Music,
    Power,
    ShieldCheck,
    Sparkles,
    Users,
    X,
} from "lucide-react";
import { useTranslation } from "../i18n";

interface WhatsNewModalProps {
    open: boolean;
    version: string;
    onClose: () => void;
}

const SPRING_CARD = { type: "spring", stiffness: 390, damping: 28 } as const;

export function WhatsNewModal({
    open,
    version,
    onClose,
}: WhatsNewModalProps) {
    const { t } = useTranslation();
    const [pageIndex, setPageIndex] = useState(0);

    const pages = [
        {
            title: t("whatsNew.roomsPageTitle"),
            summary: t("whatsNew.roomsPageDesc"),
            items: [
                {
                    icon: Users,
                    title: t("whatsNew.accountTitle"),
                    description: t("whatsNew.accountDesc"),
                },
                {
                    icon: Music,
                    title: t("whatsNew.roomSharingTitle"),
                    description: t("whatsNew.roomSharingDesc"),
                },
                {
                    icon: KeyRound,
                    title: t("whatsNew.roomPrivacyTitle"),
                    description: t("whatsNew.roomPrivacyDesc"),
                },
                {
                    icon: MessageCircle,
                    title: t("whatsNew.chatTitle"),
                    description: t("whatsNew.chatDesc"),
                },
            ],
        },
        {
            title: t("whatsNew.startupPageTitle"),
            summary: t("whatsNew.startupPageDesc"),
            items: [
                {
                    icon: Power,
                    title: t("whatsNew.motorTitle"),
                    description: t("whatsNew.motorDesc"),
                },
                {
                    icon: AppWindow,
                    title: t("whatsNew.startupModesTitle"),
                    description: t("whatsNew.startupModesDesc"),
                },
                {
                    icon: Minimize2,
                    title: t("whatsNew.trayTitle"),
                    description: t("whatsNew.trayDesc"),
                },
                {
                    icon: ShieldCheck,
                    title: t("whatsNew.closeTitle"),
                    description: t("whatsNew.closeDesc"),
                },
            ],
        },
        {
            title: t("whatsNew.mobilePageTitle"),
            summary: t("whatsNew.mobilePageDesc"),
            items: [
                {
                    icon: Music,
                    title: t("whatsNew.mobileMusicTitle"),
                    description: t("whatsNew.mobileMusicDesc"),
                },
                {
                    icon: Clock,
                    title: t("whatsNew.standbyTitle"),
                    description: t("whatsNew.standbyDesc"),
                },
            ],
        },
    ];

    useEffect(() => {
        if (open) setPageIndex(0);
    }, [open, version]);

    const page = pages[pageIndex];
    const isLastPage = pageIndex === pages.length - 1;

    return (
        <AnimatePresence>
            {open && (
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="fixed inset-0 z-[70] flex items-center justify-center p-4 backdrop-blur-sm"
                    style={{ backgroundColor: "var(--modal-backdrop)" }}
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) onClose();
                    }}
                >
                    <motion.div
                        initial={{ opacity: 0, scale: 0.96, y: 12 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.97, y: 8 }}
                        transition={SPRING_CARD}
                        role="dialog"
                        aria-modal="true"
                        aria-label={t("whatsNew.title")}
                        className="w-full max-w-2xl max-h-[85vh] bg-[var(--bg-modal)] border border-[var(--border-card)] ui-modal overflow-hidden flex flex-col"
                    >
                        <div className="px-5 sm:px-6 pt-5 pb-4 border-b border-[var(--border-subtle)] flex items-start justify-between gap-4 shrink-0">
                            <div className="flex items-start gap-3">
                                <div className="w-10 h-10 ui-inner bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                                    <Sparkles className="w-4.5 h-4.5" />
                                </div>
                                <div>
                                    <p className="text-[10px] font-mono uppercase tracking-wider text-[var(--accent-text)]">
                                        Lir {version}
                                    </p>
                                    <h2 className="mt-1 text-lg font-bold text-[var(--text-primary)]">
                                        {t("whatsNew.title")}
                                    </h2>
                                </div>
                            </div>
                            <motion.button
                                type="button"
                                whileTap={{ scale: 0.9 }}
                                onClick={onClose}
                                className="w-8 h-8 ui-control bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-hover)] flex items-center justify-center cursor-pointer shrink-0"
                                aria-label={t("common.close")}
                            >
                                <X className="w-4 h-4" />
                            </motion.button>
                        </div>

                        <div className="p-5 sm:p-6 overflow-y-auto flex-1 min-h-0">
                            <AnimatePresence mode="wait" initial={false}>
                                <motion.section
                                    key={pageIndex}
                                    initial={{ opacity: 0, x: 12 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    exit={{ opacity: 0, x: -12 }}
                                    transition={{ duration: 0.16 }}
                                    aria-live="polite"
                                >
                                    <div className="mb-4">
                                        <h3 className="text-sm font-bold text-[var(--text-primary)]">
                                            {page.title}
                                        </h3>
                                        <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                                            {page.summary}
                                        </p>
                                    </div>
                                    <div className="grid grid-cols-1 gap-2.5">
                                        {page.items.map((item, index) => {
                                            const Icon = item.icon;
                                            return (
                                                <motion.div
                                                    key={item.title}
                                                    initial={{ opacity: 0, y: 5 }}
                                                    animate={{ opacity: 1, y: 0 }}
                                                    transition={{
                                                        delay: 0.04 + index * 0.035,
                                                    }}
                                                    className="flex items-start gap-3 px-3.5 py-3 ui-inner border border-[var(--border-subtle)] bg-[var(--bg-inner)]"
                                                >
                                                    <div className="w-8 h-8 ui-control bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                                                        <Icon className="w-4 h-4" />
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                                                            {item.title}
                                                        </p>
                                                        <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                                                            {item.description}
                                                        </p>
                                                    </div>
                                                </motion.div>
                                            );
                                        })}
                                    </div>
                                </motion.section>
                            </AnimatePresence>
                            <p className="mt-4 text-[10px] leading-relaxed text-[var(--text-muted)]">
                                {t("whatsNew.footerNote")}
                            </p>
                        </div>

                        <div className="px-5 sm:px-6 py-3.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3 shrink-0">
                            <motion.button
                                type="button"
                                whileTap={{ scale: 0.95 }}
                                disabled={pageIndex === 0}
                                onClick={() =>
                                    setPageIndex((current) => Math.max(0, current - 1))
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-2 ui-control border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                            >
                                <ChevronLeft className="w-3.5 h-3.5" />
                                {t("whatsNew.previous")}
                            </motion.button>

                            <div className="flex items-center gap-2" aria-label={t("whatsNew.pageIndicator", { current: pageIndex + 1, total: pages.length })}>
                                <div className="flex items-center gap-1.5">
                                    {pages.map((item, index) => (
                                        <button
                                            key={item.title}
                                            type="button"
                                            onClick={() => setPageIndex(index)}
                                            aria-label={t("whatsNew.goToPage", { page: index + 1 })}
                                            aria-current={index === pageIndex ? "step" : undefined}
                                            className={`h-1.5 rounded-full transition-all cursor-pointer ${
                                                index === pageIndex
                                                    ? "w-5 bg-[var(--accent)]"
                                                    : "w-1.5 bg-[var(--text-muted)] opacity-50"
                                            }`}
                                        />
                                    ))}
                                </div>
                                <span className="text-[10px] font-mono text-[var(--text-muted)]">
                                    {t("whatsNew.pageIndicator", {
                                        current: pageIndex + 1,
                                        total: pages.length,
                                    })}
                                </span>
                            </div>

                            {isLastPage ? (
                                <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.96 }}
                                    onClick={onClose}
                                    className="btn-accent px-4 py-2 ui-control text-xs font-semibold cursor-pointer"
                                >
                                    {t("whatsNew.gotIt")}
                                </motion.button>
                            ) : (
                                <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.96 }}
                                    onClick={() =>
                                        setPageIndex((current) =>
                                            Math.min(pages.length - 1, current + 1),
                                        )
                                    }
                                    className="btn-accent inline-flex items-center gap-1 px-4 py-2 ui-control text-xs font-semibold cursor-pointer"
                                >
                                    {t("whatsNew.next")}
                                    <ChevronRight className="w-3.5 h-3.5" />
                                </motion.button>
                            )}
                        </div>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    );
}
