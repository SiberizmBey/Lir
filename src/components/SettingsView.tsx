import { useState, useEffect, type ReactElement } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
    RefreshCw,
    Sliders,
    AlertCircle,
    Bot,
    Image as ImageIcon,
    Upload,
    Trash2,
    Settings,
    Palette,
    Layers,
    AppWindow,
    Square,
    Check,
    Monitor,
    Sparkles,
    Moon,
    Sun,
    Languages,
    ShieldAlert,
    Plus,
    Search,
    Smartphone,
    Wifi,
    Copy,
    KeyRound,
    X,
    Globe,
    Link2,
    Compass,
    Wand2,
    Zap,
    Keyboard,
    Power,
    AudioLines,
} from "lucide-react";
import { useTranslation } from "../i18n";
import { AudioRoutingView } from "./AudioRoutingView";
import {
    AudioRoutingConfig,
    AppearanceSettings,
    AppTheme,
    AutoKeyRule,
    AutoKeysConfig,
    UIStyle,
    DiscordStatus,
    HotkeyFilterConfig,
    HotkeyFilterStatus,
    InstalledAppInfo,
    RemoteConnectedClient,
    RemoteHostStatus,
    RelayBridgeConfig,
    RelayBridgeConnectionState,
} from "../types/sound";
import {
    ACCENT_PRESETS,
    DEFAULT_ACCENT_COLOR,
    normalizeHexColor,
} from "../utils/accentColors";
import { extractHotkeyFromKeyboardEvent } from "../utils/hotkeys";

interface SettingsViewProps {
    routingConfig: AudioRoutingConfig;
    onRoutingConfigChange: (config: AudioRoutingConfig) => void;
    onResetToDefaults: () => void;
    onStopAllHotkeyCaptureChange: (capturing: boolean) => Promise<void>;
    isElectron: boolean;
    discordStatus: DiscordStatus;
    onReconnectDiscord: () => Promise<void>;
    theme: AppTheme;
    systemPrefersDark: boolean;
    onThemeChange: (theme: AppTheme) => void;
    accentColor: string;
    onAccentColorChange: (color: string) => void;
    uiStyle: UIStyle;
    onUiStyleChange: (style: UIStyle) => void;
    appearance: AppearanceSettings;
    onAppearanceChange: (appearance: AppearanceSettings) => Promise<boolean>;
    hotkeyFilterConfig: HotkeyFilterConfig;
    onHotkeyFilterConfigChange: (config: HotkeyFilterConfig) => void;
    hotkeyFilterStatus: HotkeyFilterStatus;
    autoKeysConfig: AutoKeysConfig;
    onAutoKeysConfigChange: (config: AutoKeysConfig) => void;
    remoteHostConnected: boolean;
    remoteClients: RemoteConnectedClient[];
    relayBridgeConfig: RelayBridgeConfig;
    onRelayBridgeConfigChange: (config: RelayBridgeConfig) => void;
    relayBridgeStatus: RelayBridgeConnectionState;
    relayClients: RemoteConnectedClient[];
    onOpenSetupWizard: () => void;
    onStartTour: () => void;
    onOpenWhatsNew: () => void;
    forcedSettingsTab?: "general" | "audio" | "theme" | "other" | null;
}

const VIEW_EASE = [0.22, 1, 0.36, 1] as const;
const SPRING_PILL = { type: "spring", stiffness: 480, damping: 34 } as const;
const SPRING_CARD = { type: "spring", stiffness: 400, damping: 28 } as const;
const SPRING_SWITCH = { type: "spring", stiffness: 540, damping: 32 } as const;

const MAX_BACKGROUND_FILE_SIZE = 20 * 1024 * 1024;
const MAX_BACKGROUND_DATA_SIZE = 1.5 * 1024 * 1024;

function LirSwitch({
    checked,
    onToggle,
    ariaLabel,
    disabled = false,
    compact = false,
}: {
    checked: boolean;
    onToggle: () => void;
    ariaLabel?: string;
    disabled?: boolean;
    compact?: boolean;
}) {
    return (
        <motion.button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-label={ariaLabel}
            disabled={disabled}
            whileTap={disabled ? undefined : { scale: 0.92 }}
            onClick={onToggle}
            className={`${
                compact ? "h-5 w-9" : "h-6 w-10"
            } p-0.5 flex items-center ui-control transition-colors border cursor-pointer shrink-0 disabled:opacity-45 disabled:cursor-not-allowed ${
                checked
                    ? "bg-[var(--accent)] border-transparent justify-end"
                    : "bg-[var(--bg-input)] border-[var(--border-input)] justify-start"
            }`}
        >
            <motion.span
                layout
                transition={SPRING_SWITCH}
                className={`${
                    compact ? "h-3.5 w-3.5" : "h-4.5 w-4.5"
                } ui-control bg-white shadow-sm block`}
            />
        </motion.button>
    );
}

async function prepareBackgroundImage(file: File): Promise<string> {
    if (!file.type.startsWith("image/")) {
        throw new Error("Lütfen geçerli bir görsel dosyası seçin.");
    }
    if (file.size > MAX_BACKGROUND_FILE_SIZE) {
        throw new Error("Görsel dosyası 20 MB sınırını aşamaz.");
    }

    const source = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
            typeof reader.result === "string"
                ? resolve(reader.result)
                : reject(new Error("Görsel dosyası okunamadı."));
        reader.onerror = () => reject(new Error("Görsel dosyası okunamadı."));
        reader.readAsDataURL(file);
    });

    if (
        file.type.toLowerCase() === "image/gif" ||
        file.name.toLowerCase().endsWith(".gif")
    ) {
        return source.replace(/^data:[^;,]*/, "data:image/gif");
    }

    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const element = new Image();
        element.onload = () => resolve(element);
        element.onerror = () => reject(new Error("Görsel dosyası açılamadı."));
        element.src = source;
    });

    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) {
        throw new Error("Görsel işlemek için canvas başlatılamadı.");
    }

    let scale = Math.min(
        1,
        1920 / Math.max(image.naturalWidth, image.naturalHeight),
    );
    let quality = 0.82;
    let compressed = "";
    for (let attempt = 0; attempt < 5; attempt += 1) {
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        context.fillStyle = "#000";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        compressed = canvas.toDataURL("image/jpeg", quality);
        if (compressed.length * 0.75 <= MAX_BACKGROUND_DATA_SIZE) {
            return compressed;
        }
        scale *= 0.8;
        quality = Math.max(0.5, quality - 0.08);
    }

    throw new Error("Bu görsel saklama alanı için küçültülemiyor.");
}

export function SettingsView({
    routingConfig,
    onRoutingConfigChange,
    onResetToDefaults,
    onStopAllHotkeyCaptureChange,
    isElectron,
    discordStatus,
    onReconnectDiscord,
    theme,
    systemPrefersDark,
    onThemeChange,
    accentColor,
    onAccentColorChange,
    uiStyle,
    onUiStyleChange,
    appearance,
    onAppearanceChange,
    hotkeyFilterConfig,
    onHotkeyFilterConfigChange,
    hotkeyFilterStatus,
    autoKeysConfig,
    onAutoKeysConfigChange,
    remoteHostConnected,
    remoteClients,
    relayBridgeConfig,
    onRelayBridgeConfigChange,
    relayBridgeStatus,
    relayClients,
    onOpenSetupWizard,
    onStartTour,
    onOpenWhatsNew,
    forcedSettingsTab = null,
}: SettingsViewProps): ReactElement {
    const { t, language, languageMode, setLanguage, languages } = useTranslation();
    const [feedbackMessage, setFeedbackMessage] = useState<{
        type: "success" | "error" | "info";
        text: string;
    } | null>(null);
    const [isPreparingBackground, setIsPreparingBackground] = useState(false);
    const [isCapturingStopHotkey, setIsCapturingStopHotkey] = useState(false);

    // Settings tabs
    const [activeSettingsTab, setActiveSettingsTab] = useState<
        "general" | "audio" | "startup" | "theme" | "other"
    >("general");
    const [startupMode, setStartupMode] = useState<
        "motor" | "normal" | "background" | "none"
    >("motor");
    const [trayVisible, setTrayVisibleState] = useState(true);
    const [closeBehavior, setCloseBehaviorState] = useState<
        "continue" | "quit"
    >("continue");
    const [isStartupBusy, setIsStartupBusy] = useState(false);

    useEffect(() => {
        if (!isElectron || !window.electronAPI?.getStartupStatus) return;
        void window.electronAPI.getStartupStatus().then((status) => {
            setStartupMode(status.startupMode);
            setTrayVisibleState(status.trayVisible);
            setCloseBehaviorState(status.closeBehavior === "quit" ? "quit" : "continue");
        });
    }, [isElectron]);

    const handleStartupModeChange = async (
        mode: "motor" | "normal" | "background" | "none",
    ) => {
        if (!window.electronAPI?.setStartupMode) return;
        if (mode === "none") {
            setFeedbackMessage({
                type: "info",
                text: t("settings.startupNoneWarning"),
            });
        }
        setIsStartupBusy(true);
        try {
            const success = await window.electronAPI.setStartupMode(mode);
            if (success) setStartupMode(mode);
        } finally {
            setIsStartupBusy(false);
        }
    };

    const handleTrayVisibleChange = async (visible: boolean) => {
        if (!window.electronAPI?.setTrayVisible) return;
        setIsStartupBusy(true);
        try {
            const success = await window.electronAPI.setTrayVisible(visible);
            if (success) setTrayVisibleState(visible);
        } finally {
            setIsStartupBusy(false);
        }
    };

    const handleCloseBehaviorChange = async (
        behavior: "continue" | "quit",
    ) => {
        if (!window.electronAPI?.setCloseBehavior) return;
        setIsStartupBusy(true);
        try {
            const success = await window.electronAPI.setCloseBehavior(behavior);
            if (success) setCloseBehaviorState(behavior);
        } finally {
            setIsStartupBusy(false);
        }
    };

    useEffect(() => {
        if (forcedSettingsTab) {
            setActiveSettingsTab(forcedSettingsTab);
        }
    }, [forcedSettingsTab]);

    // Auto keys states
    const [capturingAutoKeyId, setCapturingAutoKeyId] = useState<string | null>(null);
    const [capturingAutoKeyField, setCapturingAutoKeyField] = useState<
        "trigger" | "target"
    >("trigger");
    const [autoKeyAppDrafts, setAutoKeyAppDrafts] = useState<Record<string, string>>({});

    // Hotkey App Filter states
    const [isAppsModalOpen, setIsAppsModalOpen] = useState(false);
    const [installedApps, setInstalledApps] = useState<InstalledAppInfo[]>([]);
    const [isLoadingApps, setIsLoadingApps] = useState(false);
    const [appSearchQuery, setAppSearchQuery] = useState("");
    const [manualRuleName, setManualRuleName] = useState("");
    const [manualRuleProcess, setManualRuleProcess] = useState("");
    const [manualRuleTitle, setManualRuleTitle] = useState("");

    // Remote Companion LAN Bridge states
    const [remoteStatus, setRemoteStatus] = useState<RemoteHostStatus | null>(null);
    const [remoteDeviceNameDraft, setRemoteDeviceNameDraft] = useState("");
    const [isUpdatingRemote, setIsUpdatingRemote] = useState(false);
    const [copiedField, setCopiedField] = useState<string | null>(null);

    const resolvedThemeIsDark = theme === "system" ? systemPrefersDark : theme !== "light";

    const loadRemoteHostStatus = async () => {
        try {
            const res = await fetch("/api/remote/host-status");
            if (!res.ok) return;
            const data = (await res.json()) as RemoteHostStatus;
            setRemoteStatus(data);
            setRemoteDeviceNameDraft((prev) => prev || data.deviceName);
        } catch {
            // Backend remote API may not be running in pure static mode
        }
    };

    useEffect(() => {
        void loadRemoteHostStatus();
    }, [remoteHostConnected]);

    const updateRemoteHostConfig = async (patch: {
        enabled?: boolean;
        deviceName?: string;
        requirePin?: boolean;
        regeneratePin?: boolean;
    }) => {
        setIsUpdatingRemote(true);
        try {
            const res = await fetch("/api/remote/host-config", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(patch),
            });
            if (res.ok) {
                const data = (await res.json()) as RemoteHostStatus;
                setRemoteStatus(data);
                setRemoteDeviceNameDraft(data.deviceName);
            }
        } catch (err) {
            console.warn("Remote host config update failed:", err);
        } finally {
            setIsUpdatingRemote(false);
        }
    };

    const handleCopyText = (key: string, value: string) => {
        void navigator.clipboard?.writeText(value);
        setCopiedField(key);
        window.setTimeout(() => {
            setCopiedField((cur) => (cur === key ? null : cur));
        }, 1600);
    };

    const loadSystemApps = async () => {
        setIsLoadingApps(true);
        try {
            if (isElectron && window.electronAPI?.getInstalledApps) {
                const list = await window.electronAPI.getInstalledApps();
                setInstalledApps(Array.isArray(list) ? list : []);
            } else {
                const res = await fetch("/api/system/apps");
                if (res.ok) {
                    const data = (await res.json()) as { apps?: InstalledAppInfo[] };
                    setInstalledApps(Array.isArray(data.apps) ? data.apps : []);
                }
            }
        } catch (err) {
            console.warn("System apps scan failed:", err);
        } finally {
            setIsLoadingApps(false);
        }
    };

    const handleOpenAppsModal = () => {
        setIsAppsModalOpen(true);
        void loadSystemApps();
    };

    const autoKeysSupported =
        isElectron && window.electronAPI?.getPlatform?.() === "win32";

    const updateAutoKeyRule = (ruleId: string, patch: Partial<AutoKeyRule>) => {
        onAutoKeysConfigChange({
            ...autoKeysConfig,
            rules: autoKeysConfig.rules.map((rule) =>
                rule.id === ruleId ? { ...rule, ...patch } : rule,
            ),
        });
    };

    const beginAutoKeyCapture = (
        ruleId: string,
        field: "trigger" | "target",
    ) => {
        setIsCapturingStopHotkey(false);
        void onStopAllHotkeyCaptureChange(true)
            .then(() => {
                setCapturingAutoKeyId(ruleId);
                setCapturingAutoKeyField(field);
            })
            .catch(() =>
                setFeedbackMessage({
                    type: "error",
                    text: t("settings.errorHotkeyCapture"),
                }),
            );
    };

    useEffect(() => {
        if (!capturingAutoKeyId) return;

        const handleAutoKeyCapture = (event: KeyboardEvent) => {
            event.preventDefault();
            event.stopPropagation();

            const hotkey = extractHotkeyFromKeyboardEvent(event);
            if (!hotkey) return;

            updateAutoKeyRule(
                capturingAutoKeyId,
                capturingAutoKeyField === "trigger"
                    ? { triggerHotkey: hotkey }
                    : { hotkey },
            );
            setCapturingAutoKeyId(null);
            setCapturingAutoKeyField("trigger");
            void onStopAllHotkeyCaptureChange(false);
        };

        window.addEventListener("keydown", handleAutoKeyCapture, true);
        return () => {
            window.removeEventListener("keydown", handleAutoKeyCapture, true);
        };
    }, [
        capturingAutoKeyId,
        capturingAutoKeyField,
        autoKeysConfig,
        onAutoKeysConfigChange,
        onStopAllHotkeyCaptureChange,
    ]);

    const handleAddAutoKeyRule = () => {
        const rule: AutoKeyRule = {
            id: `autokey-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: t("autoKeys.defaultName", {
                count: autoKeysConfig.rules.length + 1,
            }),
            triggerHotkey: "",
            hotkey: "",
            enabled: true,
            mode: "hold",
            onlyByHotkey: false,
            condition: "always",
            apps: [],
            addedAt: Date.now(),
        };
        onAutoKeysConfigChange({
            ...autoKeysConfig,
            rules: [...autoKeysConfig.rules, rule],
        });
    };

    const handleRemoveAutoKeyRule = (ruleId: string) => {
        onAutoKeysConfigChange({
            ...autoKeysConfig,
            rules: autoKeysConfig.rules.filter((rule) => rule.id !== ruleId),
        });
    };

    const handleAddAutoKeyApp = (rule: AutoKeyRule) => {
        const draft = (autoKeyAppDrafts[rule.id] || "").trim();
        if (!draft) return;
        const exists = rule.apps.some(
            (app) => app.toLowerCase() === draft.toLowerCase(),
        );
        if (!exists) {
            updateAutoKeyRule(rule.id, { apps: [...rule.apps, draft] });
        }
        setAutoKeyAppDrafts((prev) => ({ ...prev, [rule.id]: "" }));
    };

    const handleAddAppRule = (
        name: string,
        processName: string,
        titleMatch?: string,
    ) => {
        const cleanProc = processName.trim();
        if (!cleanProc) return;
        const cleanTitle = titleMatch?.trim() || undefined;
        const norm = (v: string) => v.trim().toLowerCase().replace(/\.exe$/, "");

        const exists = hotkeyFilterConfig.allowedApps.some(
            (r) =>
                norm(r.processName) === norm(cleanProc) &&
                (r.titleMatch || "").toLowerCase() === (cleanTitle || "").toLowerCase(),
        );
        if (exists) return;

        onHotkeyFilterConfigChange({
            ...hotkeyFilterConfig,
            allowedApps: [
                {
                    id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    name: name.trim() || cleanProc,
                    processName: cleanProc,
                    titleMatch: cleanTitle,
                    enabled: true,
                    addedAt: Date.now(),
                },
                ...hotkeyFilterConfig.allowedApps,
            ],
        });
    };

    useEffect(() => {
        if (!isCapturingStopHotkey) return;

        const handleStopHotkeyCapture = (event: KeyboardEvent) => {
            event.preventDefault();
            event.stopPropagation();

            const hotkey = extractHotkeyFromKeyboardEvent(event);
            if (!hotkey) return;

            onRoutingConfigChange({ ...routingConfig, stopAllHotkey: hotkey });
            setIsCapturingStopHotkey(false);
            void onStopAllHotkeyCaptureChange(false);
        };

        window.addEventListener("keydown", handleStopHotkeyCapture, true);
        return () => {
            window.removeEventListener(
                "keydown",
                handleStopHotkeyCapture,
                true,
            );
        };
    }, [
        isCapturingStopHotkey,
        onRoutingConfigChange,
        onStopAllHotkeyCaptureChange,
        routingConfig,
    ]);

    useEffect(
        () => () => void onStopAllHotkeyCaptureChange(false),
        [onStopAllHotkeyCaptureChange],
    );

    const updateAppearance = async (next: AppearanceSettings) => {
        if (await onAppearanceChange(next)) {
            setFeedbackMessage(null);
        } else {
            setFeedbackMessage({
                type: "error",
                text: t("settings.errorAppearanceSave"),
            });
        }
    };

    const handleBackgroundImage = async (
        event: React.ChangeEvent<HTMLInputElement>,
    ) => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (!file) return;

        setIsPreparingBackground(true);
        try {
            const backgroundImage = await prepareBackgroundImage(file);
            await updateAppearance({ ...appearance, backgroundImage });
        } catch (error) {
            const message =
                error instanceof Error ? error.message : String(error);
            setFeedbackMessage({ type: "error", text: message });
        } finally {
            setIsPreparingBackground(false);
        }
    };

    const designLanguages: Array<{
        id: UIStyle;
        title: string;
        description: string;
        icon: typeof Layers;
        iconClass: string;
    }> = [
        {
            id: "gama",
            title: t("settings.gamaTitle"),
            description: t("settings.gamaDesc"),
            icon: Layers,
            iconClass: "text-[var(--accent-text)]",
        },
        {
            id: "win11",
            title: t("settings.win11Title"),
            description: t("settings.win11Desc"),
            icon: AppWindow,
            iconClass: "text-sky-400",
        },
        {
            id: "win10",
            title: t("settings.win10Title"),
            description: t("settings.win10Desc"),
            icon: Square,
            iconClass: "text-[var(--text-secondary)]",
        },
    ];

    return (
        <div className="flex-1 flex flex-col gap-6 w-full">
            {/* Frameless Lir Studio Header + Right Segmented Tab Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                    <motion.div
                        whileHover={{ rotate: 24, scale: 1.05 }}
                        transition={SPRING_CARD}
                        className="w-11 h-11 ui-inner bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent-text)] flex items-center justify-center shrink-0"
                    >
                        <Settings className="w-5 h-5" />
                    </motion.div>
                    <div>
                        <h1 className="text-lg font-bold text-[var(--text-primary)] tracking-tight">
                            {t("settings.title")}
                        </h1>
                        <p className="text-xs sm:text-[13px] text-[var(--text-secondary)] mt-0.5">
                            {t("settings.subtitle")}
                        </p>
                    </div>
                </div>

                {/* Segmented Tab Bar (Spring layoutId Pill matching Soundboard & External Source) */}
                <div
                    data-tour="settings-tabs"
                    className="inline-flex flex-wrap items-center p-1 ui-control bg-[var(--bg-island)] border border-[var(--border-subtle)] gap-1 self-start sm:self-auto shrink-0"
                >
                    {(
                        [
                            { id: "general", label: t("settings.tabGeneral"), icon: Sliders },
                            { id: "audio", label: t("settings.tabAudio"), icon: AudioLines },
                            { id: "startup", label: t("settings.tabStartup"), icon: Power },
                            { id: "theme", label: t("settings.tabTheme"), icon: Palette },
                            { id: "other", label: t("settings.tabOther"), icon: Settings },
                        ] as const
                    ).map((tab) => {
                        const isActive = activeSettingsTab === tab.id;
                        const Icon = tab.icon;
                        return (
                            <motion.button
                                key={tab.id}
                                type="button"
                                whileTap={{ scale: 0.96 }}
                                onClick={() => setActiveSettingsTab(tab.id)}
                                className={`relative flex items-center gap-1.5 px-3.5 py-1.5 ui-control text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                    isActive
                                        ? ""
                                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                }`}
                                style={
                                    isActive
                                        ? { color: "var(--btn-primary-text)" }
                                        : undefined
                                }
                            >
                                {isActive && (
                                    <motion.span
                                        layoutId="settingsTabPill"
                                        transition={SPRING_PILL}
                                        className="absolute inset-0 ui-control"
                                        style={{ backgroundColor: "var(--btn-primary-bg)" }}
                                    />
                                )}
                                <Icon className="relative z-10 w-3.5 h-3.5" />
                                <span className="relative z-10">{tab.label}</span>
                            </motion.button>
                        );
                    })}
                </div>
            </div>

            {/* Theme-Safe Feedback Banner */}
            <AnimatePresence>
                {feedbackMessage && (
                    <motion.div
                        initial={{ opacity: 0, y: -8, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -8, scale: 0.98 }}
                        transition={{ duration: 0.2, ease: VIEW_EASE }}
                        className={`px-3.5 py-2.5 ui-inner border text-xs flex items-center justify-between gap-3 ${
                            feedbackMessage.type === "error"
                                ? "bg-rose-500/12 border-rose-500/35 text-rose-500"
                                : feedbackMessage.type === "success"
                                  ? "bg-[var(--accent-subtle)] border-[var(--accent-border)] text-[var(--text-primary)]"
                                  : "bg-[var(--bg-card)] border-[var(--border-card)] text-[var(--text-primary)]"
                        }`}
                    >
                        <div className="flex items-center gap-2 min-w-0">
                            <AlertCircle className="w-4 h-4 shrink-0" />
                            <span className="font-medium truncate">{feedbackMessage.text}</span>
                        </div>
                        <motion.button
                            type="button"
                            whileTap={{ scale: 0.88 }}
                            onClick={() => setFeedbackMessage(null)}
                            className="p-1 ui-control text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                        >
                            <X className="w-3.5 h-3.5" />
                        </motion.button>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Tab Views */}
            <AnimatePresence mode="wait">
                {activeSettingsTab === "audio" && (
                    <motion.div
                        key="settings-tab-audio"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.2, ease: VIEW_EASE }}
                    >
                        <AudioRoutingView
                            routingConfig={routingConfig}
                            onRoutingConfigChange={onRoutingConfigChange}
                            isElectron={isElectron}
                        />
                    </motion.div>
                )}
                {/* -----------------------------------------------------------
                    TAB 1: GENERAL & CONTROLS
                   ----------------------------------------------------------- */}
                {activeSettingsTab === "general" && (
                    <motion.div
                        key="settings-tab-general"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.2, ease: VIEW_EASE }}
                        className="flex flex-col gap-5"
                    >
                        {/* 1. Audio & Playback Controls (Single-Elevation Card with Hairline Dividers) */}
                        <section className="app-card ui-card card-ambient-glow border border-[var(--border-card)] p-5 sm:p-6 flex flex-col gap-5">
                            <div className="flex items-center gap-2.5 pb-3 border-b border-[var(--border-subtle)]">
                                <Sliders className="w-4 h-4 text-[var(--accent-text)]" />
                                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                                    {t("settings.generalSoundpadTitle")}
                                </h2>
                            </div>

                            <div className="divide-y divide-[var(--border-subtle)]">
                                {/* Row 1: Stop All Hotkey & Playback Mode */}
                                <div className="pb-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
                                    <div className="flex items-center justify-between gap-4">
                                        <div className="min-w-0">
                                            <p className="text-xs font-semibold text-[var(--text-primary)]">
                                                {t("settings.stopAllHotkeyTitle")}
                                            </p>
                                            <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                                                {t("settings.stopAllHotkeyDesc")}
                                            </p>
                                        </div>
                                        <motion.button
                                            type="button"
                                            whileTap={{ scale: 0.96 }}
                                            onClick={() => {
                                                const next = !isCapturingStopHotkey;
                                                if (!next) {
                                                    setIsCapturingStopHotkey(false);
                                                    void onStopAllHotkeyCaptureChange(false);
                                                    return;
                                                }
                                                void onStopAllHotkeyCaptureChange(true)
                                                    .then(() => {
                                                        setFeedbackMessage(null);
                                                        setIsCapturingStopHotkey(true);
                                                    })
                                                    .catch(() => {
                                                        setFeedbackMessage({
                                                            type: "error",
                                                            text: t("settings.errorHotkeyCapture"),
                                                        });
                                                    });
                                            }}
                                            className={`min-w-[136px] px-3.5 py-2 ui-control border font-mono text-xs font-semibold text-center transition-colors cursor-pointer shrink-0 ${
                                                isCapturingStopHotkey
                                                    ? "bg-[var(--accent-subtle)] border-[var(--accent-border)] text-[var(--accent-text)]"
                                                    : "bg-[var(--bg-input)] border-[var(--border-input)] hover:border-[var(--accent-border)] text-[var(--accent-text)]"
                                            }`}
                                        >
                                            {isCapturingStopHotkey
                                                ? t("settings.capturingStopHotkey")
                                                : routingConfig.stopAllHotkey ||
                                                  t("common.noHotkey")}
                                        </motion.button>
                                    </div>

                                    <div className="flex flex-wrap items-center justify-between gap-4">
                                        <div className="min-w-0">
                                            <p className="text-xs font-semibold text-[var(--text-primary)]">
                                                {t("settings.playbackModeTitle")}
                                            </p>
                                            <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                                                {t("settings.playbackModeDesc")}
                                            </p>
                                        </div>
                                        <div className="inline-flex p-1 ui-control bg-[var(--bg-island)] border border-[var(--border-subtle)] gap-1 shrink-0">
                                            {(["overlap", "cutoff"] as const).map((mode) => {
                                                const isActive = routingConfig.playbackMode === mode;
                                                return (
                                                    <motion.button
                                                        key={mode}
                                                        type="button"
                                                        whileTap={{ scale: 0.96 }}
                                                        onClick={() =>
                                                            onRoutingConfigChange({
                                                                ...routingConfig,
                                                                playbackMode: mode,
                                                            })
                                                        }
                                                        className={`relative px-3.5 py-1.5 ui-control text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                                                            isActive
                                                                ? ""
                                                                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                                        }`}
                                                        style={
                                                            isActive
                                                                ? {
                                                                      color: "var(--btn-primary-text)",
                                                                  }
                                                                : undefined
                                                        }
                                                    >
                                                        {isActive && (
                                                            <motion.span
                                                                layoutId="settingsPlaybackModePill"
                                                                transition={SPRING_PILL}
                                                                className="absolute inset-0 ui-control"
                                                                style={{
                                                                    backgroundColor:
                                                                        "var(--btn-primary-bg)",
                                                                }}
                                                            />
                                                        )}
                                                        <span className="relative z-10">
                                                            {mode === "overlap"
                                                                ? t("settings.overlapMode")
                                                                : t("settings.cutoffMode")}
                                                        </span>
                                                    </motion.button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                </div>

                                {/* Row 2: Master Volume & Monitor Volume */}
                                <div className="py-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
                                    <div className="flex flex-col gap-2">
                                        <div className="flex items-center justify-between">
                                            <label className="text-xs font-semibold text-[var(--text-primary)]">
                                                {t("settings.masterVolumeTitle")}
                                            </label>
                                            <span className="text-xs font-mono font-semibold tabular-nums text-[var(--accent-text)]">
                                                %{Math.round(routingConfig.masterVolume * 100)}
                                            </span>
                                        </div>
                                        <input
                                            type="range"
                                            min="0"
                                            max="1.5"
                                            step="0.05"
                                            value={routingConfig.masterVolume}
                                            onChange={(e) =>
                                                onRoutingConfigChange({
                                                    ...routingConfig,
                                                    masterVolume: parseFloat(e.target.value),
                                                })
                                            }
                                            className="w-full cursor-pointer"
                                        />
                                        <p className="text-[11px] text-[var(--text-secondary)]">
                                            {t("settings.masterVolumeDesc")}
                                        </p>
                                    </div>

                                    <div className="flex flex-col gap-2">
                                        <div className="flex items-center justify-between">
                                            <label className="text-xs font-semibold text-[var(--text-primary)]">
                                                {t("settings.monitorVolumeTitle")}
                                            </label>
                                            <span className="text-xs font-mono font-semibold tabular-nums text-[var(--accent-text)]">
                                                %{Math.round(routingConfig.monitorVolume * 100)}
                                            </span>
                                        </div>
                                        <input
                                            type="range"
                                            min="0"
                                            max="1.5"
                                            step="0.05"
                                            value={routingConfig.monitorVolume}
                                            onChange={(e) =>
                                                onRoutingConfigChange({
                                                    ...routingConfig,
                                                    monitorVolume: parseFloat(e.target.value),
                                                })
                                            }
                                            className="w-full cursor-pointer"
                                        />
                                        <p className="text-[11px] text-[var(--text-secondary)]">
                                            {t("settings.monitorVolumeDesc")}
                                        </p>
                                    </div>
                                </div>

                                {/* Row 3: Factory Reset + Discord Rich Presence compact row */}
                                <div className="pt-5 grid grid-cols-1 lg:grid-cols-2 gap-6 items-center">
                                    <div className="flex items-center justify-between gap-4">
                                        <div className="min-w-0">
                                            <p className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                                                <Bot className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                                                <span>{t("settings.discordRpcHeader")}</span>
                                            </p>
                                            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                                                {!isElectron
                                                    ? t("settings.discordDesktopOnly")
                                                    : !routingConfig.discordRpcEnabled
                                                      ? t("settings.discordOff")
                                                      : discordStatus.connected
                                                        ? t("settings.discordConnected", {
                                                              user: discordStatus.username || "",
                                                          })
                                                        : t("settings.discordWaiting")}
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-2.5 shrink-0">
                                            {routingConfig.discordRpcEnabled &&
                                                isElectron &&
                                                !discordStatus.connected && (
                                                    <motion.button
                                                        type="button"
                                                        whileTap={{ scale: 0.94 }}
                                                        onClick={() => void onReconnectDiscord()}
                                                        className="flex items-center gap-1.5 px-3 py-1.5 ui-control bg-[var(--bg-inner)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-xs font-medium cursor-pointer"
                                                    >
                                                        <RefreshCw className="w-3 h-3" />
                                                        <span>{t("settings.reconnect")}</span>
                                                    </motion.button>
                                                )}
                                            <LirSwitch
                                                checked={routingConfig.discordRpcEnabled}
                                                disabled={!isElectron}
                                                ariaLabel="Discord Rich Presence"
                                                onToggle={() =>
                                                    onRoutingConfigChange({
                                                        ...routingConfig,
                                                        discordRpcEnabled:
                                                            !routingConfig.discordRpcEnabled,
                                                    })
                                                }
                                            />
                                        </div>
                                    </div>

                                    <div className="flex items-center justify-between gap-4">
                                        <div className="min-w-0">
                                            <p className="text-xs font-semibold text-[var(--text-primary)]">
                                                {t("settings.factoryResetTitle")}
                                            </p>
                                            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                                                {t("settings.factoryResetDesc")}
                                            </p>
                                        </div>
                                        <motion.button
                                            type="button"
                                            whileTap={{ scale: 0.95 }}
                                            onClick={onResetToDefaults}
                                            className="px-3.5 py-2 ui-control bg-rose-500/12 hover:bg-rose-500/20 border border-rose-500/35 text-rose-500 text-xs font-semibold transition-colors cursor-pointer shrink-0"
                                        >
                                            {t("settings.resetSoundsBtn")}
                                        </motion.button>
                                    </div>
                                </div>
                            </div>
                        </section>

                        {/* 2. App Hotkey Filter + Auto Keys (Side-by-Side Balanced on Wide Screens or Clean Stack) */}
                        <section className="app-card ui-card card-ambient-glow border border-[var(--border-card)] p-5 sm:p-6 flex flex-col gap-5">
                            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
                                <div className="flex items-center gap-2.5">
                                    <ShieldAlert className="w-4 h-4 text-[var(--accent-text)]" />
                                    <div>
                                        <h2 className="text-sm font-bold text-[var(--text-primary)]">
                                            {t("hotkeyFilter.sectionTitle")}
                                        </h2>
                                        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                                            {t("hotkeyFilter.sectionDesc")}
                                        </p>
                                    </div>
                                </div>

                                <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.95 }}
                                    onClick={handleOpenAppsModal}
                                    className="btn-accent flex items-center gap-1.5 px-3.5 py-2 ui-control text-xs font-semibold cursor-pointer shrink-0"
                                >
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>{t("hotkeyFilter.browseAppsBtn")}</span>
                                </motion.button>
                            </div>

                            {/* Clean Unboxed Status Line */}
                            {(() => {
                                const enabledAllowedCount =
                                    hotkeyFilterConfig.allowedApps.filter((r) => r.enabled).length;
                                const isPaused =
                                    hotkeyFilterConfig.manuallyPaused || hotkeyFilterStatus.paused;
                                return (
                                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                                            <span
                                                className={`font-medium ${
                                                    isPaused
                                                        ? "text-amber-500"
                                                        : "text-[var(--accent-text)]"
                                                }`}
                                            >
                                                {hotkeyFilterConfig.manuallyPaused
                                                    ? t("hotkeyFilter.statusPausedManual")
                                                    : hotkeyFilterStatus.paused
                                                      ? hotkeyFilterStatus.reason === "input"
                                                          ? t("hotkeyFilter.statusPausedInput")
                                                          : hotkeyFilterStatus.reason ===
                                                                  "allowlist" ||
                                                              (hotkeyFilterConfig.enabled &&
                                                                  enabledAllowedCount === 0)
                                                            ? t("hotkeyFilter.statusEmptyAllowlist")
                                                            : t("hotkeyFilter.statusPausedByApp", {
                                                                  app:
                                                                      hotkeyFilterStatus.activeProcess ||
                                                                      "—",
                                                              })
                                                      : hotkeyFilterStatus.matchedRuleName
                                                        ? t("hotkeyFilter.statusAllowedActive", {
                                                              rule: hotkeyFilterStatus.matchedRuleName,
                                                          })
                                                        : enabledAllowedCount > 0 &&
                                                            hotkeyFilterConfig.enabled
                                                          ? t("hotkeyFilter.statusWatching", {
                                                                count: enabledAllowedCount,
                                                            })
                                                          : t("hotkeyFilter.statusAllApps")}
                                            </span>
                                            {hotkeyFilterConfig.enabled &&
                                                enabledAllowedCount === 0 && (
                                                    <motion.button
                                                        type="button"
                                                        whileTap={{ scale: 0.95 }}
                                                        onClick={handleOpenAppsModal}
                                                        className="btn-accent px-2.5 py-0.5 ui-control text-[11px] font-semibold cursor-pointer"
                                                    >
                                                        {t("hotkeyFilter.addAppNow")}
                                                    </motion.button>
                                                )}
                                        </div>
                                        <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                                            {hotkeyFilterConfig.enabled &&
                                                hotkeyFilterStatus.activeProcess && (
                                                    <span className="font-mono">
                                                        {t("hotkeyFilter.activeWindow", {
                                                            app: hotkeyFilterStatus.activeProcess,
                                                        })}
                                                    </span>
                                                )}
                                            {!isElectron && (
                                                <span>{t("hotkeyFilter.webDesktopNotice")}</span>
                                            )}
                                        </div>
                                    </div>
                                );
                            })()}

                            {/* 3 Switch Controls in Clean Hairline Row */}
                            <div className="divide-y divide-[var(--border-subtle)] border-t border-b border-[var(--border-subtle)]">
                                {(
                                    [
                                        {
                                            key: "enabled",
                                            title: t("hotkeyFilter.enableFilterTitle"),
                                            desc: t("hotkeyFilter.enableFilterDesc"),
                                            value: hotkeyFilterConfig.enabled,
                                        },
                                        {
                                            key: "manuallyPaused",
                                            title: t("hotkeyFilter.manualPauseTitle"),
                                            desc: t("hotkeyFilter.manualPauseDesc"),
                                            value: hotkeyFilterConfig.manuallyPaused,
                                        },
                                        {
                                            key: "pauseInTextInputs",
                                            title: t("hotkeyFilter.pauseInInputsTitle"),
                                            desc: t("hotkeyFilter.pauseInInputsDesc"),
                                            value: hotkeyFilterConfig.pauseInTextInputs,
                                        },
                                    ] as const
                                ).map((item) => (
                                    <div
                                        key={item.key}
                                        className="py-3.5 flex items-center justify-between gap-4"
                                    >
                                        <div className="min-w-0">
                                            <p className="text-xs font-semibold text-[var(--text-primary)]">
                                                {item.title}
                                            </p>
                                            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                                                {item.desc}
                                            </p>
                                        </div>
                                        <LirSwitch
                                            checked={item.value}
                                            ariaLabel={item.title}
                                            onToggle={() => {
                                                const nextValue = !item.value;
                                                onHotkeyFilterConfigChange({
                                                    ...hotkeyFilterConfig,
                                                    [item.key]: nextValue,
                                                });
                                                if (
                                                    item.key === "enabled" &&
                                                    nextValue &&
                                                    hotkeyFilterConfig.allowedApps.filter(
                                                        (rule) => rule.enabled,
                                                    ).length === 0
                                                ) {
                                                    handleOpenAppsModal();
                                                }
                                            }}
                                        />
                                    </div>
                                ))}
                            </div>

                            {/* Manual Rule Input Row (Flat, No Nested Card) */}
                            <div className="flex flex-col gap-2.5">
                                <p className="text-xs font-semibold text-[var(--text-primary)]">
                                    {t("hotkeyFilter.addRuleTitle")}
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                                    <input
                                        type="text"
                                        value={manualRuleName}
                                        onChange={(e) => setManualRuleName(e.target.value)}
                                        placeholder={t("hotkeyFilter.ruleNamePlaceholder")}
                                        className="ui-input border border-[var(--border-input)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-border)]"
                                    />
                                    <input
                                        type="text"
                                        value={manualRuleProcess}
                                        onChange={(e) => setManualRuleProcess(e.target.value)}
                                        placeholder={t("hotkeyFilter.processPlaceholder")}
                                        className="ui-input border border-[var(--border-input)] bg-[var(--bg-input)] px-3 py-2 text-xs font-mono text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-border)]"
                                    />
                                    <input
                                        type="text"
                                        value={manualRuleTitle}
                                        onChange={(e) => setManualRuleTitle(e.target.value)}
                                        placeholder={t("hotkeyFilter.titleMatchPlaceholder")}
                                        className="ui-input border border-[var(--border-input)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-border)]"
                                    />
                                    <motion.button
                                        type="button"
                                        whileTap={{ scale: 0.96 }}
                                        disabled={!manualRuleProcess.trim()}
                                        onClick={() => {
                                            handleAddAppRule(
                                                manualRuleName || manualRuleProcess,
                                                manualRuleProcess,
                                                manualRuleTitle,
                                            );
                                            setManualRuleName("");
                                            setManualRuleProcess("");
                                            setManualRuleTitle("");
                                        }}
                                        className="btn-accent px-3 py-2 ui-control text-xs font-semibold disabled:opacity-40 cursor-pointer"
                                    >
                                        {t("hotkeyFilter.addRuleBtn")}
                                    </motion.button>
                                </div>
                            </div>

                            {/* Allowed Apps List */}
                            <div className="flex flex-col gap-2 pt-2 border-t border-[var(--border-subtle)]">
                                <p className="text-xs font-semibold text-[var(--text-primary)]">
                                    {t("hotkeyFilter.rulesListTitle", {
                                        count: hotkeyFilterConfig.allowedApps.length,
                                    })}
                                </p>
                                {hotkeyFilterConfig.allowedApps.length === 0 ? (
                                    <p className="text-xs text-[var(--text-muted)] py-3">
                                        {t("hotkeyFilter.noRules")}
                                    </p>
                                ) : (
                                    <div className="divide-y divide-[var(--border-subtle)]">
                                        {hotkeyFilterConfig.allowedApps.map((rule) => (
                                            <div
                                                key={rule.id}
                                                className="py-2.5 flex items-center justify-between gap-3"
                                            >
                                                <div className="min-w-0">
                                                    <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                                                        {rule.name}
                                                    </p>
                                                    <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[11px] text-[var(--text-muted)] font-mono">
                                                        <span className="truncate">
                                                            {rule.processName}
                                                        </span>
                                                        <span aria-hidden="true">·</span>
                                                        <span className="font-sans">
                                                            {rule.titleMatch
                                                                ? `"${rule.titleMatch}"`
                                                                : t("hotkeyFilter.allTitleMatch")}
                                                        </span>
                                                    </div>
                                                </div>

                                                <div className="flex items-center gap-2 shrink-0">
                                                    <LirSwitch
                                                        compact
                                                        checked={rule.enabled}
                                                        ariaLabel={rule.name}
                                                        onToggle={() =>
                                                            onHotkeyFilterConfigChange({
                                                                ...hotkeyFilterConfig,
                                                                allowedApps:
                                                                    hotkeyFilterConfig.allowedApps.map(
                                                                        (r) =>
                                                                            r.id === rule.id
                                                                                ? {
                                                                                      ...r,
                                                                                      enabled:
                                                                                          !r.enabled,
                                                                                  }
                                                                                : r,
                                                                    ),
                                                            })
                                                        }
                                                    />
                                                    <motion.button
                                                        type="button"
                                                        whileTap={{ scale: 0.88 }}
                                                        onClick={() =>
                                                            onHotkeyFilterConfigChange({
                                                                ...hotkeyFilterConfig,
                                                                allowedApps:
                                                                    hotkeyFilterConfig.allowedApps.filter(
                                                                        (r) => r.id !== rule.id,
                                                                    ),
                                                            })
                                                        }
                                                        className="p-1.5 ui-control text-[var(--text-muted)] hover:text-rose-500 transition-colors cursor-pointer"
                                                        title={t("common.remove")}
                                                    >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                    </motion.button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </section>

                        {/* 3. Auto Keys (Simplified Clean Hairline Layout) */}
                        <section className="app-card ui-card card-ambient-glow border border-[var(--border-card)] p-5 sm:p-6 flex flex-col gap-5">
                            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
                                <div className="flex items-center gap-2.5">
                                    <Zap className="w-4 h-4 text-[var(--accent-text)]" />
                                    <div>
                                        <h2 className="text-sm font-bold text-[var(--text-primary)]">
                                            {t("autoKeys.title")}
                                        </h2>
                                        <p className="text-xs text-[var(--text-secondary)] mt-0.5 max-w-xl">
                                            {t("autoKeys.desc")}
                                        </p>
                                    </div>
                                </div>

                                <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.95 }}
                                    onClick={handleAddAutoKeyRule}
                                    disabled={!autoKeysConfig.enabled || !autoKeysSupported}
                                    className="btn-accent flex items-center gap-1.5 px-3.5 py-2 ui-control text-xs font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
                                >
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>{t("autoKeys.addBtn")}</span>
                                </motion.button>
                            </div>

                            {!autoKeysSupported && (
                                <p className="text-xs font-medium text-amber-500">
                                    {t("autoKeys.windowsOnly")}
                                </p>
                            )}

                            <div className="flex items-center justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
                                <div>
                                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                                        {t("autoKeys.enableTitle")}
                                    </p>
                                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                                        {t("autoKeys.enableDesc")}
                                    </p>
                                </div>
                                <LirSwitch
                                    checked={autoKeysConfig.enabled}
                                    disabled={!autoKeysSupported}
                                    ariaLabel={t("autoKeys.enableTitle")}
                                    onToggle={() =>
                                        onAutoKeysConfigChange({
                                            ...autoKeysConfig,
                                            enabled: !autoKeysConfig.enabled,
                                        })
                                    }
                                />
                            </div>

                            {autoKeysConfig.rules.length === 0 ? (
                                <div className="py-6 text-center flex flex-col items-center gap-2">
                                    <Keyboard className="w-5 h-5 text-[var(--text-muted)]" />
                                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                                        {t("autoKeys.emptyTitle")}
                                    </p>
                                    <p className="text-xs text-[var(--text-secondary)] max-w-md">
                                        {t("autoKeys.emptyDesc")}
                                    </p>
                                </div>
                            ) : (
                                <div className="divide-y divide-[var(--border-subtle)]">
                                    <AnimatePresence initial={false}>
                                        {autoKeysConfig.rules.map((rule) => {
                                            const isCapturing = capturingAutoKeyId === rule.id;
                                            return (
                                                <motion.div
                                                    key={rule.id}
                                                    layout
                                                    initial={{ opacity: 0, y: 6 }}
                                                    animate={{ opacity: 1, y: 0 }}
                                                    exit={{ opacity: 0, scale: 0.96 }}
                                                    transition={{ duration: 0.18 }}
                                                    className={`py-4 first:pt-1 last:pb-1 flex flex-col gap-3.5 transition-opacity ${
                                                        rule.enabled ? "" : "opacity-60"
                                                    }`}
                                                >
                                                    <div className="flex flex-wrap items-center gap-3">
                                                        <LirSwitch
                                                            compact
                                                            checked={rule.enabled}
                                                            ariaLabel={rule.name}
                                                            onToggle={() =>
                                                                updateAutoKeyRule(rule.id, {
                                                                    enabled: !rule.enabled,
                                                                })
                                                            }
                                                        />

                                                        <input
                                                            type="text"
                                                            value={rule.name}
                                                            onChange={(event) =>
                                                                updateAutoKeyRule(rule.id, {
                                                                    name: event.target.value,
                                                                })
                                                            }
                                                            placeholder={t(
                                                                "autoKeys.namePlaceholder",
                                                            )}
                                                            className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none border-b border-transparent focus:border-[var(--accent-border)] py-1"
                                                        />

                                                        <div className="flex items-center gap-1.5 shrink-0">
                                                            <motion.button
                                                                type="button"
                                                                whileTap={{ scale: 0.95 }}
                                                                onClick={() =>
                                                                    beginAutoKeyCapture(
                                                                        rule.id,
                                                                        "trigger",
                                                                    )
                                                                }
                                                                title={t("autoKeys.triggerKeyLabel")}
                                                                className={`min-w-[84px] px-2.5 py-1.5 ui-control text-xs font-mono font-semibold border transition-colors cursor-pointer ${
                                                                    isCapturing &&
                                                                    capturingAutoKeyField ===
                                                                        "trigger"
                                                                        ? "bg-[var(--accent-subtle)] border-[var(--accent-border)] text-[var(--accent-text)]"
                                                                        : rule.triggerHotkey
                                                                          ? "bg-[var(--bg-input)] border-[var(--border-input)] text-[var(--text-primary)] hover:border-[var(--accent-border)]"
                                                                          : "bg-[var(--bg-input)] border-dashed border-[var(--border-input)] text-[var(--text-muted)]"
                                                                }`}
                                                            >
                                                                {isCapturing &&
                                                                capturingAutoKeyField === "trigger"
                                                                    ? t("autoKeys.capturing")
                                                                    : rule.triggerHotkey ||
                                                                      t("autoKeys.assignKey")}
                                                            </motion.button>

                                                            <span className="text-[11px] text-[var(--text-muted)]">
                                                                →
                                                            </span>

                                                            <motion.button
                                                                type="button"
                                                                whileTap={{ scale: 0.95 }}
                                                                onClick={() =>
                                                                    beginAutoKeyCapture(
                                                                        rule.id,
                                                                        "target",
                                                                    )
                                                                }
                                                                title={t("autoKeys.targetKeyLabel")}
                                                                className={`min-w-[84px] px-2.5 py-1.5 ui-control text-xs font-mono font-semibold border transition-colors cursor-pointer ${
                                                                    isCapturing &&
                                                                    capturingAutoKeyField ===
                                                                        "target"
                                                                        ? "bg-[var(--accent-subtle)] border-[var(--accent-border)] text-[var(--accent-text)]"
                                                                        : rule.hotkey
                                                                          ? "bg-[var(--bg-input)] border-[var(--border-input)] text-[var(--text-primary)] hover:border-[var(--accent-border)]"
                                                                          : "bg-[var(--bg-input)] border-dashed border-[var(--border-input)] text-[var(--text-muted)]"
                                                                }`}
                                                            >
                                                                {isCapturing &&
                                                                capturingAutoKeyField === "target"
                                                                    ? t("autoKeys.capturing")
                                                                    : rule.hotkey ||
                                                                      t("autoKeys.assignKey")}
                                                            </motion.button>
                                                        </div>

                                                        <motion.button
                                                            type="button"
                                                            whileTap={{ scale: 0.88 }}
                                                            onClick={() =>
                                                                handleRemoveAutoKeyRule(rule.id)
                                                            }
                                                            title={t("autoKeys.remove")}
                                                            aria-label={t("autoKeys.remove")}
                                                            className="p-1.5 ui-control text-[var(--text-muted)] hover:text-rose-500 transition-colors cursor-pointer shrink-0"
                                                        >
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                        </motion.button>
                                                    </div>

                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                        <div>
                                                            <p className="text-[11px] font-medium text-[var(--text-secondary)] mb-1.5">
                                                                {t("autoKeys.modeTitle")}
                                                            </p>
                                                            <div className="inline-flex p-0.5 ui-control bg-[var(--bg-island)] border border-[var(--border-subtle)] gap-0.5">
                                                                {(["hold", "tap"] as const).map(
                                                                    (mode) => (
                                                                        <button
                                                                            key={mode}
                                                                            type="button"
                                                                            onClick={() =>
                                                                                updateAutoKeyRule(
                                                                                    rule.id,
                                                                                    { mode },
                                                                                )
                                                                            }
                                                                            className={`px-3 py-1 ui-control text-[11px] font-semibold transition-colors cursor-pointer ${
                                                                                rule.mode === mode
                                                                                    ? "btn-accent"
                                                                                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                                                            }`}
                                                                        >
                                                                            {t(
                                                                                `autoKeys.mode_${mode}`,
                                                                            )}
                                                                        </button>
                                                                    ),
                                                                )}
                                                            </div>
                                                            <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                                                                {t(`autoKeys.modeDesc_${rule.mode}`)}
                                                            </p>
                                                        </div>

                                                        <div>
                                                            <p className="text-[11px] font-medium text-[var(--text-secondary)] mb-1.5">
                                                                {t("autoKeys.conditionTitle")}
                                                            </p>
                                                            <div className="inline-flex flex-wrap p-0.5 ui-control bg-[var(--bg-island)] border border-[var(--border-subtle)] gap-0.5">
                                                                {(
                                                                    [
                                                                        "always",
                                                                        "fullscreen",
                                                                        "app-foreground",
                                                                    ] as const
                                                                ).map((condition) => (
                                                                    <button
                                                                        key={condition}
                                                                        type="button"
                                                                        onClick={() =>
                                                                            updateAutoKeyRule(
                                                                                rule.id,
                                                                                { condition },
                                                                            )
                                                                        }
                                                                        className={`px-3 py-1 ui-control text-[11px] font-semibold transition-colors cursor-pointer ${
                                                                            rule.condition ===
                                                                            condition
                                                                                ? "btn-accent"
                                                                                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                                                        }`}
                                                                    >
                                                                        {t(
                                                                            `autoKeys.condition_${condition}`,
                                                                        )}
                                                                    </button>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    </div>

                                                    {rule.condition === "app-foreground" && (
                                                        <div className="flex flex-col gap-2 pt-2">
                                                            <p className="text-[11px] font-medium text-[var(--text-secondary)]">
                                                                {t("autoKeys.appsTitle")}
                                                            </p>
                                                            {rule.apps.length > 0 && (
                                                                <div className="flex flex-wrap items-center gap-1.5">
                                                                    {rule.apps.map((app) => (
                                                                        <span
                                                                            key={app}
                                                                            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 ui-control bg-[var(--bg-input)] border border-[var(--border-input)] text-[11px] font-mono text-[var(--text-secondary)]"
                                                                        >
                                                                            {app}
                                                                            <button
                                                                                type="button"
                                                                                onClick={() =>
                                                                                    updateAutoKeyRule(
                                                                                        rule.id,
                                                                                        {
                                                                                            apps: rule.apps.filter(
                                                                                                (
                                                                                                    item,
                                                                                                ) =>
                                                                                                    item !==
                                                                                                    app,
                                                                                            ),
                                                                                        },
                                                                                    )
                                                                                }
                                                                                className="text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
                                                                                aria-label={app}
                                                                            >
                                                                                <X className="w-3 h-3" />
                                                                            </button>
                                                                        </span>
                                                                    ))}
                                                                </div>
                                                            )}
                                                            <div className="flex items-center gap-2 max-w-md">
                                                                <input
                                                                    type="text"
                                                                    value={
                                                                        autoKeyAppDrafts[rule.id] ??
                                                                        ""
                                                                    }
                                                                    onChange={(event) =>
                                                                        setAutoKeyAppDrafts(
                                                                            (prev) => ({
                                                                                ...prev,
                                                                                [rule.id]:
                                                                                    event.target
                                                                                        .value,
                                                                            }),
                                                                        )
                                                                    }
                                                                    onKeyDown={(event) => {
                                                                        if (event.key === "Enter") {
                                                                            event.preventDefault();
                                                                            handleAddAutoKeyApp(
                                                                                rule,
                                                                            );
                                                                        }
                                                                    }}
                                                                    placeholder={t(
                                                                        "autoKeys.appsPlaceholder",
                                                                    )}
                                                                    className="min-w-0 flex-1 px-2.5 py-1.5 ui-input border border-[var(--border-input)] bg-[var(--bg-input)] text-[11px] font-mono text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-border)]"
                                                                />
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        handleAddAutoKeyApp(rule)
                                                                    }
                                                                    className="px-3 py-1.5 ui-control bg-[var(--bg-inner)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--accent-text)] transition-colors cursor-pointer shrink-0"
                                                                >
                                                                    {t("autoKeys.appsAdd")}
                                                                </button>
                                                            </div>
                                                        </div>
                                                    )}

                                                    <div className="flex items-center justify-between gap-3">
                                                        <div className="min-w-0">
                                                            <p className="text-[11px] font-semibold text-[var(--text-primary)]">
                                                                {t("autoKeys.onlyByHotkeyTitle")}
                                                            </p>
                                                            <p className="text-[11px] text-[var(--text-muted)]">
                                                                {t("autoKeys.onlyByHotkeyDesc")}
                                                            </p>
                                                        </div>
                                                        <LirSwitch
                                                            compact
                                                            checked={rule.onlyByHotkey}
                                                            ariaLabel={t(
                                                                "autoKeys.onlyByHotkeyTitle",
                                                            )}
                                                            onToggle={() =>
                                                                updateAutoKeyRule(rule.id, {
                                                                    onlyByHotkey:
                                                                        !rule.onlyByHotkey,
                                                                })
                                                            }
                                                        />
                                                    </div>
                                                </motion.div>
                                            );
                                        })}
                                    </AnimatePresence>
                                </div>
                            )}

                            <p className="text-[11px] leading-relaxed text-[var(--text-muted)] pt-2 border-t border-[var(--border-subtle)]">
                                {t("autoKeys.hint")}
                            </p>
                        </section>
                    </motion.div>
                )}

                {/* -----------------------------------------------------------
                    TAB 2: STARTUP & SYSTEM TRAY
                   ----------------------------------------------------------- */}
                {activeSettingsTab === "startup" && (
                    <motion.div
                        key="settings-tab-startup"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.2, ease: VIEW_EASE }}
                        className="grid grid-cols-1 xl:grid-cols-12 gap-5"
                    >
                        <section className="xl:col-span-8 app-card ui-card card-ambient-glow border border-[var(--border-card)] p-5 sm:p-6 flex flex-col gap-5">
                            <div className="flex items-start gap-3 pb-4 border-b border-[var(--border-subtle)]">
                                <div className="w-9 h-9 ui-inner bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                                <Power className="w-4 h-4 text-[var(--accent-text)]" />
                                </div>
                                <div className="min-w-0">
                                    <h2 className="text-sm font-bold text-[var(--text-primary)]">
                                        {t("settings.startupTitle")}
                                    </h2>
                                    <p className="mt-1 text-xs text-[var(--text-secondary)] leading-relaxed">
                                        {t("settings.startupDesc")}
                                    </p>
                                </div>
                            </div>

                            {!isElectron ? (
                                <p className="text-xs text-[var(--text-muted)]">
                                    {t("settings.startupDesktopOnly")}
                                </p>
                            ) : (
                                <div
                                    className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                                    role="radiogroup"
                                    aria-label={t("settings.startupTitle")}
                                >
                                    {(
                                        [
                                            { value: "motor", label: "settings.startupMotorLabel", desc: "settings.startupMotorDesc", icon: Zap },
                                            { value: "normal", label: "settings.startupNormalLabel", desc: "settings.startupNormalDesc", icon: AppWindow },
                                            { value: "background", label: "settings.startupBackgroundLabel", desc: "settings.startupBackgroundDesc", icon: Monitor },
                                            { value: "none", label: "settings.startupNoneLabel", desc: "settings.startupNoneDesc", icon: Square },
                                        ] as const
                                    ).map((option) => {
                                        const selected = startupMode === option.value;
                                        const OptionIcon = option.icon;
                                        return (
                                            <motion.button
                                                key={option.value}
                                                type="button"
                                                role="radio"
                                                aria-checked={selected}
                                                disabled={isStartupBusy}
                                                whileHover={isStartupBusy ? undefined : { y: -2 }}
                                                whileTap={{ scale: 0.98 }}
                                                transition={SPRING_CARD}
                                                onClick={() => void handleStartupModeChange(option.value)}
                                                className={`ui-inner border min-h-[92px] p-3.5 text-left transition-colors cursor-pointer disabled:opacity-45 ${
                                                    selected
                                                        ? "border-[var(--accent)] bg-[var(--accent-subtle)]"
                                                        : "border-[var(--border-subtle)] bg-[var(--bg-inner)] hover:border-[var(--border-hover)]"
                                                }`}
                                            >
                                                <div className="flex items-start gap-3">
                                                    <div className={`w-8 h-8 shrink-0 ui-control flex items-center justify-center border ${
                                                        selected
                                                            ? "bg-[var(--accent)] border-transparent text-[var(--btn-primary-text)]"
                                                            : "bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)]"
                                                    }`}>
                                                        <OptionIcon className="w-3.5 h-3.5" />
                                                    </div>
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex items-start justify-between gap-2">
                                                            <div className="text-[13px] font-semibold text-[var(--text-primary)] leading-snug">
                                                                {t(option.label)}
                                                            </div>
                                                            {selected && (
                                                                <Check className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                                                            )}
                                                        </div>
                                                        <p className="mt-1 text-[11px] text-[var(--text-secondary)] leading-relaxed">
                                                            {t(option.desc)}
                                                        </p>
                                                    </div>
                                                </div>
                                            </motion.button>
                                        );
                                    })}
                                </div>
                            )}

                            {isElectron && startupMode === "none" && (
                                <div className="flex items-start gap-2.5 px-3.5 py-3 ui-inner border border-amber-500/30 bg-amber-500/8 text-amber-500">
                                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                                    <p className="text-[11px] leading-relaxed">
                                        {t("settings.startupNoneWarning")}
                                    </p>
                                </div>
                            )}
                        </section>

                        <section className="xl:col-span-4 app-card ui-card card-ambient-glow border border-[var(--border-card)] p-5 sm:p-6 flex flex-col gap-5 self-start">
                            <div className="flex items-start gap-3 pb-4 border-b border-[var(--border-subtle)]">
                                <div className="w-9 h-9 ui-inner bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                                    <Monitor className="w-4 h-4" />
                                </div>
                                <div>
                                    <h2 className="text-sm font-bold text-[var(--text-primary)]">
                                        {t("settings.trayTitle")}
                                    </h2>
                                    <p className="mt-1 text-xs text-[var(--text-secondary)]">
                                        {t("settings.trayShowDesc")}
                                    </p>
                                </div>
                            </div>
                            <div className="flex items-center justify-between gap-4 min-h-[64px] px-3.5 py-3 ui-inner border border-[var(--border-subtle)] bg-[var(--bg-inner)]">
                                <div className="min-w-0">
                                    <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                                        {t("settings.trayShowLabel")}
                                    </p>
                                </div>
                                <LirSwitch
                                    checked={trayVisible}
                                    onToggle={() => void handleTrayVisibleChange(!trayVisible)}
                                    ariaLabel={t("settings.trayShowLabel")}
                                    disabled={!isElectron || isStartupBusy}
                                />
                            </div>
                            <div className="flex flex-col gap-2">
                                <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
                                    {t("settings.closeBehaviorTitle")}
                                </p>
                                {(
                                    [
                                        {
                                            value: "continue",
                                            label: "settings.closeBehaviorContinue",
                                            desc: "settings.closeBehaviorContinueDesc",
                                        },
                                        {
                                            value: "quit",
                                            label: "settings.closeBehaviorQuit",
                                            desc: "settings.closeBehaviorQuitDesc",
                                        },
                                    ] as const
                                ).map((option) => {
                                    const selected = closeBehavior === option.value;
                                    return (
                                        <motion.button
                                            key={option.value}
                                            type="button"
                                            role="radio"
                                            aria-checked={selected}
                                            disabled={!isElectron || isStartupBusy}
                                            whileTap={{ scale: 0.98 }}
                                            onClick={() => void handleCloseBehaviorChange(option.value)}
                                            className={`w-full min-h-[58px] px-3 py-2.5 ui-inner border text-left transition-colors cursor-pointer disabled:opacity-45 ${
                                                selected
                                                    ? "border-[var(--accent)] bg-[var(--accent-subtle)]"
                                                    : "border-[var(--border-subtle)] bg-[var(--bg-inner)] hover:border-[var(--border-hover)]"
                                            }`}
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <div>
                                                    <p className="text-[12px] font-semibold text-[var(--text-primary)]">
                                                        {t(option.label)}
                                                    </p>
                                                    <p className="mt-0.5 text-[10px] leading-relaxed text-[var(--text-secondary)]">
                                                        {t(option.desc)}
                                                    </p>
                                                </div>
                                                {selected && (
                                                    <Check className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                                                )}
                                            </div>
                                        </motion.button>
                                    );
                                })}
                            </div>
                        </section>
                    </motion.div>
                )}

                {/* -----------------------------------------------------------
                    TAB 2: THEME & DESIGN LANGUAGE
                   ----------------------------------------------------------- */}
                {activeSettingsTab === "theme" && (
                    <motion.div
                        key="settings-tab-theme"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.2, ease: VIEW_EASE }}
                        className="flex flex-col gap-5"
                    >
                        {/* 1. Design Language */}
                        <section className="app-card ui-card card-ambient-glow border border-[var(--border-card)] p-5 sm:p-6 flex flex-col gap-4">
                            <div className="pb-3 border-b border-[var(--border-subtle)]">
                                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                                    {t("settings.designLanguageTitle")}
                                </h2>
                                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                                    {t("settings.designLanguageDesc")}
                                </p>
                            </div>

                            <div
                                className="grid grid-cols-1 md:grid-cols-3 gap-3"
                                role="radiogroup"
                                aria-label={t("settings.designLanguageTitle")}
                            >
                                {designLanguages.map((item) => {
                                    const Icon = item.icon;
                                    const isSelected = uiStyle === item.id;
                                    return (
                                        <motion.button
                                            key={item.id}
                                            type="button"
                                            role="radio"
                                            aria-checked={isSelected}
                                            whileHover={{ y: -2 }}
                                            whileTap={{ scale: 0.98 }}
                                            transition={SPRING_CARD}
                                            onClick={() => onUiStyleChange(item.id)}
                                            className={`ui-inner border p-4 text-left transition-colors cursor-pointer flex flex-col gap-1.5 ${
                                                isSelected
                                                    ? "border-[var(--accent)] bg-[var(--accent-subtle)]"
                                                    : "border-[var(--border-subtle)] bg-[var(--bg-inner)] hover:border-[var(--border-hover)]"
                                            }`}
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                                                    <Icon
                                                        className={`w-4 h-4 shrink-0 ${item.iconClass}`}
                                                    />
                                                    <span>{item.title}</span>
                                                </span>
                                                <AnimatePresence>
                                                    {isSelected && (
                                                        <motion.span
                                                            initial={{ scale: 0.5, opacity: 0 }}
                                                            animate={{ scale: 1, opacity: 1 }}
                                                            exit={{ scale: 0.5, opacity: 0 }}
                                                            transition={SPRING_SWITCH}
                                                        >
                                                            <Check className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                                                        </motion.span>
                                                    )}
                                                </AnimatePresence>
                                            </div>
                                            <span className="text-xs text-[var(--text-secondary)] leading-relaxed">
                                                {item.description}
                                            </span>
                                        </motion.button>
                                    );
                                })}
                            </div>
                        </section>

                        {/* 2. Theme, Accent & Wallpaper */}
                        <section className="app-card ui-card card-ambient-glow border border-[var(--border-card)] p-5 sm:p-6 flex flex-col gap-5">
                            <div className="flex items-center gap-2.5 pb-3 border-b border-[var(--border-subtle)]">
                                <Palette className="w-4 h-4 text-[var(--accent-text)]" />
                                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                                    {t("settings.themeTitle")}
                                </h2>
                            </div>

                            {/* Color Theme Modes */}
                            <div>
                                <p className="text-xs font-semibold text-[var(--text-primary)]">
                                    {t("settings.themeColorHeader")}
                                </p>
                                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                                    {t("settings.themeColorDesc")}
                                </p>
                                <div
                                    className="mt-3 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5"
                                    role="radiogroup"
                                    aria-label={t("settings.themeColorHeader")}
                                >
                                    {(
                                        [
                                            {
                                                value: "system",
                                                label: t("settings.themeSystemLabel"),
                                                description: t("settings.themeSystemDesc", {
                                                    state: systemPrefersDark
                                                        ? t("settings.dark")
                                                        : t("settings.light"),
                                                }),
                                                icon: Monitor,
                                                iconClass: "text-fuchsia-400",
                                            },
                                            {
                                                value: "amoled",
                                                label: t("settings.themeAmoledLabel"),
                                                description: t("settings.themeAmoledDesc"),
                                                icon: Sparkles,
                                                iconClass: "text-purple-400",
                                            },
                                            {
                                                value: "dark",
                                                label: t("settings.themeDarkLabel"),
                                                description: t("settings.themeDarkDesc"),
                                                icon: Moon,
                                                iconClass: "text-sky-400",
                                            },
                                            {
                                                value: "light",
                                                label: t("settings.themeLightLabel"),
                                                description: t("settings.themeLightDesc"),
                                                icon: Sun,
                                                iconClass: "text-amber-400",
                                            },
                                        ] as const
                                    ).map((item) => {
                                        const Icon = item.icon;
                                        const isSelected = theme === item.value;
                                        return (
                                            <motion.button
                                                key={item.value}
                                                type="button"
                                                role="radio"
                                                aria-checked={isSelected}
                                                whileHover={{ y: -2 }}
                                                whileTap={{ scale: 0.98 }}
                                                transition={SPRING_CARD}
                                                onClick={() => onThemeChange(item.value)}
                                                className={`ui-inner border p-3.5 text-left transition-colors cursor-pointer flex flex-col gap-1 ${
                                                    isSelected
                                                        ? "border-[var(--accent)] bg-[var(--accent-subtle)]"
                                                        : "border-[var(--border-subtle)] bg-[var(--bg-inner)] hover:border-[var(--border-hover)]"
                                                }`}
                                            >
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                                                        <Icon
                                                            className={`w-4 h-4 shrink-0 ${item.iconClass}`}
                                                        />
                                                        <span>{item.label}</span>
                                                    </span>
                                                    <AnimatePresence>
                                                        {isSelected && (
                                                            <motion.span
                                                                initial={{
                                                                    scale: 0.5,
                                                                    opacity: 0,
                                                                }}
                                                                animate={{ scale: 1, opacity: 1 }}
                                                                exit={{ scale: 0.5, opacity: 0 }}
                                                                transition={SPRING_SWITCH}
                                                            >
                                                                <Check className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                                                            </motion.span>
                                                        )}
                                                    </AnimatePresence>
                                                </div>
                                                <span className="text-xs text-[var(--text-secondary)]">
                                                    {item.description}
                                                </span>
                                            </motion.button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Accent Color Picker */}
                            <div className="flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-5">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div>
                                        <p className="text-xs font-semibold text-[var(--text-primary)]">
                                            {t("settings.accentColorTitle")}
                                        </p>
                                        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                                            {t("settings.accentColorDesc")}
                                        </p>
                                    </div>

                                    <label
                                        className="flex items-center gap-2 px-3 py-1.5 ui-control border border-[var(--border-input)] bg-[var(--bg-inner)] hover:border-[var(--accent-border)] text-xs font-medium text-[var(--text-primary)] transition-colors cursor-pointer"
                                        title={t("settings.pickCustomColorTitle")}
                                    >
                                        <span
                                            className="w-4 h-4 rounded-full border border-white/20 shrink-0"
                                            style={{ backgroundColor: accentColor }}
                                        />
                                        <span>{t("settings.customColor")}</span>
                                        <span className="font-mono text-[11px] text-[var(--text-muted)] uppercase">
                                            {normalizeHexColor(accentColor) ?? DEFAULT_ACCENT_COLOR}
                                        </span>
                                        <input
                                            type="color"
                                            value={
                                                normalizeHexColor(accentColor) ??
                                                DEFAULT_ACCENT_COLOR
                                            }
                                            onChange={(e) => onAccentColorChange(e.target.value)}
                                            className="sr-only"
                                        />
                                    </label>
                                </div>

                                <div
                                    className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 2xl:grid-cols-9 gap-2.5"
                                    role="radiogroup"
                                    aria-label={t("settings.accentColorTitle")}
                                >
                                    {ACCENT_PRESETS.map((preset) => {
                                        const isSelected =
                                            (normalizeHexColor(accentColor) ??
                                                DEFAULT_ACCENT_COLOR) === preset.hex;
                                        return (
                                            <motion.button
                                                key={preset.id}
                                                type="button"
                                                role="radio"
                                                aria-checked={isSelected}
                                                whileHover={{ y: -2 }}
                                                whileTap={{ scale: 0.96 }}
                                                transition={SPRING_CARD}
                                                onClick={() => onAccentColorChange(preset.hex)}
                                                className={`ui-inner border px-3 py-2.5 text-left transition-colors cursor-pointer flex items-center gap-2.5 ${
                                                    isSelected
                                                        ? "border-[var(--accent)] bg-[var(--accent-subtle)]"
                                                        : "border-[var(--border-subtle)] bg-[var(--bg-inner)] hover:border-[var(--border-hover)]"
                                                }`}
                                            >
                                                <span
                                                    className="w-6 h-6 rounded-full shrink-0 flex items-center justify-center border border-white/15"
                                                    style={{ backgroundColor: preset.hex }}
                                                >
                                                    {isSelected && (
                                                        <Check className="w-3.5 h-3.5 text-white" />
                                                    )}
                                                </span>
                                                <span className="min-w-0">
                                                    <span className="block truncate text-xs font-semibold text-[var(--text-primary)]">
                                                        {preset.name}
                                                    </span>
                                                    <span className="block font-mono text-[11px] text-[var(--text-muted)]">
                                                        {preset.hex}
                                                    </span>
                                                </span>
                                            </motion.button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Wallpaper & Transparency */}
                            <div className="flex flex-col gap-3.5 border-t border-[var(--border-subtle)] pt-5">
                                <div className="flex flex-wrap items-center justify-between gap-4">
                                    <div>
                                        <p className="text-xs font-semibold text-[var(--text-primary)]">
                                            {t("settings.wallpaperTitle")}
                                        </p>
                                        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                                            {t("settings.wallpaperDesc")}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        {appearance.backgroundImage && (
                                            <motion.button
                                                type="button"
                                                whileTap={{ scale: 0.95 }}
                                                onClick={() => {
                                                    void updateAppearance({
                                                        ...appearance,
                                                        backgroundImage: null,
                                                    });
                                                }}
                                                className="flex items-center gap-1.5 ui-control border border-rose-500/35 bg-rose-500/12 px-3 py-2 text-xs font-medium text-rose-500 transition-colors hover:bg-rose-500/20 cursor-pointer"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                                <span>{t("settings.removeWallpaper")}</span>
                                            </motion.button>
                                        )}
                                        <label className="flex cursor-pointer items-center gap-2 ui-control border border-[var(--border-input)] bg-[var(--bg-inner)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-border)]">
                                            {appearance.backgroundImage ? (
                                                <ImageIcon className="h-4 w-4 text-[var(--accent-text)]" />
                                            ) : (
                                                <Upload className="h-4 w-4 text-[var(--accent-text)]" />
                                            )}
                                            <span>
                                                {isPreparingBackground
                                                    ? t("settings.preparingImage")
                                                    : appearance.backgroundImage
                                                      ? t("settings.changeImage")
                                                      : t("settings.selectImage")}
                                            </span>
                                            <input
                                                type="file"
                                                accept="image/*,.gif"
                                                onChange={handleBackgroundImage}
                                                disabled={isPreparingBackground}
                                                className="sr-only"
                                            />
                                        </label>
                                    </div>
                                </div>

                                <span className="text-[11px] text-[var(--text-muted)]">
                                    {t("settings.wallpaperFormats")}
                                </span>

                                <AnimatePresence>
                                    {appearance.backgroundImage && (
                                        <motion.div
                                            initial={{ opacity: 0, height: 0 }}
                                            animate={{ opacity: 1, height: "auto" }}
                                            exit={{ opacity: 0, height: 0 }}
                                            transition={{ duration: 0.2, ease: VIEW_EASE }}
                                            className="grid grid-cols-1 gap-4 sm:grid-cols-2 pt-2 overflow-hidden"
                                        >
                                            <label className="flex flex-col gap-1.5 text-xs text-[var(--text-secondary)]">
                                                <span className="flex justify-between">
                                                    <span>{t("settings.backgroundBlur")}</span>
                                                    <span className="font-mono tabular-nums text-[var(--text-primary)]">
                                                        {appearance.backgroundBlur}px
                                                    </span>
                                                </span>
                                                <input
                                                    type="range"
                                                    min="0"
                                                    max="20"
                                                    step="1"
                                                    value={appearance.backgroundBlur}
                                                    onChange={(event) =>
                                                        void updateAppearance({
                                                            ...appearance,
                                                            backgroundBlur: Number(
                                                                event.target.value,
                                                            ),
                                                        })
                                                    }
                                                    aria-label={t("settings.backgroundBlur")}
                                                />
                                            </label>
                                            {(
                                                [
                                                    [
                                                        "sidebarTransparency",
                                                        t("settings.sidebarTransparency"),
                                                    ],
                                                    [
                                                        "cardTransparency",
                                                        t("settings.cardTransparency"),
                                                    ],
                                                    [
                                                        "headerTransparency",
                                                        t("settings.headerTransparency"),
                                                    ],
                                                ] as const
                                            ).map(([key, label]) => (
                                                <label
                                                    key={key}
                                                    className="flex flex-col gap-1.5 text-xs text-[var(--text-secondary)]"
                                                >
                                                    <span className="flex justify-between">
                                                        <span>{label}</span>
                                                        <span className="font-mono tabular-nums text-[var(--text-primary)]">
                                                            %{appearance[key]}
                                                        </span>
                                                    </span>
                                                    <input
                                                        type="range"
                                                        min="0"
                                                        max="90"
                                                        step="5"
                                                        value={appearance[key]}
                                                        onChange={(event) =>
                                                            void updateAppearance({
                                                                ...appearance,
                                                                [key]: Number(event.target.value),
                                                            })
                                                        }
                                                        aria-label={label}
                                                    />
                                                </label>
                                            ))}
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                        </section>
                    </motion.div>
                )}

                {/* -----------------------------------------------------------
                    TAB 3: OTHER (LANGUAGE, WIZARD/TOUR, MOBILE REMOTE)
                   ----------------------------------------------------------- */}
                {activeSettingsTab === "other" && (
                    <motion.div
                        key="settings-tab-other"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.2, ease: VIEW_EASE }}
                        className="flex flex-col gap-5"
                    >
                        {/* Top 2-Col Split: Language + Wizard/Tour */}
                        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
                            {/* Language Selection */}
                            <section className="xl:col-span-6 app-card ui-card card-ambient-glow border border-[var(--border-card)] p-5 sm:p-6 flex flex-col gap-4">
                                <div className="flex items-center gap-2.5 pb-3 border-b border-[var(--border-subtle)]">
                                    <Languages className="w-4 h-4 text-[var(--accent-text)]" />
                                    <div>
                                        <h2 className="text-sm font-bold text-[var(--text-primary)]">
                                            {t("settings.languageSectionTitle")}
                                        </h2>
                                    </div>
                                </div>

                                <p className="text-xs text-[var(--text-secondary)]">
                                    {t("settings.languageSectionDesc")}
                                </p>

                                <div
                                    className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                                    role="radiogroup"
                                    aria-label={t("settings.languageSectionTitle")}
                                >
                                    {languages.map((lang) => {
                                        const isSelected = languageMode === lang.code;
                                        return (
                                            <motion.button
                                                key={lang.code}
                                                type="button"
                                                role="radio"
                                                aria-checked={isSelected}
                                                whileHover={{ y: -2 }}
                                                whileTap={{ scale: 0.98 }}
                                                transition={SPRING_CARD}
                                                onClick={() => setLanguage(lang.code)}
                                                className={`ui-inner border p-3.5 text-left transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                                                    isSelected
                                                        ? "border-[var(--accent)] bg-[var(--accent-subtle)]"
                                                        : "border-[var(--border-subtle)] bg-[var(--bg-inner)] hover:border-[var(--border-hover)]"
                                                }`}
                                            >
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <span className="text-2xl select-none">
                                                        {lang.flag}
                                                    </span>
                                                    <div className="min-w-0">
                                                        <div className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                                                            <span className="truncate">
                                                                {lang.code === "auto"
                                                                    ? t("settings.languageAutoLabel")
                                                                    : lang.nativeName}
                                                            </span>
                                                            <span className="text-[11px] font-mono text-[var(--text-muted)] uppercase">
                                                                ({lang.code === "auto"
                                                                    ? `${lang.code} · ${language}`
                                                                    : lang.code})
                                                            </span>
                                                        </div>
                                                        <span className="text-xs text-[var(--text-secondary)] truncate block">
                                                            {t(`settings.language_${lang.code}Desc`)}
                                                        </span>
                                                    </div>
                                                </div>
                                                <AnimatePresence>
                                                    {isSelected && (
                                                        <motion.span
                                                            initial={{ scale: 0.5, opacity: 0 }}
                                                            animate={{ scale: 1, opacity: 1 }}
                                                            exit={{ scale: 0.5, opacity: 0 }}
                                                            transition={SPRING_SWITCH}
                                                        >
                                                            <Check className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                                                        </motion.span>
                                                    )}
                                                </AnimatePresence>
                                            </motion.button>
                                        );
                                    })}
                                </div>
                            </section>

                            {/* Onboarding Wizard & Tour */}
                            <section
                                data-tour="settings-onboarding"
                                className="xl:col-span-6 app-card ui-card card-ambient-glow border border-[var(--border-card)] p-5 sm:p-6 flex flex-col justify-between gap-5"
                            >
                                <div className="flex items-start gap-3.5">
                                    <div className="w-10 h-10 ui-inner bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                                        <Compass className="w-5 h-5" />
                                    </div>
                                    <div>
                                        <h2 className="text-sm font-bold text-[var(--text-primary)]">
                                            {t("settings.onboardingSectionTitle")}
                                        </h2>
                                        <p className="mt-1 text-xs text-[var(--text-secondary)] leading-relaxed">
                                            {t("settings.onboardingSectionDesc")}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-[var(--border-subtle)]">
                                    <motion.button
                                        type="button"
                                        whileTap={{ scale: 0.96 }}
                                        onClick={onOpenSetupWizard}
                                        className="flex items-center gap-1.5 px-4 py-2 ui-control bg-[var(--bg-inner)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] text-xs font-semibold text-[var(--text-primary)] transition-colors cursor-pointer"
                                    >
                                        <Wand2 className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                                        <span>{t("settings.restartWizardBtn")}</span>
                                    </motion.button>

                                    <motion.button
                                        type="button"
                                        whileTap={{ scale: 0.96 }}
                                        onClick={onStartTour}
                                        className="btn-accent flex items-center gap-1.5 px-4 py-2 ui-control text-xs font-semibold transition-colors cursor-pointer"
                                    >
                                        <Compass className="w-3.5 h-3.5" />
                                        <span>{t("settings.restartTourBtn")}</span>
                                    </motion.button>

                                    <motion.button
                                        type="button"
                                        whileTap={{ scale: 0.96 }}
                                        onClick={onOpenWhatsNew}
                                        className="flex items-center gap-1.5 px-4 py-2 ui-control bg-[var(--accent-subtle)] hover:bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-xs font-semibold text-[var(--accent-text)] transition-colors cursor-pointer"
                                    >
                                        <Sparkles className="w-3.5 h-3.5" />
                                        <span>{t("settings.openWhatsNewBtn")}</span>
                                    </motion.button>
                                </div>
                            </section>
                        </div>

                        {/* Mobile & LAN Remote Companion (Clean Hairline Rows, Zero Nested Box Clutter) */}
                        <section className="app-card ui-card card-ambient-glow border border-[var(--border-card)] p-5 sm:p-6 flex flex-col gap-5">
                            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
                                <div className="flex items-center gap-2.5">
                                    <Globe className="w-4 h-4 text-[var(--accent-text)]" />
                                    <div>
                                        <h2 className="text-sm font-bold text-[var(--text-primary)]">
                                            {t("remoteControl.relayTitle")}
                                        </h2>
                                        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                                            {t("remoteControl.relayDesc")}
                                        </p>
                                    </div>
                                </div>

                                <div
                                    className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                                        relayBridgeStatus === "connected"
                                            ? "text-[var(--accent-text)]"
                                            : relayBridgeStatus === "error"
                                              ? "text-rose-500"
                                              : "text-[var(--text-muted)]"
                                    }`}
                                >
                                    <Wifi className="w-3.5 h-3.5" />
                                    <span>
                                        {relayBridgeStatus === "connected"
                                            ? t("remoteControl.relayStatusConnected")
                                            : relayBridgeStatus === "connecting"
                                              ? t("remoteControl.relayStatusConnecting")
                                              : relayBridgeStatus === "error"
                                                ? t("remoteControl.relayStatusError")
                                                : t("remoteControl.relayStatusDisabled")}
                                    </span>
                                </div>
                            </div>

                            <div className="divide-y divide-[var(--border-subtle)]">
                                {/* Relay Switches */}
                                <div className="pb-5 grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div className="flex items-center justify-between gap-4">
                                        <div className="min-w-0">
                                            <p className="text-xs font-semibold text-[var(--text-primary)]">
                                                {t("remoteControl.relayTitle")}
                                            </p>
                                            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 font-mono truncate">
                                                {relayBridgeConfig.relayUrl}
                                            </p>
                                        </div>
                                        <LirSwitch
                                            checked={relayBridgeConfig.enabled}
                                            ariaLabel={t("remoteControl.relayTitle")}
                                            onToggle={() =>
                                                onRelayBridgeConfigChange({
                                                    ...relayBridgeConfig,
                                                    enabled: !relayBridgeConfig.enabled,
                                                })
                                            }
                                        />
                                    </div>

                                    <div className="flex items-center justify-between gap-4">
                                        <div className="min-w-0">
                                            <p className="text-xs font-semibold text-[var(--text-primary)]">
                                                {t("remoteControl.requirePinTitle")}
                                            </p>
                                            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                                                {t("remoteControl.requirePinDesc")}
                                            </p>
                                        </div>
                                        <LirSwitch
                                            checked={relayBridgeConfig.requirePin}
                                            ariaLabel={t("remoteControl.requirePinTitle")}
                                            onToggle={() =>
                                                onRelayBridgeConfigChange({
                                                    ...relayBridgeConfig,
                                                    requirePin: !relayBridgeConfig.requirePin,
                                                })
                                            }
                                        />
                                    </div>
                                </div>

                                {/* Room Code & PIN */}
                                <div className="py-5 grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div className="flex items-center justify-between gap-3">
                                        <div>
                                            <p className="text-xs font-semibold text-[var(--text-primary)]">
                                                {t("remoteControl.relayRoomCodeLabel")}
                                            </p>
                                            <p className="mt-1 text-lg font-mono font-bold tracking-[0.2em] tabular-nums text-[var(--accent-text)]">
                                                {relayBridgeConfig.roomCode}
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-1.5 shrink-0">
                                            <motion.button
                                                type="button"
                                                whileTap={{ scale: 0.94 }}
                                                onClick={() =>
                                                    handleCopyText(
                                                        "relay-code",
                                                        relayBridgeConfig.roomCode,
                                                    )
                                                }
                                                className="flex items-center gap-1 px-2.5 py-1.5 ui-control bg-[var(--bg-inner)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] cursor-pointer"
                                            >
                                                <Copy className="w-3.5 h-3.5" />
                                                <span>
                                                    {copiedField === "relay-code"
                                                        ? t("remoteControl.copied")
                                                        : t("remoteControl.relayCopyCode")}
                                                </span>
                                            </motion.button>
                                            <motion.button
                                                type="button"
                                                whileTap={{ scale: 0.92 }}
                                                onClick={() => {
                                                    const alphabet =
                                                        "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
                                                    let nextCode = "";
                                                    for (let i = 0; i < 6; i += 1) {
                                                        nextCode +=
                                                            alphabet[
                                                                Math.floor(
                                                                    Math.random() * alphabet.length,
                                                                )
                                                            ];
                                                    }
                                                    onRelayBridgeConfigChange({
                                                        ...relayBridgeConfig,
                                                        roomCode: nextCode,
                                                    });
                                                }}
                                                className="p-1.5 ui-control bg-[var(--bg-inner)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)] cursor-pointer"
                                                title={t("remoteControl.relayNewCode")}
                                            >
                                                <RefreshCw className="w-3.5 h-3.5" />
                                            </motion.button>
                                        </div>
                                    </div>

                                    <div className="flex items-center justify-between gap-3">
                                        <div>
                                            <p className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                                                <KeyRound className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                                                <span>{t("remoteControl.pairingPinLabel")}</span>
                                            </p>
                                            <p className="mt-1 text-lg font-mono font-bold tracking-[0.2em] tabular-nums text-[var(--accent-text)]">
                                                {relayBridgeConfig.pin}
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-1.5 shrink-0">
                                            <motion.button
                                                type="button"
                                                whileTap={{ scale: 0.94 }}
                                                onClick={() =>
                                                    handleCopyText(
                                                        "relay-pin",
                                                        relayBridgeConfig.pin,
                                                    )
                                                }
                                                className="flex items-center gap-1 px-2.5 py-1.5 ui-control bg-[var(--bg-inner)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] cursor-pointer"
                                            >
                                                <Copy className="w-3.5 h-3.5" />
                                                <span>
                                                    {copiedField === "relay-pin"
                                                        ? t("remoteControl.copied")
                                                        : t("remoteControl.copyPin")}
                                                </span>
                                            </motion.button>
                                            <motion.button
                                                type="button"
                                                whileTap={{ scale: 0.92 }}
                                                onClick={() =>
                                                    onRelayBridgeConfigChange({
                                                        ...relayBridgeConfig,
                                                        pin: String(
                                                            Math.floor(
                                                                100000 + Math.random() * 900000,
                                                            ),
                                                        ),
                                                    })
                                                }
                                                className="p-1.5 ui-control bg-[var(--bg-inner)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)] cursor-pointer"
                                                title={t("remoteControl.regeneratePin")}
                                            >
                                                <RefreshCw className="w-3.5 h-3.5" />
                                            </motion.button>
                                        </div>
                                    </div>
                                </div>

                                {/* Quick Link + Host Inputs */}
                                <div className="py-5 flex flex-col gap-4">
                                    {(() => {
                                        const base =
                                            relayBridgeConfig.relayUrl.trim().replace(/\/+$/, "") ||
                                            "https://lirandroid.anticvalley.com.tr";
                                        const quickUrl = relayBridgeConfig.requirePin
                                            ? `${base}/?room=${encodeURIComponent(
                                                  relayBridgeConfig.roomCode,
                                              )}&pin=${encodeURIComponent(relayBridgeConfig.pin)}`
                                            : `${base}/?room=${encodeURIComponent(
                                                  relayBridgeConfig.roomCode,
                                              )}`;
                                        return (
                                            <div className="flex flex-wrap items-center justify-between gap-3">
                                                <div className="min-w-0 flex-1">
                                                    <p className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                                                        <Link2 className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                                                        <span>
                                                            {t("remoteControl.relayQuickLinkLabel")}
                                                        </span>
                                                    </p>
                                                    <p className="mt-0.5 text-xs font-mono text-[var(--text-secondary)] truncate">
                                                        {quickUrl}
                                                    </p>
                                                </div>
                                                <motion.button
                                                    type="button"
                                                    whileTap={{ scale: 0.94 }}
                                                    onClick={() =>
                                                        handleCopyText("relay-link", quickUrl)
                                                    }
                                                    className="flex items-center gap-1.5 px-3 py-1.5 ui-control bg-[var(--bg-inner)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] shrink-0 cursor-pointer"
                                                >
                                                    <Copy className="w-3.5 h-3.5" />
                                                    <span>
                                                        {copiedField === "relay-link"
                                                            ? t("remoteControl.copied")
                                                            : t("remoteControl.relayCopyLink")}
                                                    </span>
                                                </motion.button>
                                            </div>
                                        );
                                    })()}

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <div className="flex flex-col gap-1.5">
                                            <label className="text-xs font-medium text-[var(--text-secondary)]">
                                                {t("remoteControl.deviceNameLabel")}
                                            </label>
                                            <input
                                                type="text"
                                                value={relayBridgeConfig.deviceName}
                                                onChange={(e) =>
                                                    onRelayBridgeConfigChange({
                                                        ...relayBridgeConfig,
                                                        deviceName: e.target.value,
                                                    })
                                                }
                                                className="w-full ui-input border border-[var(--border-input)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-border)]"
                                            />
                                        </div>

                                        <div className="flex flex-col gap-1.5">
                                            <label className="text-xs font-medium text-[var(--text-secondary)]">
                                                {t("remoteControl.relayServerUrlLabel")}
                                            </label>
                                            <input
                                                type="url"
                                                value={relayBridgeConfig.relayUrl}
                                                onChange={(e) =>
                                                    onRelayBridgeConfigChange({
                                                        ...relayBridgeConfig,
                                                        relayUrl: e.target.value,
                                                    })
                                                }
                                                className="w-full ui-input border border-[var(--border-input)] bg-[var(--bg-input)] px-3 py-2 text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-border)]"
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* Connected Clients via Relay */}
                                <div className="pt-5 flex flex-col gap-2">
                                    <p className="text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                                        {t("remoteControl.connectedClientsLabel", {
                                            count: relayClients.length,
                                        })}
                                    </p>
                                    {relayClients.length === 0 ? (
                                        <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                                            {t("remoteControl.relayNoClients")}
                                        </p>
                                    ) : (
                                        <div className="divide-y divide-[var(--border-subtle)]">
                                            {relayClients.map((client) => (
                                                <div
                                                    key={client.id}
                                                    className="py-2 flex items-center justify-between text-xs"
                                                >
                                                    <span className="font-medium text-[var(--text-primary)]">
                                                        {client.name}
                                                    </span>
                                                    <span className="font-mono text-[11px] text-[var(--accent-text)]">
                                                        {client.ip}
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Local LAN Companion Bridge (When Backend Status Available) */}
                            {remoteStatus && (
                                <div className="pt-5 border-t border-[var(--border-subtle)] flex flex-col gap-4">
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                        <div className="flex items-center gap-2.5">
                                            <Smartphone className="w-4 h-4 text-[var(--accent-text)]" />
                                            <div>
                                                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                                                    {t("remoteControl.sectionTitle")}
                                                </h3>
                                                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                                                    {t("remoteControl.sectionDesc")}
                                                </p>
                                            </div>
                                        </div>

                                        <span
                                            className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                                                remoteHostConnected
                                                    ? "text-[var(--accent-text)]"
                                                    : "text-[var(--text-muted)]"
                                            }`}
                                        >
                                            <Wifi className="w-3.5 h-3.5" />
                                            <span>
                                                {remoteHostConnected
                                                    ? t("remoteControl.hostBridgeOnline")
                                                    : t("remoteControl.hostBridgeConnecting")}
                                            </span>
                                        </span>
                                    </div>

                                    <div className="divide-y divide-[var(--border-subtle)]">
                                        <div className="py-3.5 grid grid-cols-1 md:grid-cols-2 gap-6">
                                            <div className="flex items-center justify-between gap-3">
                                                <div>
                                                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                                                        {t("remoteControl.enableBridgeTitle")}
                                                    </p>
                                                    <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                                                        {t("remoteControl.enableBridgeDesc")}
                                                    </p>
                                                </div>
                                                <LirSwitch
                                                    checked={remoteStatus.enabled}
                                                    disabled={isUpdatingRemote}
                                                    ariaLabel={t("remoteControl.enableBridgeTitle")}
                                                    onToggle={() =>
                                                        void updateRemoteHostConfig({
                                                            enabled: !remoteStatus.enabled,
                                                        })
                                                    }
                                                />
                                            </div>

                                            <div className="flex items-center justify-between gap-3">
                                                <div>
                                                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                                                        {t("remoteControl.requirePinTitle")}
                                                    </p>
                                                    <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                                                        {t("remoteControl.requirePinDesc")}
                                                    </p>
                                                </div>
                                                <LirSwitch
                                                    checked={remoteStatus.requirePin}
                                                    disabled={isUpdatingRemote}
                                                    ariaLabel={t("remoteControl.requirePinTitle")}
                                                    onToggle={() =>
                                                        void updateRemoteHostConfig({
                                                            requirePin: !remoteStatus.requirePin,
                                                        })
                                                    }
                                                />
                                            </div>
                                        </div>

                                        <div className="py-4 grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                                            <div className="flex flex-col gap-1.5">
                                                <label className="text-xs font-medium text-[var(--text-secondary)]">
                                                    {t("remoteControl.deviceNameLabel")}
                                                </label>
                                                <div className="flex items-center gap-2">
                                                    <input
                                                        type="text"
                                                        value={remoteDeviceNameDraft}
                                                        onChange={(e) =>
                                                            setRemoteDeviceNameDraft(e.target.value)
                                                        }
                                                        className="flex-1 ui-input border border-[var(--border-input)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-border)]"
                                                    />
                                                    <motion.button
                                                        type="button"
                                                        whileTap={{ scale: 0.94 }}
                                                        disabled={
                                                            isUpdatingRemote ||
                                                            !remoteDeviceNameDraft.trim() ||
                                                            remoteDeviceNameDraft.trim() ===
                                                                remoteStatus.deviceName
                                                        }
                                                        onClick={() =>
                                                            void updateRemoteHostConfig({
                                                                deviceName:
                                                                    remoteDeviceNameDraft.trim(),
                                                            })
                                                        }
                                                        className="px-3 py-1.5 ui-control bg-[var(--bg-inner)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
                                                    >
                                                        {t("common.save")}
                                                    </motion.button>
                                                </div>
                                            </div>

                                            <div className="flex items-center justify-between gap-3">
                                                <div>
                                                    <p className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                                                        <KeyRound className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                                                        <span>
                                                            {t("remoteControl.pairingPinLabel")}
                                                        </span>
                                                    </p>
                                                    <p className="mt-1 text-lg font-mono font-bold tracking-[0.2em] tabular-nums text-[var(--accent-text)]">
                                                        {remoteStatus.pin}
                                                    </p>
                                                </div>
                                                <div className="flex items-center gap-1.5 shrink-0">
                                                    <motion.button
                                                        type="button"
                                                        whileTap={{ scale: 0.94 }}
                                                        onClick={() =>
                                                            handleCopyText("pin", remoteStatus.pin)
                                                        }
                                                        className="flex items-center gap-1 px-2.5 py-1.5 ui-control bg-[var(--bg-inner)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] cursor-pointer"
                                                    >
                                                        <Copy className="w-3.5 h-3.5" />
                                                        <span>
                                                            {copiedField === "pin"
                                                                ? t("remoteControl.copied")
                                                                : t("remoteControl.copyPin")}
                                                        </span>
                                                    </motion.button>
                                                    <motion.button
                                                        type="button"
                                                        whileTap={{ scale: 0.92 }}
                                                        disabled={isUpdatingRemote}
                                                        onClick={() =>
                                                            void updateRemoteHostConfig({
                                                                regeneratePin: true,
                                                            })
                                                        }
                                                        className="p-1.5 ui-control bg-[var(--bg-inner)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)] cursor-pointer"
                                                        title={t("remoteControl.regeneratePin")}
                                                    >
                                                        <RefreshCw className="w-3.5 h-3.5" />
                                                    </motion.button>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="pt-4 grid grid-cols-1 md:grid-cols-2 gap-6">
                                            <div className="flex flex-col gap-2">
                                                <p className="text-xs font-semibold text-[var(--text-primary)]">
                                                    {t("remoteControl.lanAddressesLabel")}
                                                </p>
                                                <div className="flex flex-wrap gap-1.5">
                                                    {(remoteStatus.lanIps.length > 0
                                                        ? remoteStatus.lanIps
                                                        : ["127.0.0.1"]
                                                    ).map((ip) => {
                                                        const url = `http://${ip}:${remoteStatus.port}`;
                                                        return (
                                                            <motion.button
                                                                key={ip}
                                                                type="button"
                                                                whileTap={{ scale: 0.95 }}
                                                                onClick={() =>
                                                                    handleCopyText(`ip-${ip}`, url)
                                                                }
                                                                className="inline-flex items-center gap-1.5 px-2.5 py-1 ui-control bg-[var(--bg-input)] border border-[var(--border-input)] hover:border-[var(--accent-border)] text-[11px] font-mono text-[var(--text-primary)] cursor-pointer"
                                                            >
                                                                <span>{url}</span>
                                                                <Copy className="w-3 h-3 text-[var(--text-muted)]" />
                                                            </motion.button>
                                                        );
                                                    })}
                                                </div>
                                                <p className="text-[11px] font-mono text-[var(--text-muted)]">
                                                    mDNS: {remoteStatus.mdnsService} · UDP:{" "}
                                                    {remoteStatus.udpDiscoveryPort} · WS:{" "}
                                                    {remoteStatus.wsPath}
                                                </p>
                                            </div>

                                            <div className="flex flex-col gap-2">
                                                <p className="text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                                                    {t("remoteControl.connectedClientsLabel", {
                                                        count: (remoteClients.length > 0
                                                            ? remoteClients
                                                            : remoteStatus.connectedClients
                                                        ).length,
                                                    })}
                                                </p>
                                                {(remoteClients.length > 0
                                                    ? remoteClients
                                                    : remoteStatus.connectedClients
                                                ).length === 0 ? (
                                                    <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                                                        {t("remoteControl.noClients")}
                                                    </p>
                                                ) : (
                                                    <div className="divide-y divide-[var(--border-subtle)]">
                                                        {(remoteClients.length > 0
                                                            ? remoteClients
                                                            : remoteStatus.connectedClients
                                                        ).map((client) => (
                                                            <div
                                                                key={client.id}
                                                                className="py-1.5 flex items-center justify-between text-xs"
                                                            >
                                                                <span className="font-medium text-[var(--text-primary)]">
                                                                    {client.name}
                                                                </span>
                                                                <span className="font-mono text-[11px] text-[var(--accent-text)]">
                                                                    {client.ip}
                                                                </span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </section>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Installed Apps Picker Modal */}
            <AnimatePresence>
                {isAppsModalOpen && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm"
                        style={{ backgroundColor: "var(--modal-backdrop)" }}
                    >
                        <motion.div
                            initial={{ opacity: 0, scale: 0.95, y: 10 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: 8 }}
                            transition={SPRING_CARD}
                            className="w-full max-w-2xl max-h-[82vh] bg-[var(--bg-modal)] border border-[var(--border-card)] ui-modal p-5 sm:p-6 flex flex-col gap-4"
                        >
                            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
                                <div>
                                    <h3 className="text-sm font-bold text-[var(--text-primary)]">
                                        {t("hotkeyFilter.modalTitle")}
                                    </h3>
                                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                                        {t("hotkeyFilter.modalSubtitle")}
                                    </p>
                                </div>
                                <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.88 }}
                                    onClick={() => setIsAppsModalOpen(false)}
                                    className="p-1.5 ui-control text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-inner)] cursor-pointer"
                                >
                                    <X className="w-4 h-4" />
                                </motion.button>
                            </div>

                            <div className="flex items-center gap-2">
                                <div className="relative flex-1">
                                    <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                    <input
                                        type="text"
                                        value={appSearchQuery}
                                        onChange={(e) => setAppSearchQuery(e.target.value)}
                                        placeholder={t("hotkeyFilter.modalSearchPlaceholder")}
                                        className="w-full pl-9 pr-3 py-2 ui-input border border-[var(--border-input)] bg-[var(--bg-input)] text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-border)]"
                                    />
                                </div>
                                <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.95 }}
                                    onClick={() => void loadSystemApps()}
                                    disabled={isLoadingApps}
                                    className="flex items-center gap-1.5 px-3 py-2 ui-control bg-[var(--bg-inner)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] cursor-pointer"
                                >
                                    <RefreshCw
                                        className={`w-3.5 h-3.5 ${isLoadingApps ? "animate-spin" : ""}`}
                                    />
                                    <span>{t("hotkeyFilter.refreshApps")}</span>
                                </motion.button>
                            </div>

                            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] ui-inner bg-[var(--bg-inner)] min-h-[180px]">
                                {isLoadingApps ? (
                                    <div className="p-8 text-center text-xs text-[var(--text-secondary)]">
                                        {t("hotkeyFilter.scanningApps")}
                                    </div>
                                ) : (
                                    (() => {
                                        const q = appSearchQuery.trim().toLowerCase();
                                        const filtered = installedApps.filter(
                                            (app) =>
                                                !q ||
                                                app.name.toLowerCase().includes(q) ||
                                                app.processName.toLowerCase().includes(q) ||
                                                (app.windowTitle || "").toLowerCase().includes(q),
                                        );
                                        if (filtered.length === 0) {
                                            return (
                                                <div className="p-8 text-center text-xs text-[var(--text-muted)]">
                                                    {t("hotkeyFilter.noAppsFound")}
                                                </div>
                                            );
                                        }
                                        return filtered.map((app) => {
                                            const norm = (v: string) =>
                                                v.trim().toLowerCase().replace(/\.exe$/, "");
                                            const isAdded = hotkeyFilterConfig.allowedApps.some(
                                                (r) =>
                                                    norm(r.processName) === norm(app.processName),
                                            );
                                            const sourceLabel =
                                                app.source === "running"
                                                    ? t("hotkeyFilter.sourceRunning")
                                                    : app.source === "installed"
                                                      ? t("hotkeyFilter.sourceInstalled")
                                                      : t("hotkeyFilter.sourceCatalog");

                                            return (
                                                <div
                                                    key={`${app.source}-${app.processName}-${app.name}`}
                                                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--bg-card-hover)] transition-colors"
                                                >
                                                    <div className="min-w-0">
                                                        <div className="flex items-center gap-2 text-xs">
                                                            <span className="font-semibold text-[var(--text-primary)] truncate">
                                                                {app.name}
                                                            </span>
                                                            <span aria-hidden="true" className="text-[var(--text-muted)]">
                                                                ·
                                                            </span>
                                                            <span
                                                                className={`font-medium ${
                                                                    app.source === "running"
                                                                        ? "text-[var(--accent-text)]"
                                                                        : "text-[var(--text-muted)]"
                                                                }`}
                                                            >
                                                                {sourceLabel}
                                                            </span>
                                                        </div>
                                                        <p className="text-[11px] font-mono text-[var(--text-muted)] truncate mt-0.5">
                                                            {app.processName}
                                                            {app.windowTitle
                                                                ? ` · ${app.windowTitle}`
                                                                : ""}
                                                        </p>
                                                    </div>

                                                    <motion.button
                                                        type="button"
                                                        whileTap={isAdded ? undefined : { scale: 0.94 }}
                                                        disabled={isAdded}
                                                        onClick={() =>
                                                            handleAddAppRule(
                                                                app.name,
                                                                app.processName,
                                                            )
                                                        }
                                                        className={`px-3 py-1.5 ui-control text-xs font-semibold shrink-0 transition-colors cursor-pointer ${
                                                            isAdded
                                                                ? "bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent-text)] opacity-75 cursor-default"
                                                                : "btn-accent"
                                                        }`}
                                                    >
                                                        {isAdded
                                                            ? t("hotkeyFilter.alreadyAdded")
                                                            : t("hotkeyFilter.addApp")}
                                                    </motion.button>
                                                </div>
                                            );
                                        });
                                    })()
                                )}
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
