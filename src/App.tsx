import {
    useState,
    useEffect,
    useMemo,
    useCallback,
    useLayoutEffect,
    useRef,
} from "react";
import { motion, AnimatePresence, MotionConfig } from "motion/react";
import { RotateCcw, Heart, Music, Plus, Volume2, X } from "lucide-react";
import {
    SoundItem,
    SoundSegment,
    SoundCategory,
    SoundFolder,
    AudioRoutingConfig,
    AppTheme,
    ResolvedTheme,
    UIStyle,
    AppearanceSettings,
    DiscordStatus,
    VoiceChangerConfig,
    HotkeyTarget,
    VoicePresetId,
    HotkeyFilterConfig,
    HotkeyFilterStatus,
    AutoKeysConfig,
    PlaybackTrackInfo,
    RemoteConnectedClient,
    RelayBridgeConfig,
    RelayBridgeConnectionState,
    RoomSoundEntry,
} from "./types/sound";
import { LEGACY_STARTER_SOUND_IDS } from "./utils/starterSounds";
import {
    DEFAULT_VOICE_CHANGER_CONFIG,
    VOICE_PRESETS,
    VoicePresetDefinition,
} from "./utils/voicePresets";
import { audioEngine } from "./utils/audioEngine";
import {
    normalizeHotkey,
    extractHotkeyFromKeyboardEvent,
    isTextEntryElement,
} from "./utils/hotkeys";
import { Sidebar, NavTab } from "./components/Sidebar";
import { Header } from "./components/Header";
import { BottomUtilityBar } from "./components/BottomUtilityBar";
import { SoundCard } from "./components/SoundCard";
import { HotkeyModal, ExistingHotkeyBinding } from "./components/HotkeyModal";
import { AddSoundModal } from "./components/AddSoundModal";
import { VoiceChangerView } from "./components/VoiceChangerView";
import { HotkeysView } from "./components/HotkeysView";
import { RecorderView } from "./components/RecorderView";
import { LirMakerView } from "./components/LirMakerView";
import { SpotifyMusicView } from "./components/SpotifyMusicView";
import { GuideView } from "./components/GuideView";
import { SettingsView } from "./components/SettingsView";
import { SubtitleTranslatorView } from "./components/SubtitleTranslatorView";
import { RoomsView } from "./components/RoomsView";
import { FirebaseErrorBoundary } from "./components/FirebaseErrorBoundary";
import { Footer } from "./components/Footer";
import { KoruBanner } from "./components/KoruBanner";
import { FolderDrawer } from "./components/FolderDrawer";
import { VbCableGuardOverlay } from "./components/VbCableGuardOverlay";
import { SetupWizard } from "./components/SetupWizard";
import { WhatsNewModal } from "./components/WhatsNewModal";
import { SpotlightTour, TourSettingsTab } from "./components/SpotlightTour";
import { auth, onAuthStateChanged, type User } from "./firebase";
import {
    getStoredBackgroundImage,
    storeBackgroundImage,
} from "./utils/appearanceStorage";
import {
    DEFAULT_ACCENT_COLOR,
    applyAccentColorToRoot,
    normalizeHexColor,
} from "./utils/accentColors";
import { useTranslation } from "./i18n";
import { getPersistentItem, setPersistentItem } from "./utils/persistentStore";
import { offloadSoundItem, offloadSoundsArray } from "./utils/audioAssetStorage";
import {
    createEmptyRemoteMusicState,
    describeRemoteMusicError,
    normalizeRemoteMusicProvider,
    searchRemoteMusic,
    type RemoteMusicState,
} from "./utils/remoteMusic";
import { matchAndFetchYouTubeAudio } from "./utils/youtubeService";
import { getCategoryLabel } from "./utils/categoryLabel";
import { version as PACKAGE_VERSION } from "../package.json";

const STORAGE_KEY_SOUNDS = "lir_soundboard_sounds_v1";
const STORAGE_KEY_CONFIG = "lir_soundboard_config_v1";
// One-time migration: playback mode default is Cutoff from this build on
const STORAGE_KEY_PLAYBACK_DEFAULT_V2 = "lir_playback_mode_cutoff_default_v1";
const STORAGE_KEY_VOICE_CHANGER = "lir_voice_changer_v1";
const STORAGE_KEY_HOTKEY_FILTER = "lir_hotkey_filter_v1";
const STORAGE_KEY_AUTO_KEYS = "lir_auto_keys_v1";
const STORAGE_KEY_THEME = "lir_theme_v1";
const STORAGE_KEY_ACCENT = "lir_accent_color_v1";
const STORAGE_KEY_UI_STYLE = "lir_ui_style_v1";
const STORAGE_KEY_APPEARANCE = "lir_appearance_v1";
const STORAGE_KEY_RELAY_BRIDGE = "lir_relay_bridge_v1";
const STORAGE_KEY_ONBOARDING = "lir_onboarding_completed_v1";
const STORAGE_KEY_TOUR = "lir_tour_completed_v1";
const WHATS_NEW_SEEN_KEY = "lir_whats_new_seen_v1";
const DEFAULT_RELAY_URL = "https://lirandroid.anticvalley.com.tr";

function generateRandomRoomCode(): string {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "";
    for (let i = 0; i < 6; i += 1) {
        code += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    return code;
}

function generateRandomSixDigitPin(): string {
    return String(Math.floor(100000 + Math.random() * 900000));
}

function generateHostSecret(): string {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return crypto.randomUUID().replace(/-/g, "");
    }
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`;
}

function createDefaultRelayBridgeConfig(): RelayBridgeConfig {
    return {
        // Mobil Deck kapalı başlar. Açıkken masaüstü uygulaması bulut sinyal
        // sunucusunu yoklar; kapalıyken hiç istek harcanmaz.
        enabled: false,
        relayUrl: DEFAULT_RELAY_URL,
        roomCode: generateRandomRoomCode(),
        hostSecret: generateHostSecret(),
        deviceName: "Lir Masaüstü",
        requirePin: true,
        pin: generateRandomSixDigitPin(),
    };
}

const DEFAULT_HOTKEY_FILTER: HotkeyFilterConfig = {
    enabled: false,
    manuallyPaused: false,
    pauseInTextInputs: true,
    allowedApps: [],
};

const DEFAULT_APPEARANCE: AppearanceSettings = {
    backgroundImage: null,
    backgroundBlur: 0,
    sidebarTransparency: 20,
    cardTransparency: 20,
    headerTransparency: 20,
};

const clampPercentage = (value: unknown, fallback: number) =>
    typeof value === "number" && Number.isFinite(value)
        ? Math.min(100, Math.max(0, value))
        : fallback;

const DEFAULT_CONFIG: AudioRoutingConfig = {
    masterVolume: 0.85,
    monitorVolume: 1.0,
    primaryDeviceLabel: "Varsayılan Sistem Çıkışı",
    primaryDeviceId: "default",
    secondaryDeviceLabel: "Varsayılan Kulaklık",
    secondaryDeviceId: "default",
    dualOutputEnabled: false,
    micPassThrough: false,
    micDeviceId: "default",
    micDeviceLabel: "Varsayılan Mikrofon",
    micVolume: 1.0,
    muteMicOnPlay: true,
    playbackMode: "cutoff",
    stopAllHotkey: "CTRL+SHIFT+X",
    discordRpcEnabled: true,
};

const CATEGORIES: SoundCategory[] = [
    "Tümü",
    "Meme & Eğlence",
    "Oyun SFX",
    "Reaksiyon",
    "Anime & Dizi",
    "Müzik",
    "Özel",
];

const STORAGE_KEY_FOLDERS = "lir_soundboard_folders_v1";
const STORAGE_KEY_ACTIVE_FOLDER = "lir_soundboard_active_folder_v1";
const DEFAULT_FOLDER_ID = "folder-default";
const DEFAULT_SOUND_CATEGORIES: string[] = CATEGORIES.filter(
    (category) => category !== "Tümü",
);
const FALLBACK_FOLDER: SoundFolder = {
    id: DEFAULT_FOLDER_ID,
    name: "Genel",
    categories: [...DEFAULT_SOUND_CATEGORIES],
    createdAt: 0,
};

export default function App() {
    const { t, language } = useTranslation();
    const [theme, setTheme] = useState<AppTheme>(() => {
        try {
            const savedTheme = getPersistentItem(STORAGE_KEY_THEME);
            if (
                savedTheme === "system" ||
                savedTheme === "amoled" ||
                savedTheme === "dark" ||
                savedTheme === "light"
            ) {
                return savedTheme;
            }
        } catch (error) {
            console.warn("Tema tercihi okunamadı:", error);
        }
        return "system";
    });

    const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
        if (typeof window === "undefined" || !window.matchMedia) return true;
        return window.matchMedia("(prefers-color-scheme: dark)").matches;
    });

    useEffect(() => {
        if (typeof window === "undefined" || !window.matchMedia) return;
        const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
        const handleChange = (event: MediaQueryListEvent) => {
            setSystemPrefersDark(event.matches);
        };
        setSystemPrefersDark(mediaQuery.matches);
        mediaQuery.addEventListener("change", handleChange);
        return () => mediaQuery.removeEventListener("change", handleChange);
    }, []);

    const effectiveTheme: ResolvedTheme =
        theme === "system" ? (systemPrefersDark ? "dark" : "light") : theme;

    const [accentColor, setAccentColor] = useState<string>(() => {
        try {
            const saved = getPersistentItem(STORAGE_KEY_ACCENT);
            const normalized = saved ? normalizeHexColor(saved) : null;
            if (normalized) return normalized;
        } catch (error) {
            console.warn("Aksan rengi okunamadı:", error);
        }
        return DEFAULT_ACCENT_COLOR;
    });

    useLayoutEffect(() => {
        const root = document.documentElement;
        root.dataset.theme = effectiveTheme;
        root.classList.remove("amoled", "dark", "light");
        root.classList.add(effectiveTheme);
        applyAccentColorToRoot(accentColor, effectiveTheme);

        try {
            setPersistentItem(STORAGE_KEY_THEME, theme);
        } catch (error) {
            console.warn("Tema tercihi kaydedilemedi:", error);
        }
        try {
            setPersistentItem(
                STORAGE_KEY_ACCENT,
                normalizeHexColor(accentColor) ?? DEFAULT_ACCENT_COLOR,
            );
        } catch (error) {
            console.warn("Aksan rengi kaydedilemedi:", error);
        }
    }, [theme, effectiveTheme, accentColor]);

    const [uiStyle, setUiStyle] = useState<UIStyle>(() => {
        try {
            const saved = getPersistentItem(STORAGE_KEY_UI_STYLE);
            if (saved === "gama" || saved === "win11" || saved === "win10") {
                return saved;
            }
        } catch (error) {
            console.warn("Tasarım dili okunamadı:", error);
        }
        return "gama";
    });

    useLayoutEffect(() => {
        document.documentElement.dataset.uiStyle = uiStyle;
        try {
            setPersistentItem(STORAGE_KEY_UI_STYLE, uiStyle);
        } catch (error) {
            console.warn("Tasarım dili kaydedilemedi:", error);
        }
    }, [uiStyle]);

    const [appearance, setAppearance] = useState<AppearanceSettings>(() => {
        try {
            const saved = getPersistentItem(STORAGE_KEY_APPEARANCE);
            if (saved) {
                const parsed: unknown = JSON.parse(saved);
                if (parsed && typeof parsed === "object") {
                    const stored = parsed as Partial<AppearanceSettings> & {
                        soundCardTransparency?: unknown;
                    };
                    return {
                        backgroundImage:
                            typeof stored.backgroundImage === "string" &&
                            stored.backgroundImage.startsWith("data:image/")
                                ? stored.backgroundImage
                                : null,
                        backgroundBlur: Math.min(
                            20,
                            clampPercentage(
                                stored.backgroundBlur,
                                DEFAULT_APPEARANCE.backgroundBlur,
                            ),
                        ),
                        sidebarTransparency: clampPercentage(
                            stored.sidebarTransparency,
                            DEFAULT_APPEARANCE.sidebarTransparency,
                        ),
                        cardTransparency: clampPercentage(
                            stored.cardTransparency ??
                                stored.soundCardTransparency,
                            DEFAULT_APPEARANCE.cardTransparency,
                        ),
                        headerTransparency: clampPercentage(
                            stored.headerTransparency,
                            DEFAULT_APPEARANCE.headerTransparency,
                        ),
                    };
                }
            }
        } catch (error) {
            console.warn("Görünüm ayarları okunamadı:", error);
        }
        return DEFAULT_APPEARANCE;
    });
    const backgroundImageRef = useRef(appearance.backgroundImage);

    useEffect(() => {
        let isMounted = true;
        const loadBackground = async () => {
            try {
                const storedImage = await getStoredBackgroundImage();
                const legacyImage = backgroundImageRef.current;
                if (legacyImage) {
                    await storeBackgroundImage(legacyImage);
                    try {
                        const saved = getPersistentItem(STORAGE_KEY_APPEARANCE);
                        if (saved) {
                            const parsed = JSON.parse(saved) as AppearanceSettings;
                            setPersistentItem(
                                STORAGE_KEY_APPEARANCE,
                                JSON.stringify({ ...parsed, backgroundImage: null }),
                            );
                        }
                    } catch (error) {
                        console.warn("Eski arka plan ayarı taşınamadı:", error);
                    }
                } else if (storedImage && isMounted) {
                    backgroundImageRef.current = storedImage;
                    setAppearance((current) => ({
                        ...current,
                        backgroundImage: storedImage,
                    }));
                }
            } catch (error) {
                console.error("Arka plan görseli yüklenemedi:", error);
            }
        };
        void loadBackground();
        return () => {
            isMounted = false;
        };
    }, []);

    const handleAppearanceChange = useCallback(
        async (nextAppearance: AppearanceSettings) => {
            const imageChanged =
                backgroundImageRef.current !== nextAppearance.backgroundImage;
            backgroundImageRef.current = nextAppearance.backgroundImage;
            setAppearance(nextAppearance);
            try {
                setPersistentItem(
                    STORAGE_KEY_APPEARANCE,
                    JSON.stringify({
                        ...nextAppearance,
                        backgroundImage: null,
                    }),
                );
                if (imageChanged) {
                    await storeBackgroundImage(nextAppearance.backgroundImage);
                }
                return true;
            } catch (error) {
                console.error("Görünüm ayarları kaydedilemedi:", error);
                return false;
            }
        },
        [],
    );

    const [folders, setFolders] = useState<SoundFolder[]>(() => {
        try {
            const saved = getPersistentItem(STORAGE_KEY_FOLDERS);
            if (saved) {
                const parsed: unknown = JSON.parse(saved);
                if (Array.isArray(parsed)) {
                    const cleaned = parsed
                        .filter(
                            (folder): folder is SoundFolder =>
                                Boolean(folder) &&
                                typeof folder === "object" &&
                                typeof (folder as SoundFolder).id === "string" &&
                                typeof (folder as SoundFolder).name === "string",
                        )
                        .map((folder) => ({
                            ...folder,
                            categories:
                                Array.isArray(folder.categories) && folder.categories.length
                                    ? folder.categories
                                    : [...DEFAULT_SOUND_CATEGORIES],
                        }));
                    if (cleaned.length > 0) return cleaned;
                }
            }
        } catch {
            // fallback
        }
        return [
            {
                id: DEFAULT_FOLDER_ID,
                name: t("soundboard.defaultFolder"),
                categories: [...DEFAULT_SOUND_CATEGORIES],
                createdAt: Date.now(),
            },
        ];
    });
    const [activeFolderId, setActiveFolderId] = useState<string>(() => {
        try {
            return getPersistentItem(STORAGE_KEY_ACTIVE_FOLDER) || DEFAULT_FOLDER_ID;
        } catch {
            return DEFAULT_FOLDER_ID;
        }
    });

    const [sounds, setSounds] = useState<SoundItem[]>(() => {
        try {
            const saved = getPersistentItem(STORAGE_KEY_SOUNDS);
            if (saved !== null) {
                const parsed: unknown = JSON.parse(saved);
                if (Array.isArray(parsed)) {
                    const cleaned = parsed.filter(
                        (item): item is SoundItem =>
                            Boolean(item) && typeof item === "object",
                    );
                    const needsPurge =
                        getPersistentItem("lir_starter_purged_v1") !== "1";
                    const filtered = needsPurge
                        ? cleaned.filter(
                              (sound) => !LEGACY_STARTER_SOUND_IDS.has(sound.id),
                          )
                        : cleaned;
                    if (needsPurge) {
                        setPersistentItem("lir_starter_purged_v1", "1");
                    }
                    return offloadSoundsArray(filtered).sounds.map((sound) => ({
                        ...sound,
                        folderId: sound.folderId ?? DEFAULT_FOLDER_ID,
                    }));
                }
            } else {
                setPersistentItem("lir_starter_purged_v1", "1");
            }
        } catch {
            // fallback
        }
        return [];
    });

    const activeFolder = useMemo<SoundFolder>(
        () =>
            folders.find((folder) => folder.id === activeFolderId) ??
            folders[0] ??
            FALLBACK_FOLDER,
        [folders, activeFolderId],
    );
    const activeFolderSounds = useMemo(
        () =>
            activeFolder
                ? sounds.filter((sound) => sound.folderId === activeFolder.id)
                : sounds,
        [sounds, activeFolder],
    );
    const folderCounts = useMemo(() => {
        const counts: Record<string, number> = {};
        folders.forEach((folder) => {
            counts[folder.id] = 0;
        });
        sounds.forEach((sound) => {
            if (!sound.folderId) return;
            counts[sound.folderId] = (counts[sound.folderId] || 0) + 1;
        });
        return counts;
    }, [folders, sounds]);

    const [routingConfig, setRoutingConfig] = useState<AudioRoutingConfig>(
        () => {
            try {
                const saved = getPersistentItem(STORAGE_KEY_CONFIG);
                if (saved) {
                    const parsed = JSON.parse(saved) as Partial<AudioRoutingConfig>;
                    const loadedPrimaryId = parsed.primaryDeviceId || "default";
                    const playbackDefaultMigrated =
                        getPersistentItem(STORAGE_KEY_PLAYBACK_DEFAULT_V2) ===
                        "1";
                    const loadedPrimaryLabel =
                        loadedPrimaryId === "default" &&
                        parsed.primaryDeviceLabel === "CABLE Input (VB-Audio Virtual Cable)"
                            ? "Varsayılan Sistem Çıkışı"
                            : parsed.primaryDeviceLabel || DEFAULT_CONFIG.primaryDeviceLabel;
                    return {
                        ...DEFAULT_CONFIG,
                        ...parsed,
                        primaryDeviceId: loadedPrimaryId,
                        primaryDeviceLabel: loadedPrimaryLabel,
                        muteMicOnPlay: parsed.muteMicOnPlay ?? true,
                        playbackMode:
                            playbackDefaultMigrated &&
                            (parsed.playbackMode === "overlap" ||
                                parsed.playbackMode === "cutoff")
                                ? parsed.playbackMode
                                : DEFAULT_CONFIG.playbackMode,
                        masterVolume:
                            typeof parsed.masterVolume === "number"
                                ? Math.min(
                                      1.5,
                                      Math.max(0, parsed.masterVolume),
                                  )
                                : DEFAULT_CONFIG.masterVolume,
                        monitorVolume:
                            typeof parsed.monitorVolume === "number"
                                ? Math.min(
                                      1.5,
                                      Math.max(0, parsed.monitorVolume),
                                  )
                                : DEFAULT_CONFIG.monitorVolume,
                        stopAllHotkey:
                            typeof parsed.stopAllHotkey === "string" &&
                            parsed.stopAllHotkey.trim() !== "" &&
                            normalizeHotkey(parsed.stopAllHotkey) !== "ESC"
                                ? parsed.stopAllHotkey
                                : DEFAULT_CONFIG.stopAllHotkey,
                    };
                }
            } catch {
                // fallback
            }
            return DEFAULT_CONFIG;
        },
    );

    const [voiceChangerConfig, setVoiceChangerConfig] =
        useState<VoiceChangerConfig>(() => {
            try {
                const saved = getPersistentItem(STORAGE_KEY_VOICE_CHANGER);
                if (saved) {
                    const parsed = JSON.parse(
                        saved,
                    ) as Partial<VoiceChangerConfig>;
                    return {
                        ...DEFAULT_VOICE_CHANGER_CONFIG,
                        ...parsed,
                    };
                }
            } catch {
                // fallback
            }
            return DEFAULT_VOICE_CHANGER_CONFIG;
        });

    const [currentTab, setCurrentTab] = useState<NavTab>("soundboard");
    const [makerInitialSoundId, setMakerInitialSoundId] = useState<string | null>(null);
    const [showOnlyFavorites, setShowOnlyFavorites] = useState(false);
    const [selectedCategory, setSelectedCategory] = useState<SoundCategory>("Tümü");
    const [isAddingCategory, setIsAddingCategory] = useState(false);
    const [categoryDraft, setCategoryDraft] = useState("");
    const [searchQuery, setSearchQuery] = useState("");
    const [activePlayingIds, setActivePlayingIds] = useState<string[]>([]);
    const [activePlaybackTracks, setActivePlaybackTracks] = useState<PlaybackTrackInfo[]>([]);
    const [hotkeyFilterConfig, setHotkeyFilterConfig] = useState<HotkeyFilterConfig>(() => {
        try {
            const saved = getPersistentItem(STORAGE_KEY_HOTKEY_FILTER);
            if (saved) {
                const parsed = JSON.parse(saved) as Partial<HotkeyFilterConfig>;
                return {
                    enabled: parsed.enabled ?? false,
                    manuallyPaused: parsed.manuallyPaused ?? false,
                    pauseInTextInputs: parsed.pauseInTextInputs ?? true,
                    allowedApps: Array.isArray(parsed.allowedApps) ? parsed.allowedApps : [],
                };
            }
        } catch {
            // fallback
        }
        return DEFAULT_HOTKEY_FILTER;
    });
    const [autoKeysConfig, setAutoKeysConfig] = useState<AutoKeysConfig>(() => {
        try {
            const saved = getPersistentItem(STORAGE_KEY_AUTO_KEYS);
            if (saved) {
                const parsed = JSON.parse(saved) as Partial<AutoKeysConfig>;
                return {
                    enabled: parsed.enabled ?? false,
                    rules: Array.isArray(parsed.rules)
                        ? parsed.rules.map((rule) => ({
                              ...rule,
                              triggerHotkey: rule.triggerHotkey ?? "",
                          }))
                        : [],
                };
            }
        } catch {
            // fallback
        }
        return { enabled: false, rules: [] };
    });
    const [electronFilterStatus, setElectronFilterStatus] = useState<HotkeyFilterStatus>({
        paused: false,
    });
    const [remoteHostConnected, setRemoteHostConnected] = useState(false);
    const [remoteClients, setRemoteClients] = useState<RemoteConnectedClient[]>([]);
    const [relayBridgeConfig, setRelayBridgeConfig] = useState<RelayBridgeConfig>(() => {
        try {
            const raw = getPersistentItem(STORAGE_KEY_RELAY_BRIDGE);
            if (raw) {
                const parsed = JSON.parse(raw) as Partial<RelayBridgeConfig>;
                return {
                    enabled: parsed.enabled ?? true,
                    relayUrl: parsed.relayUrl || DEFAULT_RELAY_URL,
                    roomCode: parsed.roomCode || generateRandomRoomCode(),
                    hostSecret: parsed.hostSecret || generateHostSecret(),
                    deviceName: parsed.deviceName || "Lir Masaüstü",
                    requirePin: parsed.requirePin ?? true,
                    pin: parsed.pin || generateRandomSixDigitPin(),
                };
            }
        } catch {
            // fallback to default
        }
        return createDefaultRelayBridgeConfig();
    });
    const [relayBridgeStatus, setRelayBridgeStatus] =
        useState<RelayBridgeConnectionState>("disabled");
    const [relayClients, setRelayClients] = useState<RemoteConnectedClient[]>([]);
    const [isCapturingStopHotkey, setIsCapturingStopHotkey] = useState(false);
    const [editingHotkeyTarget, setEditingHotkeyTarget] =
        useState<HotkeyTarget | null>(null);
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [lastTriggeredNotice, setLastTriggeredNotice] = useState<{
        key: string;
        label?: string;
    } | null>(null);
    const triggerToastTimeoutRef = useRef<number | null>(null);
    const [isVbCableInstalled, setIsVbCableInstalled] = useState<boolean>(false);
    const [isSetupWizardOpen, setIsSetupWizardOpen] = useState<boolean>(() => {
        try {
            return getPersistentItem(STORAGE_KEY_ONBOARDING) !== "true";
        } catch {
            return true;
        }
    });
    const [isWhatsNewOpen, setIsWhatsNewOpen] = useState(false);
    const [whatsNewVersion, setWhatsNewVersion] = useState(
        String(PACKAGE_VERSION).replace(/^v/i, ""),
    );
    const [isTourActive, setIsTourActive] = useState<boolean>(false);
    const [tourStepIndex, setTourStepIndex] = useState<number>(0);
    const [tourSidebarExpanded, setTourSidebarExpanded] = useState<boolean>(false);
    const [tourFolderExpanded, setTourFolderExpanded] = useState<boolean>(false);
    const [tourSettingsTab, setTourSettingsTab] = useState<TourSettingsTab | null>(null);
    const [requestedSettingsTab, setRequestedSettingsTab] = useState<"audio" | null>(null);
    const [authUser, setAuthUser] = useState<User | null>(null);
    const [authLoading, setAuthLoading] = useState<boolean>(true);
    const [discordStatus, setDiscordStatus] = useState<DiscordStatus>({
        connected: false,
        clientId: "1558769862053077114",
    });

    const closeWhatsNew = useCallback(() => {
        setIsWhatsNewOpen(false);
        try {
            setPersistentItem(
                WHATS_NEW_SEEN_KEY,
                whatsNewVersion,
            );
        } catch {
            // The modal can still be reopened from Settings if storage fails.
        }
    }, [whatsNewVersion]);

    useEffect(() => {
        if (isSetupWizardOpen) return;
        const desktopMode =
            typeof window !== "undefined" &&
            Boolean(window.electronAPI?.isElectron);

        const timer = window.setTimeout(() => {
            if (!desktopMode) {
                const seen = getPersistentItem(WHATS_NEW_SEEN_KEY);
                if (seen !== whatsNewVersion) setIsWhatsNewOpen(true);
                return;
            }

            void window.electronAPI?.getAppVersion?.().then((version) => {
                const cleanVersion =
                    String(version || whatsNewVersion).replace(/^v/i, "");
                setWhatsNewVersion(cleanVersion);
                const seen = getPersistentItem(WHATS_NEW_SEEN_KEY);
                if (seen !== cleanVersion) setIsWhatsNewOpen(true);
            }).catch(() => {
                const seen = getPersistentItem(WHATS_NEW_SEEN_KEY);
                if (seen !== whatsNewVersion) setIsWhatsNewOpen(true);
            });
        }, 900);

        return () => window.clearTimeout(timer);
    }, [isSetupWizardOpen, whatsNewVersion]);

    useEffect(() => {
        const unsub = onAuthStateChanged(auth, (user) => {
            setAuthUser(user);
            setAuthLoading(false);
        });
        return () => unsub();
    }, []);

    const handleCompleteSetupWizard = useCallback((startTour: boolean) => {
        try {
            setPersistentItem(STORAGE_KEY_ONBOARDING, "true");
        } catch {
            // ignore
        }
        setIsSetupWizardOpen(false);
        setCurrentTab("soundboard");
        if (startTour) {
            setTourStepIndex(0);
            setIsTourActive(true);
        } else {
            try {
                setPersistentItem(STORAGE_KEY_TOUR, "true");
            } catch {
                // ignore
            }
        }
    }, []);

    const handleSkipSetupWizard = useCallback(() => {
        try {
            setPersistentItem(STORAGE_KEY_ONBOARDING, "true");
        } catch {
            // ignore
        }
        setIsSetupWizardOpen(false);
    }, []);

    const handleCloseTour = useCallback(() => {
        try {
            setPersistentItem(STORAGE_KEY_TOUR, "true");
        } catch {
            // ignore
        }
        setIsTourActive(false);
        setTourSidebarExpanded(false);
        setTourFolderExpanded(false);
        setTourSettingsTab(null);
        setCurrentTab("soundboard");
    }, []);

    const handleOpenSetupWizard = useCallback(() => {
        setIsTourActive(false);
        setTourSidebarExpanded(false);
        setTourFolderExpanded(false);
        setTourSettingsTab(null);
        setIsSetupWizardOpen(true);
    }, []);

    const handleStartTour = useCallback(() => {
        setIsSetupWizardOpen(false);
        setTourStepIndex(0);
        setCurrentTab("soundboard");
        setIsTourActive(true);
    }, []);

    const isElectron =
        typeof window !== "undefined" && !!window.electronAPI?.isElectron;

    // Poll / listen for Discord RPC status
    useEffect(() => {
        if (!isElectron || !window.electronAPI) return;

        window.electronAPI.getDiscordRPCStatus?.().then((status) => {
            if (status) setDiscordStatus(status);
        });

        const unsub = window.electronAPI.onDiscordStatusChange?.((status) => {
            setDiscordStatus(status);
        });

        return () => {
            if (unsub) unsub();
        };
    }, [isElectron]);

    // Synchronize playback activity to Discord Rich Presence
    useEffect(() => {
        if (
            !isElectron ||
            !routingConfig.discordRpcEnabled ||
            !window.electronAPI?.updateDiscordActivity
        )
            return;

        if (activePlayingIds.length > 0) {
            const playingSounds = sounds.filter((s) =>
                activePlayingIds.includes(s.id),
            );
            const firstTitle = playingSounds[0]?.title || "Ses Efekti";
            const extraCount = playingSounds.length - 1;
            const titleDisplay =
                extraCount > 0 ? `${firstTitle} (+${extraCount})` : firstTitle;

            window.electronAPI.updateDiscordActivity({
                details: t("discordRpc.playing", {
                    title: titleDisplay,
                }),
                state: t("discordRpc.activeSounds", {
                    count: activePlayingIds.length,
                    volume: Math.round(routingConfig.masterVolume * 100),
                }),
                largeImageKey: "icon",
                largeImageText: "Lir - Modern Soundpad",
                smallImageKey: "play",
                smallImageText: t("discordRpc.playingShort"),
            });
        } else {
            window.electronAPI.updateDiscordActivity({
                details: t("discordRpc.idleDetails"),
                state: t("discordRpc.idleState", {
                    count: sounds.length,
                }),
                largeImageKey: "icon",
                largeImageText: "Lir - Modern Soundpad",
                smallImageKey: "mic",
                smallImageText: t("common.ready"),
            });
        }
    }, [
        isElectron,
        routingConfig.discordRpcEnabled,
        activePlayingIds,
        sounds,
        routingConfig.masterVolume,
    ]);

    useEffect(() => {
        if (!isElectron || !window.electronAPI?.setDiscordRPCEnabled) return;

        let isMounted = true;
        window.electronAPI
            .setDiscordRPCEnabled(routingConfig.discordRpcEnabled)
            .then((status) => {
                if (isMounted) setDiscordStatus(status);
            })
            .catch((error: unknown) => {
                console.error("Discord RPC ayarı uygulanamadı:", error);
            });

        return () => {
            isMounted = false;
        };
    }, [isElectron, routingConfig.discordRpcEnabled]);

    useEffect(() => {
        const { sounds: safeSounds, changed } = offloadSoundsArray(sounds);
        if (changed) {
            setSounds(safeSounds);
            return;
        }
        try {
            setPersistentItem(STORAGE_KEY_SOUNDS, JSON.stringify(safeSounds));
        } catch (e) {
            console.warn("Sounds save error:", e);
        }
    }, [sounds]);

    useEffect(() => {
        try {
            setPersistentItem(STORAGE_KEY_FOLDERS, JSON.stringify(folders));
        } catch (e) {
            console.warn("Folders save error:", e);
        }
    }, [folders]);

    useEffect(() => {
        try {
            setPersistentItem(STORAGE_KEY_ACTIVE_FOLDER, activeFolderId);
        } catch (e) {
            console.warn("Active folder save error:", e);
        }
    }, [activeFolderId]);

    // Keep stored sounds attached to a folder that still exists (legacy data
    // has no folderId at all).
    useEffect(() => {
        if (!folders.length) return;
        const validIds = new Set(folders.map((folder) => folder.id));
        if (!validIds.has(activeFolderId)) {
            setActiveFolderId(folders[0].id);
            return;
        }
        if (sounds.some((sound) => !sound.folderId || !validIds.has(sound.folderId))) {
            const fallbackId = validIds.has(DEFAULT_FOLDER_ID)
                ? DEFAULT_FOLDER_ID
                : folders[0].id;
            setSounds((prev) =>
                prev.map((sound) =>
                    !sound.folderId || !validIds.has(sound.folderId)
                        ? { ...sound, folderId: fallbackId }
                        : sound,
                ),
            );
        }
    }, [folders, activeFolderId, sounds]);

    useEffect(() => {
        if (
            selectedCategory !== "Tümü" &&
            !activeFolder.categories.includes(selectedCategory)
        ) {
            setSelectedCategory("Tümü");
        }
    }, [activeFolder, selectedCategory]);

    useEffect(() => {
        try {
            if (
                getPersistentItem(STORAGE_KEY_PLAYBACK_DEFAULT_V2) !== "1"
            ) {
                setPersistentItem(STORAGE_KEY_PLAYBACK_DEFAULT_V2, "1");
            }
        } catch {
            // ignore storage errors
        }
    }, []);

    useEffect(() => {
        try {
            setPersistentItem(
                STORAGE_KEY_CONFIG,
                JSON.stringify(routingConfig),
            );
        } catch (e) {
            console.warn("Routing config save error:", e);
        }
        audioEngine.setRoutingConfig(
            routingConfig.primaryDeviceId,
            routingConfig.secondaryDeviceId,
            routingConfig.dualOutputEnabled,
            routingConfig.masterVolume,
            routingConfig.muteMicOnPlay,
            routingConfig.monitorVolume,
        );
        audioEngine.setMicrophonePassThrough(
            routingConfig.micPassThrough,
            routingConfig.micDeviceId,
            routingConfig.micVolume,
        );
    }, [routingConfig]);

    useEffect(() => {
        if (!isElectron || !window.electronAPI?.onMainWindowVisibility) return;
        return window.electronAPI.onMainWindowVisibility((visible) => {
            if (!visible) return;
            audioEngine.setRoutingConfig(
                routingConfig.primaryDeviceId,
                routingConfig.secondaryDeviceId,
                routingConfig.dualOutputEnabled,
                routingConfig.masterVolume,
                routingConfig.muteMicOnPlay,
                routingConfig.monitorVolume,
            );
            void audioEngine.setMicrophonePassThrough(
                routingConfig.micPassThrough,
                routingConfig.micDeviceId,
                routingConfig.micVolume,
            );
        });
    }, [isElectron, routingConfig]);

    useEffect(() => {
        try {
            setPersistentItem(
                STORAGE_KEY_VOICE_CHANGER,
                JSON.stringify(voiceChangerConfig),
            );
        } catch (e) {
            console.warn("Voice changer save error:", e);
        }
        audioEngine.setVoiceChangerConfig(voiceChangerConfig);
    }, [voiceChangerConfig]);

    const detectAndSyncAudioDevices = useCallback(async () => {
        try {
            if (!navigator.mediaDevices?.enumerateDevices) return;
            const devices = await navigator.mediaDevices.enumerateDevices();

            const outputs = devices.filter((d) => d.kind === "audiooutput");
            const inputs = devices.filter((d) => d.kind === "audioinput");

            const isVirtualOrLoopback = (label: string) => {
                const l = label.toLowerCase();
                return (
                    l.includes("cable") ||
                    l.includes("voicemeeter") ||
                    l.includes("stereo mix") ||
                    l.includes("stereo karışımı") ||
                    l.includes("what u hear") ||
                    l.includes("wave out")
                );
            };

            const vbCable = outputs.find(
                (d) =>
                    d.label.trim() !== "" &&
                    (d.label.toLowerCase().includes("cable input") ||
                        d.label.toLowerCase().includes("vb-audio")),
            );

            const physicalMic =
                inputs.find(
                    (d) =>
                        d.label.trim() !== "" &&
                        d.deviceId !== "default" &&
                        d.deviceId !== "communications" &&
                        !isVirtualOrLoopback(d.label),
                ) ||
                inputs.find(
                    (d) =>
                        d.label.trim() !== "" &&
                        !isVirtualOrLoopback(d.label),
                );

            setRoutingConfig((prev) => {
                let changed = false;
                const next = { ...prev };

                const primaryExists = outputs.some(
                    (d) => d.deviceId === next.primaryDeviceId,
                );
                if (
                    (next.primaryDeviceId === "default" ||
                        !next.primaryDeviceId ||
                        (outputs.length > 0 && !primaryExists)) &&
                    vbCable
                ) {
                    next.primaryDeviceId = vbCable.deviceId;
                    next.primaryDeviceLabel = vbCable.label;
                    changed = true;
                }

                const currentMicObj = inputs.find(
                    (d) => d.deviceId === next.micDeviceId,
                );
                const currentMicIsBad =
                    (currentMicObj?.label &&
                        isVirtualOrLoopback(currentMicObj.label)) ||
                    (inputs.length > 0 &&
                        next.micDeviceId !== "default" &&
                        !currentMicObj);

                if (
                    (next.micDeviceId === "default" ||
                        !next.micDeviceId ||
                        currentMicIsBad) &&
                    physicalMic
                ) {
                    next.micDeviceId = physicalMic.deviceId;
                    next.micDeviceLabel = physicalMic.label;
                    changed = true;
                }

                return changed ? next : prev;
            });
        } catch (err) {
            console.warn("Initial audio device detection error:", err);
        }
    }, []);

    const handleEnableMicFromVoiceChanger = useCallback(async () => {
        const res = await audioEngine.setMicrophonePassThrough(
            true,
            routingConfig.micDeviceId,
            routingConfig.micVolume,
        );
        if (res.success) {
            setRoutingConfig((prev) => ({
                ...prev,
                micPassThrough: true,
            }));
            void detectAndSyncAudioDevices();
        }
        return res;
    }, [
        routingConfig.micDeviceId,
        routingConfig.micVolume,
        detectAndSyncAudioDevices,
    ]);

    const isVoiceChangerActive =
        voiceChangerConfig.enabled && voiceChangerConfig.wetMix > 0;

    // Background audio device scan + devicechange listener to auto-assign VB-CABLE and physical mic
    useEffect(() => {
        void detectAndSyncAudioDevices();
        const handleDeviceChange = () => {
            void detectAndSyncAudioDevices();
        };
        navigator.mediaDevices?.addEventListener?.(
            "devicechange",
            handleDeviceChange,
        );
        return () => {
            navigator.mediaDevices?.removeEventListener?.(
                "devicechange",
                handleDeviceChange,
            );
        };
    }, [detectAndSyncAudioDevices]);

    useEffect(() => {
        try {
            setPersistentItem(
                STORAGE_KEY_HOTKEY_FILTER,
                JSON.stringify(hotkeyFilterConfig),
            );
        } catch (e) {
            console.warn("Hotkey filter save error:", e);
        }
        if (isElectron && window.electronAPI?.setHotkeyFilterConfig) {
            void window.electronAPI.setHotkeyFilterConfig(hotkeyFilterConfig);
        }
    }, [hotkeyFilterConfig, isElectron]);

    useEffect(() => {
        try {
            setPersistentItem(
                STORAGE_KEY_AUTO_KEYS,
                JSON.stringify(autoKeysConfig),
            );
        } catch (e) {
            console.warn("Auto keys save error:", e);
        }
        if (isElectron && window.electronAPI?.setAutoKeysConfig) {
            void window.electronAPI.setAutoKeysConfig(autoKeysConfig);
        }
    }, [autoKeysConfig, isElectron]);


    useEffect(() => {
        if (!isElectron || !window.electronAPI?.onHotkeyFilterStatus) return;
        const unsub = window.electronAPI.onHotkeyFilterStatus((status) => {
            setElectronFilterStatus(status);
        });
        return () => unsub?.();
    }, [isElectron]);

    useEffect(() => {
        audioEngine.setPlaybackListener((playingIds) => {
            setActivePlayingIds(playingIds);
        });
        audioEngine.setPlaybackDetailListener((tracks) => {
            setActivePlaybackTracks(tracks);
        });

        const handleUserGesture = () => {
            audioEngine.resumeContexts();
        };
        const stopMicrophone = () => {
            void audioEngine.setMicrophonePassThrough(false);
        };
        window.addEventListener("click", handleUserGesture);
        window.addEventListener("keydown", handleUserGesture);
        window.addEventListener("focus", handleUserGesture);
        window.addEventListener("beforeunload", stopMicrophone);
        return () => {
            window.removeEventListener("click", handleUserGesture);
            window.removeEventListener("keydown", handleUserGesture);
            window.removeEventListener("focus", handleUserGesture);
            window.removeEventListener("beforeunload", stopMicrophone);
            stopMicrophone();
        };
    }, []);

    const handlePlaySound = useCallback(
        (sound: SoundItem, _byHotkey = false) => {
            audioEngine.playSound(
                sound,
                routingConfig.masterVolume,
                routingConfig.playbackMode === "cutoff",
                routingConfig.primaryDeviceId,
                routingConfig.secondaryDeviceId,
                routingConfig.dualOutputEnabled,
            );
        },
        [routingConfig],
    );

    const handleStopSound = useCallback((soundId: string) => {
        audioEngine.stopSound(soundId);
    }, []);

    const handleStopAll = useCallback(() => {
        audioEngine.stopAll();
        setActivePlayingIds([]);
    }, []);

    const handleStopAllHotkeyCaptureChange = useCallback(
        async (capturing: boolean) => {
            if (capturing && isElectron && window.electronAPI) {
                try {
                    const result = await window.electronAPI.registerHotkeys([]);
                    if (!result.success) {
                        throw new Error("Global kısayollar kaldırılamadı.");
                    }
                } catch (error) {
                    console.error(
                        "Kısayol kaydı başlatılamadı:",
                        error,
                    );
                    throw error;
                }
            }
            setIsCapturingStopHotkey(capturing);
        },
        [isElectron],
    );

    const showTriggeredToast = useCallback((key: string, label?: string) => {
        setLastTriggeredNotice({ key, label });
        if (triggerToastTimeoutRef.current) {
            clearTimeout(triggerToastTimeoutRef.current);
        }
        triggerToastTimeoutRef.current = window.setTimeout(() => {
            setLastTriggeredNotice(null);
        }, 1400);
    }, []);

    const handleSelectVoicePreset = useCallback(
        (preset: VoicePresetDefinition) => {
            setVoiceChangerConfig((prev) => ({
                ...prev,
                preset: preset.id,
                enabled: preset.id !== "natural",
                ...preset.params,
            }));
        },
        [],
    );

    const handleToggleVoiceEngine = useCallback(() => {
        setVoiceChangerConfig((prev) => {
            const nextEnabled = !prev.enabled;
            if (nextEnabled && prev.wetMix === 0) {
                const fallbackPreset =
                    VOICE_PRESETS.find((p) => p.id === "studio") ??
                    VOICE_PRESETS[1];
                if (prev.preset === "natural") {
                    return {
                        ...prev,
                        enabled: true,
                        preset: fallbackPreset.id,
                        ...fallbackPreset.params,
                    };
                }
                return {
                    ...prev,
                    enabled: true,
                    wetMix: 0.75,
                };
            }
            return {
                ...prev,
                enabled: nextEnabled,
            };
        });
    }, []);

    const handleTriggerByKey = useCallback(
        (keyString: string): boolean => {
            if (!keyString) return false;
            const cleanKey = normalizeHotkey(keyString);

            if (cleanKey === normalizeHotkey(routingConfig.stopAllHotkey)) {
                handleStopAll();
                showTriggeredToast(cleanKey, t("soundboard.stopAll"));
                return true;
            }

            if (
                voiceChangerConfig.toggleHotkey &&
                cleanKey === normalizeHotkey(voiceChangerConfig.toggleHotkey)
            ) {
                const nextEnabled = !voiceChangerConfig.enabled;
                handleToggleVoiceEngine();
                if (nextEnabled && !routingConfig.micPassThrough) {
                    void handleEnableMicFromVoiceChanger();
                }
                showTriggeredToast(
                    cleanKey,
                    nextEnabled
                        ? `${t("voiceChanger.title")} (${t("common.active")})`
                        : `${t("voiceChanger.title")} (${t("common.inactive")})`,
                );
                return true;
            }

            const matchedPresetEntry = Object.entries(
                voiceChangerConfig.presetHotkeys ?? {},
            ).find(
                ([, assignedKey]) =>
                    Boolean(assignedKey) &&
                    normalizeHotkey(assignedKey as string) === cleanKey,
            );

            if (matchedPresetEntry) {
                const matchedPresetId = matchedPresetEntry[0] as VoicePresetId;
                const matchedPreset = VOICE_PRESETS.find(
                    (p) => p.id === matchedPresetId,
                );
                if (matchedPreset) {
                    const presetName = t(`voicePresets.${matchedPreset.id}_name`) || matchedPreset.name;
                    if (matchedPreset.id === "natural") {
                        setVoiceChangerConfig((prev) => ({
                            ...prev,
                            preset: "natural",
                            enabled: false,
                            ...matchedPreset.params,
                        }));
                        showTriggeredToast(cleanKey, presetName);
                    } else if (
                        voiceChangerConfig.enabled &&
                        voiceChangerConfig.preset === matchedPreset.id
                    ) {
                        setVoiceChangerConfig((prev) => ({
                            ...prev,
                            enabled: false,
                        }));
                        showTriggeredToast(
                            cleanKey,
                            `${presetName} (${t("common.inactive")})`,
                        );
                    } else {
                        setVoiceChangerConfig((prev) => ({
                            ...prev,
                            preset: matchedPreset.id,
                            enabled: true,
                            ...matchedPreset.params,
                        }));
                        if (!routingConfig.micPassThrough) {
                            void handleEnableMicFromVoiceChanger();
                        }
                        showTriggeredToast(
                            cleanKey,
                            `${presetName} (${t("common.active")})`,
                        );
                    }
                    return true;
                }
            }

            // Only the selected folder's sounds answer to a hotkey, so the same
            // key can safely exist in multiple folders.
            const matchedSound = activeFolderSounds.find(
                (s) => s.hotkey.trim() !== "" && normalizeHotkey(s.hotkey) === cleanKey,
            );

            if (matchedSound) {
                showTriggeredToast(cleanKey, matchedSound.title);

                if (
                    activePlayingIds.includes(matchedSound.id) ||
                    audioEngine.isPlaying(matchedSound.id)
                ) {
                    handleStopSound(matchedSound.id);
                } else {
                    handlePlaySound(matchedSound, true);
                }
                return true;
            }

            return false;
        },
        [
            activeFolderSounds,
            activePlayingIds,
            handlePlaySound,
            handleStopSound,
            handleStopAll,
            routingConfig.stopAllHotkey,
            routingConfig.micPassThrough,
            voiceChangerConfig.toggleHotkey,
            voiceChangerConfig.presetHotkeys,
            voiceChangerConfig.enabled,
            voiceChangerConfig.preset,
            handleToggleVoiceEngine,
            handleEnableMicFromVoiceChanger,
            showTriggeredToast,
            t,
        ],
    );

    const isHotkeyPausedForModal =
        isCapturingStopHotkey ||
        editingHotkeyTarget !== null ||
        isSetupWizardOpen ||
        isTourActive;
    const isHotkeysGloballyPaused =
        hotkeyFilterConfig.manuallyPaused ||
        (isElectron && electronFilterStatus.paused);

    useEffect(() => {
        let unsubscribeElectron: (() => void) | undefined;
        if (isElectron && !isVbCableInstalled) return;

        if (isElectron && window.electronAPI && !isHotkeyPausedForModal) {
            const seenKeys = new Set<string>();
            const hotkeyList: Array<{ hotkey: string; id: string }> = [];

            const pushHotkey = (raw: string | undefined, id: string) => {
                if (!raw || raw.trim() === "") return;
                const clean = normalizeHotkey(raw);
                if (seenKeys.has(clean)) return;
                seenKeys.add(clean);
                hotkeyList.push({ hotkey: clean, id });
            };

            pushHotkey(routingConfig.stopAllHotkey, "stop-all");
            pushHotkey(voiceChangerConfig.toggleHotkey, "voice-toggle");
            VOICE_PRESETS.forEach((p) =>
                pushHotkey(
                    voiceChangerConfig.presetHotkeys?.[p.id],
                    `voice-preset:${p.id}`,
                ),
            );
            activeFolderSounds.forEach((s) => pushHotkey(s.hotkey, s.id));

            window.electronAPI.registerHotkeys(hotkeyList);

            unsubscribeElectron = window.electronAPI.onTriggerHotkey((key) => {
                if (isHotkeyPausedForModal || hotkeyFilterConfig.manuallyPaused) return;
                // The main process polls the focused control, so a global shortcut can
                // still arrive a moment after the user starts typing in Lir.
                if (
                    hotkeyFilterConfig.pauseInTextInputs &&
                    isTextEntryElement(document.activeElement)
                ) {
                    return;
                }
                handleTriggerByKey(key);
            });
        } else if (isElectron && window.electronAPI && isHotkeyPausedForModal) {
            void window.electronAPI.registerHotkeys([]);
        }

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.repeat) return;
            if (isHotkeyPausedForModal || isHotkeysGloballyPaused) return;
            if (
                hotkeyFilterConfig.pauseInTextInputs &&
                isTextEntryElement(e.target)
            ) {
                return;
            }

            const keyCombo = extractHotkeyFromKeyboardEvent(e);
            if (!keyCombo) return;
            if (handleTriggerByKey(keyCombo)) {
                e.preventDefault();
            }
        };

        window.addEventListener("keydown", handleKeyDown, true);
        return () => {
            if (unsubscribeElectron) unsubscribeElectron();
            window.removeEventListener("keydown", handleKeyDown, true);
        };
    }, [
        isElectron,
        isVbCableInstalled,
        activeFolderSounds,
        routingConfig.stopAllHotkey,
        voiceChangerConfig.toggleHotkey,
        voiceChangerConfig.presetHotkeys,
        isHotkeyPausedForModal,
        isHotkeysGloballyPaused,
        hotkeyFilterConfig.manuallyPaused,
        hotkeyFilterConfig.pauseInTextInputs,
        handleTriggerByKey,
    ]);

    const handleToggleFavorite = useCallback((soundId: string) => {
        setSounds((prev) =>
            prev.map((s) =>
                s.id === soundId ? { ...s, isFavorite: !s.isFavorite } : s,
            ),
        );
    }, []);

    const handleToggleLoop = useCallback((soundId: string) => {
        setSounds((prev) =>
            prev.map((s) => {
                if (s.id !== soundId) return s;
                const nextLoop = !s.loop;
                audioEngine.updateSoundLoop(soundId, nextLoop);
                return { ...s, loop: nextLoop };
            }),
        );
    }, []);

    const handleVolumeChange = useCallback((soundId: string, volume: number) => {
        const clamped = Math.max(0, Math.min(1.5, volume));
        audioEngine.updateSoundVolume(soundId, clamped);
        setSounds((prev) =>
            prev.map((s) => (s.id === soundId ? { ...s, volume: clamped } : s)),
        );
    }, []);

    // Real-time Host WebSocket bridge for Android LAN companion clients
    const remoteWsRef = useRef<WebSocket | null>(null);
    const [remoteMusic, setRemoteMusic] = useState<RemoteMusicState>(
        createEmptyRemoteMusicState,
    );
    const buildRemoteSnapshot = useCallback(() => {
        return {
            sounds: sounds.map((s) => ({
                id: s.id,
                title: s.title,
                category: s.category,
                hotkey: s.hotkey,
                duration: s.duration,
                volume: s.volume,
                isFavorite: s.isFavorite,
                loop: s.loop,
                addedAt: s.addedAt,
            })),
            activePlaying: activePlaybackTracks,
            routing: {
                masterVolume: routingConfig.masterVolume,
                playbackMode: routingConfig.playbackMode,
                primaryDeviceLabel: routingConfig.primaryDeviceLabel,
                dualOutputEnabled: routingConfig.dualOutputEnabled,
            },
            voiceChanger: {
                enabled: isVoiceChangerActive,
                preset: voiceChangerConfig.preset,
                presets: VOICE_PRESETS.map((p) => ({
                    id: p.id,
                    name: t(`voicePresets.${p.id}_name`) || p.name,
                    badge: t(`voicePresets.${p.id}_badge`) || p.badge,
                })),
            },
            music: remoteMusic,
            updatedAt: Date.now(),
        };
    }, [
        remoteMusic,
        sounds,
        activePlaybackTracks,
        routingConfig.masterVolume,
        routingConfig.playbackMode,
        routingConfig.primaryDeviceLabel,
        routingConfig.dualOutputEnabled,
        isVoiceChangerActive,
        voiceChangerConfig.preset,
        t,
    ]);

    const snapshotRef = useRef(buildRemoteSnapshot);
    snapshotRef.current = buildRemoteSnapshot;

    const addSoundRef = useRef<((sound: Omit<SoundItem, "id" | "addedAt">) => SoundItem) | null>(
        null,
    );

    const remoteActionsRef = useRef({
        handlePlaySound,
        handleStopSound,
        handleStopAll,
        handleToggleFavorite,
        handleToggleLoop,
        handleVolumeChange,
        handleToggleVoiceEngine,
        handleSelectVoicePreset,
        handleEnableMicFromVoiceChanger,
        setRoutingConfig,
        sounds,
        routingConfig,
        voiceChangerConfig,
        remoteMusic,
        setRemoteMusic,
        addSoundRef,
    });
    remoteActionsRef.current = {
        handlePlaySound,
        handleStopSound,
        handleStopAll,
        handleToggleFavorite,
        handleToggleLoop,
        handleVolumeChange,
        handleToggleVoiceEngine,
        handleSelectVoicePreset,
        handleEnableMicFromVoiceChanger,
        setRoutingConfig,
        sounds,
        routingConfig,
        voiceChangerConfig,
        remoteMusic,
        setRemoteMusic,
        addSoundRef,
    };

    const relayWsRef = useRef<WebSocket | null>(null);
    const relayConfigRef = useRef(relayBridgeConfig);
    relayConfigRef.current = relayBridgeConfig;

    useEffect(() => {
        try {
            setPersistentItem(
                STORAGE_KEY_RELAY_BRIDGE,
                JSON.stringify(relayBridgeConfig),
            );
        } catch {
            // ignore storage errors
        }
    }, [relayBridgeConfig]);

    const executeRemoteCommand = useCallback((msg: Record<string, unknown>) => {
        const action = String(msg.action || "");
        const actions = remoteActionsRef.current;

        if (action === "sound:play" && typeof msg.soundId === "string") {
            const sound = actions.sounds.find((s) => s.id === msg.soundId);
            if (sound) actions.handlePlaySound(sound);
        } else if (action === "sound:stop" && typeof msg.soundId === "string") {
            actions.handleStopSound(msg.soundId);
        } else if (action === "sound:stopAll") {
            actions.handleStopAll();
        } else if (action === "sound:toggleFavorite" && typeof msg.soundId === "string") {
            actions.handleToggleFavorite(msg.soundId);
        } else if (action === "sound:toggleLoop" && typeof msg.soundId === "string") {
            actions.handleToggleLoop(msg.soundId);
        } else if (
            action === "sound:volume" &&
            typeof msg.soundId === "string" &&
            typeof msg.volume === "number"
        ) {
            actions.handleVolumeChange(msg.soundId, msg.volume);
        } else if (action === "music:search") {
            const requestId = typeof msg.requestId === "string" ? msg.requestId : "";
            const provider = normalizeRemoteMusicProvider(msg.provider);
            const query = typeof msg.query === "string" ? msg.query.slice(0, 120) : "";
            actions.setRemoteMusic({
                requestId,
                provider,
                query,
                status: "searching",
                error: "",
                results: [],
                addedTitle: "",
                updatedAt: Date.now(),
            });
            void searchRemoteMusic(provider, query)
                .then((results) => {
                    actions.setRemoteMusic((prev) =>
                        prev.requestId === requestId
                            ? {
                                  ...prev,
                                  status: "ready",
                                  results,
                                  error: "",
                                  updatedAt: Date.now(),
                              }
                            : prev,
                    );
                })
                .catch((err: unknown) => {
                    actions.setRemoteMusic((prev) =>
                        prev.requestId === requestId
                            ? {
                                  ...prev,
                                  status: "error",
                                  results: [],
                                  error: describeRemoteMusicError(provider, err),
                                  updatedAt: Date.now(),
                              }
                            : prev,
                    );
                });
        } else if (action === "music:add") {
            const key = typeof msg.key === "string" ? msg.key : "";
            const target = actions.remoteMusic.results.find((item) => item.key === key);
            if (!target) {
                actions.setRemoteMusic((prev) => ({
                    ...prev,
                    status: "error",
                    error: "Seçilen parça listede bulunamadı. Lütfen yeniden arayın.",
                    updatedAt: Date.now(),
                }));
            } else {
                const title =
                    target.provider === "spotify" && target.subtitle
                        ? `${target.subtitle} - ${target.title}`
                        : target.title;
                actions.setRemoteMusic((prev) => ({
                    ...prev,
                    status: "adding",
                    error: "",
                    updatedAt: Date.now(),
                }));
                void (async () => {
                    const matched = await matchAndFetchYouTubeAudio({
                        trackName: target.title,
                        artistName: target.subtitle,
                        durationSec: target.durationSec,
                        videoId: target.videoId || undefined,
                    });
                    const decoded = await audioEngine.decodeDataUrlToBuffer(
                        matched.audioUrl,
                    );
                    const duration =
                        decoded?.duration ||
                        matched.track.durationSec ||
                        target.durationSec ||
                        30;
                    actions.addSoundRef.current?.({
                        title,
                        hotkey: "",
                        duration,
                        category: "Müzik",
                        volume: 0.9,
                        isFavorite: false,
                        loop: false,
                        playMode: "overlap",
                        dataUrl: matched.audioUrl,
                    });
                    actions.setRemoteMusic((prev) => ({
                        ...prev,
                        status: "ready",
                        error: "",
                        addedTitle: title,
                        updatedAt: Date.now(),
                    }));
                })().catch((err: unknown) => {
                    actions.setRemoteMusic((prev) => ({
                        ...prev,
                        status: "error",
                        error:
                            err instanceof Error
                                ? err.message
                                : "Parça ses panosuna eklenemedi.",
                        updatedAt: Date.now(),
                    }));
                });
            }
        } else if (action === "master:volume" && typeof msg.volume === "number") {
            const vol = Math.max(0, Math.min(1.5, msg.volume));
            actions.setRoutingConfig((prev) => ({
                ...prev,
                masterVolume: vol,
            }));
        } else if (action === "voice:toggle") {
            const nextOn = !actions.voiceChangerConfig.enabled;
            actions.handleToggleVoiceEngine();
            if (nextOn && !actions.routingConfig.micPassThrough) {
                void actions.handleEnableMicFromVoiceChanger();
            }
        } else if (action === "voice:preset" && typeof msg.presetId === "string") {
            const preset = VOICE_PRESETS.find((p) => p.id === msg.presetId);
            if (preset) {
                actions.handleSelectVoicePreset(preset);
                if (preset.id !== "natural" && !actions.routingConfig.micPassThrough) {
                    void actions.handleEnableMicFromVoiceChanger();
                }
            }
        }
    }, []);

    useEffect(() => {
        if (typeof window === "undefined") return;
        const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        const host = window.location.host;
        if (!host || window.location.protocol === "file:") return;

        let disposed = false;
        let reconnectTimer: number | null = null;
        let hostSecret = "";

        const loadHostSecret = async () => {
            if (!window.electronAPI?.isElectron) return;
            try {
                const res = await fetch("/api/remote/host-secret");
                if (!res.ok) return;
                const data = (await res.json()) as { secret?: string };
                hostSecret = data.secret || "";
            } catch {
                // ignore; dev sunucusunda gerekmez
            }
        };

        const connect = () => {
            if (disposed) return;
            try {
                const secretQuery = hostSecret
                    ? `&secret=${encodeURIComponent(hostSecret)}`
                    : "";
                const ws = new WebSocket(
                    `${protocol}//${host}/ws/remote?role=host${secretQuery}`,
                );
                remoteWsRef.current = ws;

                ws.onopen = () => {
                    if (disposed) {
                        ws.close();
                        return;
                    }
                    setRemoteHostConnected(true);
                    ws.send(
                        JSON.stringify({
                            type: "host:sync",
                            snapshot: snapshotRef.current(),
                        }),
                    );
                };

                ws.onmessage = (event) => {
                    try {
                        const msg = JSON.parse(String(event.data)) as Record<string, unknown>;
                        if (msg.type === "host:clients" && Array.isArray(msg.connectedClients)) {
                            setRemoteClients(msg.connectedClients as RemoteConnectedClient[]);
                            return;
                        }
                        if (msg.type !== "remote:command") return;
                        executeRemoteCommand(msg);
                    } catch {
                        // ignore invalid remote payload
                    }
                };

                ws.onclose = () => {
                    setRemoteHostConnected(false);
                    if (remoteWsRef.current === ws) {
                        remoteWsRef.current = null;
                    }
                    if (!disposed) {
                        reconnectTimer = window.setTimeout(connect, 3500);
                    }
                };

                ws.onerror = () => {
                    // handled via onclose
                };
            } catch {
                if (!disposed) {
                    reconnectTimer = window.setTimeout(connect, 5000);
                }
            }
        };

        void loadHostSecret().finally(() => {
            if (!disposed) connect();
        });
        return () => {
            disposed = true;
            if (reconnectTimer) window.clearTimeout(reconnectTimer);
            try {
                remoteWsRef.current?.close();
            } catch {
                // ignore
            }
            remoteWsRef.current = null;
        };
    }, [executeRemoteCommand]);

    // Outbound Cloud/Domain Bridge: supports BOTH Vercel Serverless WebRTC (/api/webrtc/signal)
    // AND optional Node WSS Relay (/ws/relay). Works everywhere including Electron file://
    const rtcPeersRef = useRef<
        Map<
            string,
            {
                pc: RTCPeerConnection;
                dc: RTCDataChannel | null;
                name: string;
                connectedAt: number;
            }
        >
    >(new Map());
    const pairedRtcTokensRef = useRef<Set<string>>(new Set());
    const [wsRelayClients, setWsRelayClients] = useState<RemoteConnectedClient[]>([]);
    const [rtcClients, setRtcClients] = useState<RemoteConnectedClient[]>([]);
    const [wsRelayStatus, setWsRelayStatus] = useState<RelayBridgeConnectionState>("disabled");
    const [rtcSignalStatus, setRtcSignalStatus] = useState<RelayBridgeConnectionState>("disabled");

    useEffect(() => {
        if (!relayBridgeConfig.enabled) {
            setRelayBridgeStatus("disabled");
            setRelayClients([]);
            return;
        }
        if (wsRelayStatus === "connected" || rtcSignalStatus === "connected") {
            setRelayBridgeStatus("connected");
        } else if (wsRelayStatus === "connecting" || rtcSignalStatus === "connecting") {
            setRelayBridgeStatus("connecting");
        } else {
            setRelayBridgeStatus("error");
        }
        setRelayClients([...rtcClients, ...wsRelayClients]);
    }, [relayBridgeConfig.enabled, wsRelayStatus, rtcSignalStatus, rtcClients, wsRelayClients]);

    // Clear paired WebRTC tokens if PIN or roomCode changes
    useEffect(() => {
        pairedRtcTokensRef.current.clear();
    }, [relayBridgeConfig.pin, relayBridgeConfig.roomCode]);

    // 1) WebRTC Host Signaling (works 100% serverless on Vercel + Upstash/KV)
    useEffect(() => {
        if (typeof window === "undefined") return;
        if (!relayBridgeConfig.enabled || typeof RTCPeerConnection === "undefined") {
            for (const entry of rtcPeersRef.current.values()) {
                try {
                    entry.dc?.close();
                    entry.pc.close();
                } catch {
                    // ignore
                }
            }
            rtcPeersRef.current.clear();
            setRtcClients([]);
            setRtcSignalStatus("disabled");
            return;
        }

        let signalEndpoint = "";
        try {
            const raw = relayBridgeConfig.relayUrl.trim() || DEFAULT_RELAY_URL;
            const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
            const parsed = new URL(normalized);
            signalEndpoint = `${parsed.origin}/api/webrtc/signal`;
        } catch {
            setRtcSignalStatus("error");
            return;
        }

        // Yoklama aralıkları Upstash kotasını (ayda 500K komut) koruyacak
        // şekilde seçilir: boştayken 12 sn'de bir tek komut, yeni bir teklif
        // geldikten sonra 30 sn boyunca 3 sn'de bir.
        const HOST_POLL_FAST_MS = 3000;
        const HOST_POLL_IDLE_MS = 12000;
        const HOST_FAST_WINDOW_MS = 30000;
        const HOST_ROOM_REFRESH_MS = 45000;
        let lastRoomRefreshAt = 0;
        let fastUntil = 0;

        let disposed = false;
        let pollTimer: number | null = null;
        setRtcSignalStatus("connecting");

        const refreshRtcClientsList = () => {
            const list: RemoteConnectedClient[] = [];
            for (const [id, entry] of rtcPeersRef.current.entries()) {
                if (entry.dc && entry.dc.readyState === "open") {
                    list.push({
                        id,
                        name: entry.name,
                        ip: "WebRTC P2P",
                        connectedAt: entry.connectedAt,
                    });
                }
            }
            setRtcClients(list);
        };

        const handleIncomingOffer = async (offer: {
            sessionId: string;
            deviceName?: string;
            pin?: string;
            pairToken?: string;
            sdp: RTCSessionDescriptionInit;
        }) => {
            const cfg = relayConfigRef.current;
            const hasValidToken =
                typeof offer.pairToken === "string" &&
                pairedRtcTokensRef.current.has(offer.pairToken);
            const hasValidPin = (offer.pin || "").trim() === cfg.pin;

            if (cfg.requirePin && !hasValidToken && !hasValidPin) {
                await fetch(signalEndpoint, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        action: "host-answer",
                        roomCode: cfg.roomCode,
                        hostSecret: cfg.hostSecret,
                        sessionId: offer.sessionId,
                        status: "rejected",
                        reason: "Geçersiz eşleştirme PIN kodu.",
                    }),
                }).catch(() => {});
                return;
            }

            const existing = rtcPeersRef.current.get(offer.sessionId);
            if (existing) {
                try {
                    existing.dc?.close();
                    existing.pc.close();
                } catch {
                    // ignore
                }
                rtcPeersRef.current.delete(offer.sessionId);
            }

            const pc = new RTCPeerConnection({
                iceServers: [
                    { urls: "stun:stun.l.google.com:19302" },
                    { urls: "stun:stun1.l.google.com:19302" },
                ],
            });

            const entry = {
                pc,
                dc: null as RTCDataChannel | null,
                name: offer.deviceName?.trim().slice(0, 48) || "Android Web Kumanda",
                connectedAt: Date.now(),
            };
            rtcPeersRef.current.set(offer.sessionId, entry);

            const cleanupPeer = () => {
                const cur = rtcPeersRef.current.get(offer.sessionId);
                if (cur && cur.pc === pc) {
                    rtcPeersRef.current.delete(offer.sessionId);
                    refreshRtcClientsList();
                }
                try {
                    pc.close();
                } catch {
                    // ignore
                }
            };

            pc.onconnectionstatechange = () => {
                if (
                    pc.connectionState === "failed" ||
                    pc.connectionState === "closed" ||
                    pc.connectionState === "disconnected"
                ) {
                    cleanupPeer();
                }
            };

            pc.ondatachannel = (event) => {
                const dc = event.channel;
                entry.dc = dc;

                dc.onopen = () => {
                    const pairToken = generateHostSecret();
                    pairedRtcTokensRef.current.add(pairToken);
                    const currentCfg = relayConfigRef.current;
                    try {
                        dc.send(JSON.stringify({ type: "auth:paired", pairToken }));
                        dc.send(
                            JSON.stringify({
                                type: "state:init",
                                roomCode: currentCfg.roomCode,
                                deviceId: `lir-${currentCfg.roomCode}`,
                                deviceName: currentCfg.deviceName || "Lir Masaüstü",
                                hostConnected: true,
                                ...snapshotRef.current(),
                            }),
                        );
                    } catch {
                        // ignore send errors
                    }
                    refreshRtcClientsList();
                };

                dc.onmessage = (msgEvent) => {
                    try {
                        const msg = JSON.parse(String(msgEvent.data)) as Record<string, unknown>;
                        const msgType = typeof msg.type === "string" ? msg.type : "";
                        if (msgType === "ping") {
                            dc.send(JSON.stringify({ type: "pong", ts: Date.now() }));
                            return;
                        }
                        if (msgType === "state:request") {
                            const currentCfg = relayConfigRef.current;
                            dc.send(
                                JSON.stringify({
                                    type: "state:init",
                                    roomCode: currentCfg.roomCode,
                                    deviceId: `lir-${currentCfg.roomCode}`,
                                    deviceName: currentCfg.deviceName || "Lir Masaüstü",
                                    hostConnected: true,
                                    ...snapshotRef.current(),
                                }),
                            );
                            return;
                        }
                        const action = typeof msg.action === "string" ? msg.action : msgType;
                        if (action) {
                            executeRemoteCommand({ ...msg, action });
                        }
                    } catch {
                        // ignore invalid datachannel payloads
                    }
                };

                dc.onclose = cleanupPeer;
            };

            try {
                await pc.setRemoteDescription(offer.sdp);
                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);

                await new Promise<void>((resolve) => {
                    if (pc.iceGatheringState === "complete") {
                        resolve();
                        return;
                    }
                    const timeout = window.setTimeout(resolve, 1400);
                    const onState = () => {
                        if (pc.iceGatheringState === "complete") {
                            window.clearTimeout(timeout);
                            pc.removeEventListener("icegatheringstatechange", onState);
                            resolve();
                        }
                    };
                    pc.addEventListener("icegatheringstatechange", onState);
                });

                await fetch(signalEndpoint, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        action: "host-answer",
                        roomCode: cfg.roomCode,
                        hostSecret: cfg.hostSecret,
                        sessionId: offer.sessionId,
                        status: "ok",
                        sdp: pc.localDescription,
                    }),
                });
            } catch {
                cleanupPeer();
            }
        };

        const pollSignal = async () => {
            if (disposed) return;
            const cfg = relayConfigRef.current;
            const refreshRoom = Date.now() - lastRoomRefreshAt >= HOST_ROOM_REFRESH_MS;
            try {
                const res = await fetch(signalEndpoint, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        action: "host-poll",
                        roomCode: cfg.roomCode,
                        hostSecret: cfg.hostSecret,
                        deviceId: `lir-${cfg.roomCode}`,
                        deviceName: cfg.deviceName || "Lir Masaüstü",
                        requirePin: cfg.requirePin,
                        soundCount: remoteActionsRef.current.sounds.length,
                        refresh: refreshRoom,
                    }),
                });
                if (!res.ok) {
                    if (!disposed) setRtcSignalStatus("error");
                } else {
                    if (refreshRoom) lastRoomRefreshAt = Date.now();
                    if (!disposed) setRtcSignalStatus("connected");
                    const data = (await res.json()) as {
                        offers?: Array<{
                            sessionId: string;
                            deviceName?: string;
                            pin?: string;
                            pairToken?: string;
                            sdp: RTCSessionDescriptionInit;
                        }>;
                    };
                    if (Array.isArray(data.offers) && data.offers.length > 0) {
                        fastUntil = Date.now() + HOST_FAST_WINDOW_MS;
                        for (const offer of data.offers) {
                            void handleIncomingOffer(offer);
                        }
                    }
                }
            } catch {
                if (!disposed) setRtcSignalStatus("error");
            } finally {
                if (!disposed) {
                    const delay = Date.now() < fastUntil ? HOST_POLL_FAST_MS : HOST_POLL_IDLE_MS;
                    pollTimer = window.setTimeout(() => void pollSignal(), delay);
                }
            }
        };

        void pollSignal();

        return () => {
            disposed = true;
            if (pollTimer) window.clearTimeout(pollTimer);
            for (const entry of rtcPeersRef.current.values()) {
                try {
                    entry.dc?.close();
                    entry.pc.close();
                } catch {
                    // ignore
                }
            }
            rtcPeersRef.current.clear();
            setRtcClients([]);
        };
    }, [
        relayBridgeConfig.enabled,
        relayBridgeConfig.relayUrl,
        relayBridgeConfig.roomCode,
        relayBridgeConfig.hostSecret,
        executeRemoteCommand,
    ]);

    // 2) Optional WSS Relay (active when relayUrl hosts a persistent Node relay server)
    useEffect(() => {
        if (typeof window === "undefined") return;
        if (!relayBridgeConfig.enabled) {
            relayWsRef.current?.close();
            relayWsRef.current = null;
            setWsRelayStatus("disabled");
            setWsRelayClients([]);
            return;
        }

        let wsUrl = "";
        let healthUrl = "";
        try {
            const raw = relayBridgeConfig.relayUrl.trim() || DEFAULT_RELAY_URL;
            const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
            const parsed = new URL(normalized);
            const wsProto = parsed.protocol === "https:" ? "wss:" : "ws:";
            const params = new URLSearchParams({
                role: "host",
                room: relayBridgeConfig.roomCode,
                secret: relayBridgeConfig.hostSecret,
                deviceId: `lir-${relayBridgeConfig.roomCode}`,
                deviceName: relayBridgeConfig.deviceName || "Lir Masaüstü",
            });
            wsUrl = `${wsProto}//${parsed.host}/ws/relay?${params.toString()}`;
            healthUrl = `${parsed.origin}/api/relay/health`;
        } catch {
            setWsRelayStatus("error");
            return;
        }

        let disposed = false;
        let reconnectTimer: number | null = null;

        const connectRelay = async () => {
            if (disposed) return;
            setWsRelayStatus("connecting");

            // Avoid spurious WebSocket handshake errors on Vercel static/serverless deployments
            try {
                const probe = await fetch(healthUrl);
                const data = probe.ok ? ((await probe.json().catch(() => null)) as { ok?: boolean } | null) : null;
                if (!data?.ok) {
                    if (!disposed) setWsRelayStatus("disabled");
                    return;
                }
            } catch {
                if (!disposed) setWsRelayStatus("disabled");
                return;
            }

            if (disposed) return;

            try {
                const ws = new WebSocket(wsUrl);
                relayWsRef.current = ws;

                ws.onopen = () => {
                    if (disposed) {
                        ws.close();
                        return;
                    }
                    setWsRelayStatus("connected");
                    const cfg = relayConfigRef.current;
                    ws.send(
                        JSON.stringify({
                            type: "host:config",
                            deviceId: `lir-${cfg.roomCode}`,
                            deviceName: cfg.deviceName || "Lir Masaüstü",
                            requirePin: cfg.requirePin,
                            pin: cfg.pin,
                        }),
                    );
                    ws.send(
                        JSON.stringify({
                            type: "host:sync",
                            snapshot: snapshotRef.current(),
                        }),
                    );
                };

                ws.onmessage = (event) => {
                    try {
                        const msg = JSON.parse(String(event.data)) as Record<string, unknown>;
                        if (msg.type === "ping") {
                            if (ws.readyState === WebSocket.OPEN) {
                                ws.send(JSON.stringify({ type: "pong", ts: Date.now() }));
                            }
                            return;
                        }
                        if (msg.type === "host:clients" && Array.isArray(msg.connectedClients)) {
                            setWsRelayClients(msg.connectedClients as RemoteConnectedClient[]);
                            return;
                        }
                        if (msg.type === "remote:command") {
                            executeRemoteCommand(msg);
                        }
                    } catch {
                        // ignore invalid relay frames
                    }
                };

                ws.onclose = () => {
                    if (relayWsRef.current === ws) {
                        relayWsRef.current = null;
                    }
                    if (!disposed) {
                        setWsRelayStatus("error");
                        reconnectTimer = window.setTimeout(() => void connectRelay(), 8000);
                    }
                };

                ws.onerror = () => {
                    if (!disposed) {
                        setWsRelayStatus("error");
                    }
                };
            } catch {
                if (!disposed) {
                    setWsRelayStatus("error");
                    reconnectTimer = window.setTimeout(() => void connectRelay(), 10000);
                }
            }
        };

        void connectRelay();
        return () => {
            disposed = true;
            if (reconnectTimer) window.clearTimeout(reconnectTimer);
            try {
                relayWsRef.current?.close();
            } catch {
                // ignore
            }
            relayWsRef.current = null;
        };
    }, [
        relayBridgeConfig.enabled,
        relayBridgeConfig.relayUrl,
        relayBridgeConfig.roomCode,
        relayBridgeConfig.hostSecret,
        executeRemoteCommand,
    ]);

    useEffect(() => {
        const relayWs = relayWsRef.current;
        if (relayWs && relayWs.readyState === WebSocket.OPEN) {
            relayWs.send(
                JSON.stringify({
                    type: "host:config",
                    deviceId: `lir-${relayBridgeConfig.roomCode}`,
                    deviceName: relayBridgeConfig.deviceName || "Lir Masaüstü",
                    requirePin: relayBridgeConfig.requirePin,
                    pin: relayBridgeConfig.pin,
                }),
            );
        }
    }, [
        relayBridgeConfig.deviceName,
        relayBridgeConfig.requirePin,
        relayBridgeConfig.pin,
        relayBridgeConfig.roomCode,
    ]);

    useEffect(() => {
        const snapshot = buildRemoteSnapshot();
        const payload = JSON.stringify({
            type: "host:sync",
            snapshot,
        });
        const ws = remoteWsRef.current;
        if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(payload);
        }
        const relayWs = relayWsRef.current;
        if (relayWs && relayWs.readyState === WebSocket.OPEN) {
            relayWs.send(payload);
        }
        const rtcPayload = JSON.stringify({
            type: "state:update",
            roomCode: relayBridgeConfig.roomCode,
            deviceId: `lir-${relayBridgeConfig.roomCode}`,
            deviceName: relayBridgeConfig.deviceName || "Lir Masaüstü",
            hostConnected: true,
            ...snapshot,
        });
        for (const entry of rtcPeersRef.current.values()) {
            if (entry.dc && entry.dc.readyState === "open") {
                try {
                    entry.dc.send(rtcPayload);
                } catch {
                    // ignore closed channel
                }
            }
        }
    }, [buildRemoteSnapshot, relayBridgeConfig.roomCode, relayBridgeConfig.deviceName]);

    const handleSelectFolder = useCallback((folderId: string) => {
        setActiveFolderId(folderId);
        setSelectedCategory("Tümü");
    }, []);

    const handleCreateFolder = useCallback(
        (name: string) => {
            const trimmed = name.trim();
            if (!trimmed) return;
            const folder: SoundFolder = {
                id: `folder-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name: trimmed,
                categories: [...DEFAULT_SOUND_CATEGORIES],
                createdAt: Date.now(),
            };
            setFolders((prev) => [...prev, folder]);
            setActiveFolderId(folder.id);
            setSelectedCategory("Tümü");
            setShowOnlyFavorites(false);
        },
        [],
    );

    const handleRenameFolder = useCallback((folderId: string, name: string) => {
        const trimmed = name.trim();
        if (!trimmed) return;
        setFolders((prev) =>
            prev.map((folder) =>
                folder.id === folderId ? { ...folder, name: trimmed } : folder,
            ),
        );
    }, []);

    const handleDeleteFolder = useCallback(
        (folderId: string) => {
            const remaining = folders.filter((folder) => folder.id !== folderId);
            if (remaining.length === 0) return;
            const fallback = remaining[0];
            // Sounds are never deleted with the folder; they move to the first folder.
            setSounds((prev) =>
                prev.map((sound) =>
                    sound.folderId === folderId
                        ? { ...sound, folderId: fallback.id }
                        : sound,
                ),
            );
            setFolders(remaining);
            setActiveFolderId((prev) => (prev === folderId ? fallback.id : prev));
            setSelectedCategory("Tümü");
        },
        [folders],
    );

    const handleAddCategory = useCallback(
        (name: string) => {
            const trimmed = name.trim();
            if (!trimmed) return;
            setFolders((prev) =>
                prev.map((folder) => {
                    if (folder.id !== activeFolder.id) return folder;
                    const exists = folder.categories.some(
                        (category) => category.toLowerCase() === trimmed.toLowerCase(),
                    );
                    return exists
                        ? folder
                        : { ...folder, categories: [...folder.categories, trimmed] };
                }),
            );
        },
        [activeFolder.id],
    );

    const handleRemoveCategory = useCallback(
        (category: string) => {
            if (activeFolderSounds.some((sound) => sound.category === category)) return;
            setFolders((prev) =>
                prev.map((folder) =>
                    folder.id === activeFolder.id
                        ? {
                              ...folder,
                              categories: folder.categories.filter(
                                  (item) => item !== category,
                              ),
                          }
                        : folder,
                ),
            );
            setSelectedCategory((prev) => (prev === category ? "Tümü" : prev));
        },
        [activeFolder.id, activeFolderSounds],
    );

    const commitNewCategory = useCallback(() => {
        const name = categoryDraft.trim();
        if (name) handleAddCategory(name);
        setCategoryDraft("");
        setIsAddingCategory(false);
    }, [categoryDraft, handleAddCategory]);

    const handleDeleteSound = (soundId: string) => {
        audioEngine.stopSound(soundId);
        setSounds((prev) => prev.filter((s) => s.id !== soundId));
    };

    const handleSaveHotkey = (target: HotkeyTarget, newHotkey: string) => {
        const cleanNew = normalizeHotkey(newHotkey);

        // Only de-duplicate inside the target sound's folder: the same key may be
        // reused in other folders, where it targets that folder's own sound.
        const targetFolderId =
            target.kind === "sound"
                ? sounds.find((s) => s.id === target.id)?.folderId ?? activeFolder.id
                : activeFolder.id;
        setSounds((prev) =>
            prev.map((s) => {
                if (target.kind === "sound" && s.id === target.id) {
                    return { ...s, hotkey: cleanNew };
                }
                // Voice engine / stop-all bindings are global, so they keep
                // clearing across every folder; sound bindings stay folder-scoped.
                const inScope =
                    target.kind !== "sound" || s.folderId === targetFolderId;
                if (
                    cleanNew &&
                    inScope &&
                    normalizeHotkey(s.hotkey) === cleanNew
                ) {
                    return { ...s, hotkey: "" };
                }
                return s;
            }),
        );

        setVoiceChangerConfig((prev) => {
            const nextPresetHotkeys: Partial<Record<VoicePresetId, string>> = {
                ...(prev.presetHotkeys ?? {}),
            };
            let nextToggle = prev.toggleHotkey ?? "";

            if (cleanNew) {
                for (const key of Object.keys(nextPresetHotkeys) as VoicePresetId[]) {
                    const existing = nextPresetHotkeys[key];
                    if (existing && normalizeHotkey(existing) === cleanNew) {
                        delete nextPresetHotkeys[key];
                    }
                }
                if (nextToggle && normalizeHotkey(nextToggle) === cleanNew) {
                    nextToggle = "";
                }
            }

            if (target.kind === "voice-preset") {
                if (cleanNew) {
                    nextPresetHotkeys[target.presetId] = cleanNew;
                } else {
                    delete nextPresetHotkeys[target.presetId];
                }
            } else if (target.kind === "voice-toggle") {
                nextToggle = cleanNew;
            }

            return {
                ...prev,
                presetHotkeys: nextPresetHotkeys,
                toggleHotkey: nextToggle,
            };
        });
    };

    const existingBindings = useMemo<ExistingHotkeyBinding[]>(() => {
        const list: ExistingHotkeyBinding[] = [];
        activeFolderSounds.forEach((s) => {
            if (s.hotkey.trim()) {
                list.push({
                    targetKey: `sound:${s.id}`,
                    label: s.title,
                    hotkey: s.hotkey,
                });
            }
        });
        VOICE_PRESETS.forEach((p) => {
            const hk = voiceChangerConfig.presetHotkeys?.[p.id];
            if (hk && hk.trim()) {
                list.push({
                    targetKey: `voice-preset:${p.id}`,
                    label: `Ses Efekti: ${p.name}`,
                    hotkey: hk,
                });
            }
        });
        if (voiceChangerConfig.toggleHotkey?.trim()) {
            list.push({
                targetKey: "voice-toggle",
                label: t("hotkeys.engineToggleTitle"),
                hotkey: voiceChangerConfig.toggleHotkey,
            });
        }
        if (routingConfig.stopAllHotkey?.trim()) {
            list.push({
                targetKey: "stop-all",
                label: t("settings.stopAllHotkeyTitle"),
                hotkey: routingConfig.stopAllHotkey,
            });
        }
        return list;
    }, [activeFolderSounds, voiceChangerConfig, routingConfig.stopAllHotkey]);

    const handleAddSound = (
        newSoundData: Omit<SoundItem, "id" | "addedAt">,
    ): SoundItem => {
        const targetFolder =
            folders.find((folder) => folder.id === newSoundData.folderId) ??
            folders.find((folder) => folder.id === activeFolderId) ??
            folders[0];
        if (
            targetFolder &&
            newSoundData.category &&
            !targetFolder.categories.includes(newSoundData.category)
        ) {
            const folderId = targetFolder.id;
            const category = newSoundData.category;
            setFolders((prev) =>
                prev.map((folder) =>
                    folder.id === folderId
                        ? { ...folder, categories: [...folder.categories, category] }
                        : folder,
                ),
            );
        }
        const draft: SoundItem = {
            ...newSoundData,
            folderId: targetFolder?.id ?? newSoundData.folderId,
            id: `snd-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
            addedAt: Date.now(),
        };
        const newSound = offloadSoundItem(draft).sound;
        setSounds((prev) => [newSound, ...prev]);
        return newSound;
    };
    addSoundRef.current = handleAddSound;

    const handlePlayRoomSound = useCallback(
        (entry: RoomSoundEntry, resolvedDataUrl?: string, roomId?: string) => {
            const tempSound: SoundItem = {
                id: `room-${roomId || "x"}-${entry.id}`,
                title: entry.title,
                category: (entry.category as SoundCategory) || "Özel",
                hotkey: "",
                duration: entry.duration || 1,
                volume: 1,
                isFavorite: false,
                loop: false,
                playMode:
                    routingConfig.playbackMode === "cutoff"
                        ? "restart"
                        : "overlap",
                addedAt: entry.createdAtMs || Date.now(),
                dataUrl: resolvedDataUrl || entry.remoteUrl,
                synthPreset: entry.synthPreset,
                trimStart: entry.trimStart,
                trimEnd: entry.trimEnd,
            };
            handlePlaySound(tempSound, false);
        },
        [handlePlaySound, routingConfig.playbackMode],
    );

    const handleImportRoomSoundToBoard = (
        entry: RoomSoundEntry,
        resolvedDataUrl?: string,
    ) => {
        handleAddSound({
            title: entry.title,
            category: (entry.category as SoundCategory) || "Özel",
            hotkey: "",
            duration: entry.duration || 1,
            volume: 1,
            isFavorite: false,
            loop: false,
            playMode: "restart",
            folderId: activeFolder.id,
            dataUrl: resolvedDataUrl || entry.remoteUrl,
            synthPreset: entry.synthPreset,
            trimStart: entry.trimStart,
            trimEnd: entry.trimEnd,
        });
    };

    const handleUpdateSoundTrim = useCallback(
        (
            soundId: string,
            trimStart: number,
            trimEnd: number,
            nextTitle?: string,
            segments?: SoundSegment[],
        ) => {
            audioEngine.stopSound(soundId);
            const hasMulti = Boolean(segments && segments.length > 0);
            const clipDuration = hasMulti
                ? Math.max(
                      0.05,
                      Math.round(
                          segments!.reduce(
                              (sum, seg) => sum + Math.max(0.05, seg.end - seg.start),
                              0,
                          ) * 1000,
                      ) / 1000,
                  )
                : Math.max(
                      0.05,
                      Math.round((trimEnd - trimStart) * 1000) / 1000,
                  );
            setSounds((prev) =>
                prev.map((s) =>
                    s.id === soundId
                        ? {
                              ...s,
                              title: nextTitle?.trim() ? nextTitle.trim() : s.title,
                              trimStart: hasMulti ? undefined : trimStart,
                              trimEnd: hasMulti ? undefined : trimEnd,
                              segments: hasMulti ? segments : undefined,
                              duration: clipDuration,
                          }
                        : s,
                ),
            );
        },
        [],
    );

    const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);

    const handleResetToDefaults = () => {
        setIsResetConfirmOpen(true);
    };

    const handleConfirmReset = () => {
        audioEngine.stopAll();
        const targetFolder = folders.find((folder) => folder.id === DEFAULT_FOLDER_ID) ?? activeFolder;
        const missingCategories = DEFAULT_SOUND_CATEGORIES.filter(
            (category) => !targetFolder.categories.includes(category),
        );
        if (missingCategories.length > 0) {
            setFolders((prev) =>
                prev.map((folder) =>
                    folder.id === targetFolder.id
                        ? {
                              ...folder,
                              categories: [...folder.categories, ...missingCategories],
                          }
                        : folder,
                ),
            );
        }
        setSounds([]);
        setIsResetConfirmOpen(false);
    };

    const handleOpenElectronFilePicker = async () => {
        if (window.electronAPI) {
            const files = await window.electronAPI.openFileDialog();
            if (files && files.length > 0) {
                files.forEach((f, i) => {
                    handleAddSound({
                        title: f.name,
                        hotkey: `F${(activeFolderSounds.length + i + 1) % 12 || 12}`,
                        duration: 2.0,
                        category: "Özel" as SoundCategory,
                        folderId: activeFolder.id,
                        volume: 1.0,
                        isFavorite: false,
                        loop: false,
                        playMode: "overlap" as const,
                        dataUrl: f.fileUrl,
                    });
                });
                setIsAddModalOpen(false);
            }
        }
    };

    const filteredSounds = useMemo(() => {
        return activeFolderSounds.filter((s) => {
            if (showOnlyFavorites && !s.isFavorite) {
                return false;
            }
            if (selectedCategory !== "Tümü" && s.category !== selectedCategory) {
                return false;
            }
            if (searchQuery.trim()) {
                const query = searchQuery.toLowerCase();
                const matchTitle = s.title.toLowerCase().includes(query);
                const matchHotkey = s.hotkey.toLowerCase().includes(query);
                const matchCategory = s.category.toLowerCase().includes(query);
                if (!matchTitle && !matchHotkey && !matchCategory) return false;
            }
            return true;
        });
    }, [activeFolderSounds, showOnlyFavorites, selectedCategory, searchQuery]);

    const favoriteCount = useMemo(
        () => activeFolderSounds.filter((s) => s.isFavorite).length,
        [activeFolderSounds],
    );

    return (
        <MotionConfig reducedMotion="user">
            <div
                className="relative flex h-screen w-screen overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)] font-sans select-none antialiased"
                data-background-image={appearance.backgroundImage ? "true" : undefined}
                style={{
                    "--card-transparency": `${appearance.cardTransparency}%`,
                    backgroundColor: appearance.backgroundImage
                        ? "transparent"
                        : "var(--bg-canvas)",
                } as React.CSSProperties}
            >
            {appearance.backgroundImage && (
                <div
                    className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
                    aria-hidden="true"
                >
                    <div
                        className="absolute inset-0 scale-[1.04] bg-cover bg-center"
                        style={{
                            backgroundImage: `url("${appearance.backgroundImage}")`,
                            filter:
                                appearance.backgroundBlur > 0
                                    ? `blur(${appearance.backgroundBlur}px)`
                                    : undefined,
                        }}
                    />
                    <div className="absolute inset-0 bg-black/45" />
                </div>
            )}

            {/* Sidebar */}
            <Sidebar
                currentTab={currentTab}
                onTabChange={(tab) => {
                    setRequestedSettingsTab(null);
                    setCurrentTab(tab);
                }}
                soundCount={sounds.length}
                activePlayingCount={activePlayingIds.length}
                isVoiceChangerActive={isVoiceChangerActive}
                backgroundImageEnabled={Boolean(appearance.backgroundImage)}
                transparency={appearance.sidebarTransparency}
                uiStyle={uiStyle}
                forceExpanded={isTourActive && tourSidebarExpanded}
            />

            {/* Floating Top Header (full-window width in Gama & Win11 so Dynamic Island stays dead-center) */}
            {uiStyle !== "win10" && (
                <Header
                    searchQuery={searchQuery}
                    onSearchChange={setSearchQuery}
                    onAddNewSound={() => setIsAddModalOpen(true)}
                    onStopAll={handleStopAll}
                    routingConfig={routingConfig}
                    onRoutingConfigChange={setRoutingConfig}
                    activePlayingCount={activePlayingIds.length}
                    sounds={sounds}
                    activeTracks={activePlaybackTracks}
                    onStopSound={handleStopSound}
                    onToggleLoop={handleToggleLoop}
                    backgroundImageEnabled={Boolean(appearance.backgroundImage)}
                    transparency={appearance.headerTransparency}
                    uiStyle={uiStyle}
                />
            )}

            {/* Main View Area */}
            <div
                className="relative z-10 flex-1 flex flex-col min-w-0 overflow-hidden bg-[var(--bg-canvas)]"
                style={{
                    backgroundColor: appearance.backgroundImage
                        ? "transparent"
                        : "var(--bg-canvas)",
                }}
            >
                {/* Docked Top Header (Win10) */}
                {uiStyle === "win10" && (
                    <Header
                        searchQuery={searchQuery}
                        onSearchChange={setSearchQuery}
                        onAddNewSound={() => setIsAddModalOpen(true)}
                        onStopAll={handleStopAll}
                        routingConfig={routingConfig}
                        onRoutingConfigChange={setRoutingConfig}
                        activePlayingCount={activePlayingIds.length}
                        sounds={sounds}
                        activeTracks={activePlaybackTracks}
                        onStopSound={handleStopSound}
                        onToggleLoop={handleToggleLoop}
                        backgroundImageEnabled={Boolean(appearance.backgroundImage)}
                        transparency={appearance.headerTransparency}
                        uiStyle={uiStyle}
                    />
                )}

                {/* Content Wrapper: content + folder drawer column (the drawer never overlays content) */}
                <div className="relative flex-1 min-h-0 flex">
                    {/* Scrollable Content (passes transparently behind floating Header in Gama & Win11).
                        Left gutter is provided by the sidebar column (12px) and the right gutter by the
                        drawer column, so content-to-chrome gaps stay identical on both sides. */}
                    <main
                        className={`flex-1 min-w-0 overflow-y-auto flex flex-col gap-8 pb-20 ${
                            uiStyle === "win10" ? "pl-5" : "pl-0"
                        } ${
                            currentTab === "soundboard" ? "pr-0" : "pr-4 sm:pr-6"
                        } ${
                            uiStyle === "win10" ? "pt-5" : "pt-[76px]"
                        }`}
                    >
                    <AnimatePresence mode="wait">
                        <motion.div
                            key={currentTab}
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -8 }}
                            transition={{
                                duration: 0.2,
                                ease: [0.22, 1, 0.36, 1],
                            }}
                            className="flex-1 flex flex-col w-full"
                        >
                            {currentTab === "soundboard" && (
                                <div className="flex-1 flex flex-col gap-5 w-full">
                                    {/* Soundboard Page Header */}
                                    <div
                                        data-tour="soundboard-controls"
                                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                                    >
                                        <div className="flex items-center gap-3.5">
                                            <div className="w-11 h-11 ui-inner bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                                                <Volume2 className="w-5 h-5" />
                                            </div>
                                            <div>
                                                <h1 className="text-lg font-bold text-[var(--text-primary)] tracking-tight">
                                                    {t("nav.soundboard")}
                                                </h1>
                                                <p className="text-xs sm:text-[13px] text-[var(--text-secondary)] mt-0.5">
                                                    {t("soundboard.subtitle")}
                                                </p>
                                            </div>
                                        </div>

                                        {/* Right Segmented Pill Switcher + Reset */}
                                        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
                                            <div className="flex items-center gap-1 p-1 ui-control bg-[var(--bg-island)] border border-[var(--border-subtle)]">
                                                <button
                                                    type="button"
                                                    onClick={() => setShowOnlyFavorites(false)}
                                                    className={`relative flex items-center gap-2 px-3.5 py-1.5 ui-control text-xs font-semibold transition-colors cursor-pointer ${
                                                        !showOnlyFavorites
                                                            ? ""
                                                            : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                                    }`}
                                                    style={
                                                        !showOnlyFavorites
                                                            ? { color: "var(--btn-primary-text)" }
                                                            : undefined
                                                    }
                                                >
                                                    {!showOnlyFavorites && (
                                                        <motion.span
                                                            layoutId="soundboardFilterPill"
                                                            transition={{
                                                                type: "spring",
                                                                stiffness: 480,
                                                                damping: 34,
                                                            }}
                                                            className="absolute inset-0 ui-control"
                                                            style={{
                                                                backgroundColor: "var(--btn-primary-bg)",
                                                            }}
                                                        />
                                                    )}
                                                    <span className="relative z-10">{t('common.all')}</span>
                                                    <span
                                                        className={`relative z-10 px-1.5 py-0.2 ui-control text-[11px] font-mono ${
                                                            !showOnlyFavorites
                                                                ? "bg-black/20 text-[var(--btn-primary-text)]"
                                                                : "bg-[var(--bg-inner)] text-[var(--text-muted)]"
                                                        }`}
                                                    >
                                                        {activeFolderSounds.length}
                                                    </span>
                                                </button>

                                                <button
                                                    type="button"
                                                    onClick={() => setShowOnlyFavorites(true)}
                                                    className={`relative flex items-center gap-1.5 px-3.5 py-1.5 ui-control text-xs font-semibold transition-colors cursor-pointer ${
                                                        showOnlyFavorites
                                                            ? ""
                                                            : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                                    }`}
                                                    style={
                                                        showOnlyFavorites
                                                            ? { color: "var(--btn-primary-text)" }
                                                            : undefined
                                                    }
                                                >
                                                    {showOnlyFavorites && (
                                                        <motion.span
                                                            layoutId="soundboardFilterPill"
                                                            transition={{
                                                                type: "spring",
                                                                stiffness: 480,
                                                                damping: 34,
                                                            }}
                                                            className="absolute inset-0 ui-control"
                                                            style={{
                                                                backgroundColor: "var(--btn-primary-bg)",
                                                            }}
                                                        />
                                                    )}
                                                    <Heart
                                                        className={`relative z-10 w-3.5 h-3.5 ${showOnlyFavorites ? "fill-current" : ""}`}
                                                    />
                                                    <span className="relative z-10">{t('soundboard.favorites')}</span>
                                                    <span
                                                        className={`relative z-10 px-1.5 py-0.2 ui-control text-[11px] font-mono ${
                                                            showOnlyFavorites
                                                                ? "bg-black/20 text-[var(--btn-primary-text)]"
                                                                : "bg-[var(--bg-inner)] text-[var(--text-muted)]"
                                                        }`}
                                                    >
                                                        {favoriteCount}
                                                    </span>
                                                </button>
                                            </div>

                                            <motion.button
                                                type="button"
                                                whileHover={{ rotate: -25 }}
                                                whileTap={{ scale: 0.9, rotate: -90 }}
                                                transition={{
                                                    type: "spring",
                                                    stiffness: 420,
                                                    damping: 26,
                                                }}
                                                onClick={handleResetToDefaults}
                                                title={t('soundboard.resetModalTitle')}
                                                className="p-2.5 ui-control bg-[var(--bg-island)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                                            >
                                                <RotateCcw className="w-4 h-4" />
                                            </motion.button>
                                        </div>
                                    </div>

                                    {/* Announcement Carousel (Koru Store / Lir Mobile) */}
                                    <KoruBanner />

                                    {/* Category Filter Pills */}
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {(["Tümü", ...activeFolder.categories] as string[]).map(
                                            (category) => {
                                                const isActive = selectedCategory === category;
                                                const categorySoundCount =
                                                    category === "Tümü"
                                                        ? activeFolderSounds.length
                                                        : activeFolderSounds.filter(
                                                              (sound) =>
                                                                  sound.category === category,
                                                          ).length;
                                                return (
                                                    <div
                                                        key={category}
                                                        className="relative group/cat"
                                                    >
                                                <motion.button
                                                    type="button"
                                                    whileHover={{ y: -1 }}
                                                    whileTap={{ scale: 0.95 }}
                                                    onClick={() => setSelectedCategory(category)}
                                                    className={`relative px-3.5 py-1.5 ui-control text-xs font-medium border transition-colors cursor-pointer ${
                                                        isActive
                                                            ? "border-[var(--accent-border)] text-[var(--accent-text)] font-semibold"
                                                            : "bg-[var(--bg-card)] border-[var(--border-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-hover)]"
                                                    }`}
                                                >
                                                    {isActive && (
                                                        <motion.span
                                                            layoutId="categoryFilterPill"
                                                            transition={{
                                                                type: "spring",
                                                                stiffness: 480,
                                                                damping: 34,
                                                            }}
                                                            className="absolute inset-0 ui-control bg-[var(--accent-subtle)]"
                                                        />
                                                    )}
                                                    <span className="relative z-10">
                                                        {getCategoryLabel(t, category)}
                                                    </span>
                                                </motion.button>
                                                {category !== "Tümü" && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleRemoveCategory(category)}
                                                        disabled={categorySoundCount > 0}
                                                        title={
                                                            categorySoundCount > 0
                                                                ? t("soundboard.categoryHasSounds")
                                                                : t("soundboard.removeCategory")
                                                        }
                                                        aria-label={t("soundboard.removeCategory")}
                                                        className={`absolute -top-1.5 -right-1.5 z-20 flex h-4 w-4 items-center justify-center rounded-full border opacity-0 transition-all group-hover/cat:opacity-100 focus-visible:opacity-100 ${
                                                            categorySoundCount > 0
                                                                ? "cursor-not-allowed border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-muted)]"
                                                                : "cursor-pointer border-[var(--border-card)] bg-[var(--bg-island)] text-[var(--text-secondary)] hover:border-rose-500/60 hover:text-rose-400"
                                                        }`}
                                                    >
                                                        <X className="w-2.5 h-2.5" />
                                                    </button>
                                                )}
                                                    </div>
                                                );
                                            },
                                        )}

                                        <AnimatePresence initial={false} mode="popLayout">
                                            {isAddingCategory ? (
                                                <motion.div
                                                    key="category-create-input"
                                                    layout
                                                    initial={{ opacity: 0, scale: 0.9, y: 4 }}
                                                    animate={{ opacity: 1, scale: 1, y: 0 }}
                                                    exit={{ opacity: 0, scale: 0.9 }}
                                                    transition={{
                                                        type: "spring",
                                                        stiffness: 420,
                                                        damping: 30,
                                                    }}
                                                    className="flex items-center gap-1.5 px-3 py-1.5 ui-control border border-dashed border-[var(--accent-border)] bg-[var(--bg-inner)]"
                                                >
                                                    <input
                                                        autoFocus
                                                        value={categoryDraft}
                                                        onChange={(event) =>
                                                            setCategoryDraft(event.target.value)
                                                        }
                                                        onKeyDown={(event) => {
                                                            if (event.key === "Enter") {
                                                                commitNewCategory();
                                                            } else if (event.key === "Escape") {
                                                                setIsAddingCategory(false);
                                                                setCategoryDraft("");
                                                            }
                                                        }}
                                                        onBlur={commitNewCategory}
                                                        placeholder={t(
                                                            "soundboard.categoryNamePlaceholder",
                                                        )}
                                                        className="w-28 bg-transparent text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none"
                                                    />
                                                </motion.div>
                                            ) : (
                                                <motion.button
                                                    key="category-create-button"
                                                    layout
                                                    type="button"
                                                    whileHover={{ y: -1 }}
                                                    whileTap={{ scale: 0.95 }}
                                                    onClick={() => setIsAddingCategory(true)}
                                                    className="flex items-center gap-1 px-3 py-1.5 ui-control border border-dashed border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-border)] hover:text-[var(--accent-text)] cursor-pointer"
                                                >
                                                    <Plus className="w-3 h-3" />
                                                    <span>{t("soundboard.addCategory")}</span>
                                                </motion.button>
                                            )}
                                        </AnimatePresence>
                                    </div>

                                    {/* Sound Cards Grid */}
                                    {filteredSounds.length > 0 ? (
                                        <motion.div
                                            layout
                                            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3.5 [&>*]:min-w-0"
                                        >
                                            <AnimatePresence mode="popLayout">
                                                {filteredSounds.map((sound) => (
                                                    <SoundCard
                                                        key={sound.id}
                                                        sound={sound}
                                                        isPlaying={activePlayingIds.includes(
                                                            sound.id,
                                                        )}
                                                        playbackTrack={activePlaybackTracks.find(
                                                            (track) => track.soundId === sound.id,
                                                        )}
                                                        onPlay={handlePlaySound}
                                                        onStop={handleStopSound}
                                                        onToggleFavorite={
                                                            handleToggleFavorite
                                                        }
                                                        onToggleLoop={handleToggleLoop}
                                                        onVolumeChange={handleVolumeChange}
                                                        onDelete={handleDeleteSound}
                                                        onOpenHotkeyModal={(sound) =>
                                                            setEditingHotkeyTarget({
                                                                kind: "sound",
                                                                id: sound.id,
                                                                title: sound.title,
                                                                hotkey: sound.hotkey,
                                                            })
                                                        }
                                                        onOpenInMaker={(sound) => {
                                                            setMakerInitialSoundId(sound.id);
                                                            setCurrentTab("maker");
                                                        }}
                                                    />
                                                ))}
                                            </AnimatePresence>
                                        </motion.div>
                                    ) : (
                                        <motion.div
                                            initial={{ opacity: 0, scale: 0.97 }}
                                            animate={{ opacity: 1, scale: 1 }}
                                            transition={{ duration: 0.2 }}
                                            className="app-card ui-card flex-1 flex flex-col items-center justify-center p-12 text-center border border-[var(--border-card)] my-4"
                                        >
                                            <div className="w-12 h-12 ui-inner bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-center mb-3 text-[var(--accent-text)]">
                                                <Music className="w-6 h-6" />
                                            </div>
                                            <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-1">
                                                {t('soundboard.noSearchResultsTitle')}
                                            </h3>
                                            <p className="text-xs text-[var(--text-secondary)] max-w-xs mb-4">
                                                {searchQuery
                                                    ? t('soundboard.noSearchResultsSubtitle', { query: searchQuery })
                                                    : t('soundboard.noSoundsSubtitle')}
                                            </p>
                                            <motion.button
                                                type="button"
                                                whileHover={{ scale: 1.03 }}
                                                whileTap={{ scale: 0.95 }}
                                                onClick={() => setIsAddModalOpen(true)}
                                                className="btn-accent flex items-center gap-1.5 px-4 py-2 ui-control text-xs font-semibold transition-colors cursor-pointer"
                                            >
                                                <Plus className="w-4 h-4" />
                                                <span>{t('header.addNewSound')}</span>
                                            </motion.button>
                                        </motion.div>
                                    )}
                                </div>
                            )}

                            {currentTab === "voice" && (
                                <VoiceChangerView
                                    config={voiceChangerConfig}
                                    onChange={setVoiceChangerConfig}
                                    micPassThrough={routingConfig.micPassThrough}
                                    onEnableMicPassThrough={
                                        handleEnableMicFromVoiceChanger
                                    }
                                    routingConfig={routingConfig}
                                    onEditPresetHotkey={(preset) =>
                                        setEditingHotkeyTarget({
                                            kind: "voice-preset",
                                            presetId: preset.id,
                                            title: t("hotkeys.presetTargetTitle", {
                                                name:
                                                    t(`voicePresets.${preset.id}_name`) ||
                                                    preset.name,
                                            }),
                                            hotkey:
                                                voiceChangerConfig.presetHotkeys?.[
                                                    preset.id
                                                ] || "",
                                        })
                                    }
                                    onEditToggleHotkey={() =>
                                        setEditingHotkeyTarget({
                                            kind: "voice-toggle",
                                            title: t("hotkeys.engineToggleTitle"),
                                            hotkey:
                                                voiceChangerConfig.toggleHotkey ||
                                                "",
                                        })
                                    }
                                />
                            )}

                            {currentTab === "hotkeys" && (
                                <HotkeysView
                                    sounds={activeFolderSounds}
                                    folderName={activeFolder.name}
                                    voiceChangerConfig={voiceChangerConfig}
                                    stopAllHotkey={routingConfig.stopAllHotkey}
                                    onOpenHotkeyModal={(sound) =>
                                        setEditingHotkeyTarget({
                                            kind: "sound",
                                            id: sound.id,
                                            title: sound.title,
                                            hotkey: sound.hotkey,
                                        })
                                    }
                                    onOpenVoicePresetHotkeyModal={(preset) =>
                                        setEditingHotkeyTarget({
                                            kind: "voice-preset",
                                            presetId: preset.id,
                                            title: t("hotkeys.presetTargetTitle", {
                                                name:
                                                    t(`voicePresets.${preset.id}_name`) ||
                                                    preset.name,
                                            }),
                                            hotkey:
                                                voiceChangerConfig.presetHotkeys?.[
                                                    preset.id
                                                ] || "",
                                        })
                                    }
                                    onOpenVoiceToggleHotkeyModal={() =>
                                        setEditingHotkeyTarget({
                                            kind: "voice-toggle",
                                            title: t("hotkeys.engineToggleTitle"),
                                            hotkey:
                                                voiceChangerConfig.toggleHotkey ||
                                                "",
                                        })
                                    }
                                    onActivateVoicePreset={
                                        handleSelectVoicePreset
                                    }
                                    onToggleVoiceEngine={handleToggleVoiceEngine}
                                    onPlaySound={handlePlaySound}
                                    hotkeyManuallyPaused={hotkeyFilterConfig.manuallyPaused}
                                    hotkeyFilterStatus={electronFilterStatus}
                                    onTogglePauseHotkeys={() =>
                                        setHotkeyFilterConfig((prev) => ({
                                            ...prev,
                                            manuallyPaused: !prev.manuallyPaused,
                                        }))
                                    }
                                    onOpenSettingsFilter={() => {
                                        setRequestedSettingsTab(null);
                                        setCurrentTab("settings");
                                    }}
                                    isElectron={isElectron}
                                />
                            )}

                            {currentTab === "translator" && <SubtitleTranslatorView />}

                            {currentTab === "recorder" && (
                                <RecorderView
                                    onAddRecordedSound={handleAddSound}
                                    routingConfig={routingConfig}
                                    voiceChangerConfig={voiceChangerConfig}
                                    onOpenVoiceChanger={() => setCurrentTab("voice")}
                                />
                            )}

                            {currentTab === "maker" && (
                                <LirMakerView
                                    sounds={sounds}
                                    initialSoundId={makerInitialSoundId}
                                    isElectron={isElectron}
                                    onAddCutToBoard={handleAddSound}
                                    onUpdateSoundTrim={handleUpdateSoundTrim}
                                    onGoToSoundboard={() => setCurrentTab("soundboard")}
                                />
                            )}

                            {currentTab === "spotify" && (
                                <SpotifyMusicView
                                    sounds={sounds}
                                    activePlayingIds={activePlayingIds}
                                    isVirtualCableOutput={
                                        routingConfig.primaryDeviceLabel
                                            .toLowerCase()
                                            .includes("cable") ||
                                        routingConfig.primaryDeviceLabel
                                            .toLowerCase()
                                            .includes("voicemeeter") ||
                                        routingConfig.primaryDeviceLabel
                                            .toLowerCase()
                                            .includes("virtual")
                                    }
                                    onAddSound={handleAddSound}
                                    onPlaySound={handlePlaySound}
                                    onStopSound={handleStopSound}
                                    onGoToSoundboard={() => setCurrentTab("soundboard")}
                                    onOpenRouting={() => {
                                        setRequestedSettingsTab("audio");
                                        setCurrentTab("settings");
                                    }}
                                    onOpenInMaker={(sound) => {
                                        setMakerInitialSoundId(sound.id);
                                        setCurrentTab("maker");
                                    }}
                                />
                            )}

                            {currentTab === "rooms" && (
                                <FirebaseErrorBoundary>
                                    <RoomsView
                                        authUser={authUser}
                                        authLoading={authLoading}
                                        sounds={sounds}
                                        activePlayingIds={activePlayingIds}
                                        onPlayRoomSound={handlePlayRoomSound}
                                        onStopRoomSound={handleStopSound}
                                        onImportRoomSoundToBoard={handleImportRoomSoundToBoard}
                                    />
                                </FirebaseErrorBoundary>
                            )}

                            {currentTab === "settings" && (
                                <div className="flex-1 flex flex-col gap-8">
                                    <SettingsView
                                        routingConfig={routingConfig}
                                        onRoutingConfigChange={setRoutingConfig}
                                        onResetToDefaults={handleResetToDefaults}
                                        onStopAllHotkeyCaptureChange={
                                            handleStopAllHotkeyCaptureChange
                                        }
                                        isElectron={isElectron}
                                        discordStatus={discordStatus}
                                        onReconnectDiscord={async () => {
                                            if (!routingConfig.discordRpcEnabled) return;
                                            await window.electronAPI?.reconnectDiscordRPC?.();
                                        }}
                                        theme={theme}
                                        systemPrefersDark={systemPrefersDark}
                                        onThemeChange={setTheme}
                                        accentColor={accentColor}
                                        onAccentColorChange={setAccentColor}
                                        uiStyle={uiStyle}
                                        onUiStyleChange={setUiStyle}
                                        appearance={appearance}
                                        onAppearanceChange={handleAppearanceChange}
                                        hotkeyFilterConfig={hotkeyFilterConfig}
                                        onHotkeyFilterConfigChange={setHotkeyFilterConfig}
                                        autoKeysConfig={autoKeysConfig}
                                        onAutoKeysConfigChange={setAutoKeysConfig}
                                        hotkeyFilterStatus={electronFilterStatus}
                                        remoteHostConnected={remoteHostConnected}
                                        remoteClients={remoteClients}
                                        relayBridgeConfig={relayBridgeConfig}
                                        onRelayBridgeConfigChange={setRelayBridgeConfig}
                                        relayBridgeStatus={relayBridgeStatus}
                                        relayClients={relayClients}
                                        onOpenSetupWizard={handleOpenSetupWizard}
                                        onStartTour={handleStartTour}
                                        onOpenWhatsNew={() => setIsWhatsNewOpen(true)}
                                        forcedSettingsTab={
                                            isTourActive
                                                ? tourSettingsTab
                                                : requestedSettingsTab
                                        }
                                    />
                                    <Footer />
                                </div>
                            )}

                            {currentTab === "guide" && <GuideView />}
                        </motion.div>
                    </AnimatePresence>
                    </main>

                    {currentTab === "soundboard" && (
                        <FolderDrawer
                            folders={folders}
                            activeFolderId={activeFolder.id}
                            counts={folderCounts}
                            onSelect={handleSelectFolder}
                            onCreate={handleCreateFolder}
                            onRename={handleRenameFolder}
                            onDelete={handleDeleteFolder}
                            floatingHeader={uiStyle !== "win10"}
                            forceExpanded={isTourActive && tourFolderExpanded}
                        />
                    )}

                    {/* Floating Hotkey Indicator */}
                    <AnimatePresence>
                        {lastTriggeredNotice && (
                            <motion.div
                                initial={{
                                    opacity: 0,
                                    y: 16,
                                    scale: 0.92,
                                }}
                                animate={{
                                    opacity: 1,
                                    y: 0,
                                    scale: 1,
                                }}
                                exit={{
                                    opacity: 0,
                                    y: 10,
                                    scale: 0.94,
                                }}
                                transition={{
                                    type: "spring",
                                    stiffness: 420,
                                    damping: 32,
                                }}
                                className="absolute bottom-[72px] right-4 sm:right-6 z-40 flex items-center gap-2 px-3.5 py-2 ui-control bg-[var(--bg-island)] backdrop-blur-xl border border-[var(--accent-border)] text-[var(--text-primary)] font-mono text-xs pointer-events-none"
                            >
                                <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />
                                <span className="text-[var(--text-secondary)]">
                                    {t("recorder.hotkeyLabel")}
                                </span>
                                <strong className="text-[var(--accent-text)] font-semibold">
                                    {lastTriggeredNotice.key}
                                </strong>
                                {lastTriggeredNotice.label && (
                                    <span className="text-[var(--text-primary)] font-sans font-medium">
                                        · {lastTriggeredNotice.label}
                                    </span>
                                )}
                            </motion.div>
                        )}
                    </AnimatePresence>

                    {/* Bottom-Right Floating Utility Island */}
                    <div className="pointer-events-none absolute bottom-3 right-4 sm:right-6 z-50">
                        <BottomUtilityBar
                            currentTab={currentTab}
                            onTabChange={setCurrentTab}
                            hotkeyManuallyPaused={hotkeyFilterConfig.manuallyPaused}
                            hotkeyFilterStatus={electronFilterStatus}
                            onTogglePauseHotkeys={() =>
                                setHotkeyFilterConfig((prev) => ({
                                    ...prev,
                                    manuallyPaused: !prev.manuallyPaused,
                                }))
                            }
                            backgroundImageEnabled={Boolean(appearance.backgroundImage)}
                            transparency={appearance.headerTransparency}
                            uiStyle={uiStyle}
                        />
                    </div>
                </div>
            </div>

            {/* Modals */}
            <AnimatePresence>
                {editingHotkeyTarget && (
                    <HotkeyModal
                        key={
                            editingHotkeyTarget.kind === "sound"
                                ? editingHotkeyTarget.id
                                : editingHotkeyTarget.kind === "voice-preset"
                                  ? editingHotkeyTarget.presetId
                                  : "voice-toggle"
                        }
                        target={editingHotkeyTarget}
                        existingBindings={existingBindings}
                        onClose={() => setEditingHotkeyTarget(null)}
                        onSaveHotkey={handleSaveHotkey}
                    />
                )}
            </AnimatePresence>

            <AnimatePresence>
                {isAddModalOpen && (
                    <AddSoundModal
                        onClose={() => setIsAddModalOpen(false)}
                        onAddSound={handleAddSound}
                        isElectron={isElectron}
                        onOpenElectronFilePicker={handleOpenElectronFilePicker}
                        existingSoundCount={activeFolderSounds.length}
                        categoryOptions={activeFolder.categories}
                        folderId={activeFolder.id}
                    />
                )}
            </AnimatePresence>

            <AnimatePresence>
                {isResetConfirmOpen && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.16 }}
                        className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm"
                        style={{ backgroundColor: "var(--modal-backdrop)" }}
                    >
                        <motion.div
                            initial={{ opacity: 0, scale: 0.94, y: 12 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: 8 }}
                            transition={{
                                type: "spring",
                                stiffness: 420,
                                damping: 30,
                            }}
                            className="w-full max-w-sm bg-[var(--bg-modal)] border border-[var(--border-card)] ui-modal p-6 flex flex-col gap-4"
                        >
                            <div className="flex items-center gap-2.5 text-rose-400">
                                <RotateCcw className="w-4 h-4" />
                                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                                    {t("soundboard.resetModalTitle")}
                                </h3>
                            </div>
                            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                                {t("soundboard.resetModalDesc")}
                            </p>
                            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
                                <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.95 }}
                                    onClick={() => setIsResetConfirmOpen(false)}
                                    className="px-4 py-1.5 ui-control text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                                >
                                    {t("soundboard.resetModalCancel")}
                                </motion.button>
                                <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.95 }}
                                    onClick={handleConfirmReset}
                                    className="px-4 py-1.5 ui-control bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-semibold transition-colors cursor-pointer"
                                >
                                    {t("soundboard.resetModalConfirm")}
                                </motion.button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Non-dismissible VB-CABLE Audio Driver Startup Gate (Desktop/Electron only) */}
            <AnimatePresence>
                {isElectron && !isVbCableInstalled && (
                    <VbCableGuardOverlay
                        isElectron={isElectron}
                        onStatusChange={setIsVbCableInstalled}
                    />
                )}
            </AnimatePresence>

            {/* First-Launch Sequential Setup Wizard */}
            <AnimatePresence>
                {isSetupWizardOpen && (!isElectron || isVbCableInstalled) && (
                    <SetupWizard
                        isOpen={isSetupWizardOpen}
                        routingConfig={routingConfig}
                        onRoutingConfigChange={setRoutingConfig}
                        isElectron={isElectron}
                        onComplete={handleCompleteSetupWizard}
                        onSkip={handleSkipSetupWizard}
                    />
                )}
            </AnimatePresence>

            <WhatsNewModal
                open={isWhatsNewOpen && !isSetupWizardOpen && !isTourActive}
                version={whatsNewVersion}
                onClose={closeWhatsNew}
            />

            {/* Step-by-Step Animated Spotlight Tutorial */}
            <SpotlightTour
                isOpen={
                    isTourActive &&
                    !isSetupWizardOpen &&
                    (!isElectron || isVbCableInstalled)
                }
                currentStepIndex={tourStepIndex}
                onStepChange={setTourStepIndex}
                onClose={handleCloseTour}
                onNavigateTab={setCurrentTab}
                onSetSidebarExpanded={setTourSidebarExpanded}
                onSetFolderExpanded={setTourFolderExpanded}
                onSetSettingsTab={setTourSettingsTab}
            />
        </div>
        </MotionConfig>
    );
}
