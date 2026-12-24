import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
    AlertCircle,
    ArrowLeft,
    AudioLines,
    Check,
    Copy,
    Crown,
    Download,
    Edit3,
    Globe,
    KeyRound,
    Lock,
    LogOut,
    Music,
    MessageCircle,
    Pencil,
    Play,
    Plus,
    Radio,
    RefreshCw,
    Search,
    Send,
    Shield,
    ShieldCheck,
    Square,
    Trash2,
    Upload,
    UserMinus,
    UserPlus,
    Users,
    Volume2,
    X,
} from "lucide-react";
import {
    FriendEntry,
    FriendRequest,
    JoinedRoomRef,
    Room,
    RoomChatMessage,
    RoomDirectoryEntry,
    RoomMember,
    RoomPermissionKey,
    RoomPermissions,
    RoomRole,
    RoomSoundEntry,
    RoomSummaryForFeed,
    RoomVisibility,
    SoundItem,
    UserProfile,
} from "../types/sound";
import { signInWithGoogle, signOutFirebase, type User } from "../firebase";
import {
    ALL_FALSE_PERMS,
    addSoundToRoom,
    cancelFriendRequest,
    createRoom,
    DEFAULT_ROOM_PERMS,
    deleteRoom,
    deleteRoomSound,
    editRoomSound,
    ensureUserProfile,
    fetchRoomSoundDataUrl,
    joinFriendRoom,
    joinRoomByCode,
    kickMember,
    leaveRoom,
    PERMISSION_KEYS,
    removeFriend,
    respondFriendRequest,
    sendFriendRequestByCode,
    subscribeFriendPublicRooms,
    subscribeFriendRequests,
    subscribeFriends,
    subscribeJoinedRooms,
    subscribeOwnedRooms,
    subscribeRoom,
    subscribeRoomChat,
    sendRoomChatMessage,
    subscribeRoomCatalog,
    subscribeRoomDirectory,
    subscribeRoomMembersForOwner,
    subscribeRoomMembership,
    subscribeUserProfile,
    updateMemberAccess,
    updateRoomName,
    updateRoomSettings,
} from "../utils/firebaseRooms";
import { getCategoryLabel } from "../utils/categoryLabel";
import { useTranslation } from "../i18n";

interface RoomsViewProps {
    authUser: User | null;
    authLoading: boolean;
    sounds: SoundItem[];
    activePlayingIds: string[];
    onPlayRoomSound: (
        entry: RoomSoundEntry,
        resolvedDataUrl?: string,
        roomId?: string,
    ) => Promise<void> | void;
    onStopRoomSound: (soundId: string) => void;
    onImportRoomSoundToBoard: (
        entry: RoomSoundEntry,
        resolvedDataUrl?: string,
    ) => void;
}

type LobbyTab = "rooms" | "friendRooms" | "friends";
type RoomSubTab = "sounds" | "chat" | "members" | "governance";

const VIEW_EASE = [0.22, 1, 0.36, 1] as const;
const SPRING_PILL = { type: "spring", stiffness: 480, damping: 34 } as const;
const SPRING_CARD = { type: "spring", stiffness: 390, damping: 28 } as const;
const SPRING_SWITCH = { type: "spring", stiffness: 540, damping: 32 } as const;

function formatDuration(sec: number): string {
    if (!Number.isFinite(sec) || sec <= 0) return "0:00";
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? "0" : ""}${s}`;
}

function readFileAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Dosya okunamadı."));
        reader.readAsDataURL(file);
    });
}

function measureAudioDuration(dataUrl: string): Promise<number> {
    return new Promise((resolve) => {
        const audio = new Audio();
        audio.preload = "metadata";
        audio.onloadedmetadata = () => {
            const d = Number.isFinite(audio.duration) ? audio.duration : 0;
            resolve(Math.round(d * 100) / 100);
        };
        audio.onerror = () => resolve(0);
        audio.src = dataUrl;
    });
}

function GoogleMark({ className = "w-4 h-4" }: { className?: string }) {
    return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
            <path
                fill="currentColor"
                d="M21.8 12.23c0-.72-.06-1.41-.18-2.08H12v3.94h5.49a4.7 4.7 0 0 1-2.04 3.08v2.56h3.3c1.93-1.78 3.05-4.4 3.05-7.5z"
            />
            <path
                fill="currentColor"
                opacity="0.85"
                d="M12 22c2.76 0 5.07-.91 6.76-2.47l-3.3-2.56c-.91.61-2.08.98-3.46.98-2.66 0-4.91-1.8-5.72-4.21H2.87v2.64A10 10 0 0 0 12 22z"
            />
            <path
                fill="currentColor"
                opacity="0.7"
                d="M6.28 13.74A6 6 0 0 1 5.97 12c0-.61.11-1.2.31-1.74V7.62H2.87A10 10 0 0 0 2 12c0 1.61.39 3.13 1.07 4.38l3.21-2.64z"
            />
            <path
                fill="currentColor"
                opacity="0.92"
                d="M12 6.05c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.06 2.99 14.75 2 12 2A10 10 0 0 0 2.87 7.62l3.41 2.64C7.09 7.85 9.34 6.05 12 6.05z"
            />
        </svg>
    );
}

function LirSwitch({
    checked,
    onToggle,
    ariaLabel,
    compact = false,
}: {
    checked: boolean;
    onToggle: () => void;
    ariaLabel?: string;
    compact?: boolean;
}) {
    return (
        <motion.button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-label={ariaLabel}
            whileTap={{ scale: 0.92 }}
            onClick={onToggle}
            className={`${
                compact ? "w-8 h-4.5" : "w-9 h-5"
            } flex items-center ui-control p-0.5 transition-colors cursor-pointer shrink-0 border ${
                checked
                    ? "bg-[var(--accent)] border-transparent justify-end"
                    : "bg-[var(--bg-input)] border-[var(--border-input)] justify-start"
            }`}
        >
            <motion.span
                layout
                transition={SPRING_SWITCH}
                className={`${
                    compact ? "w-3.5 h-3.5" : "w-4 h-4"
                } ui-control bg-white shadow-sm block`}
            />
        </motion.button>
    );
}

function ToastBanner({
    toast,
    onClose,
}: {
    toast: { type: "info" | "success" | "error"; text: string } | null;
    onClose: () => void;
}) {
    return (
        <AnimatePresence>
            {toast && (
                <motion.div
                    initial={{ opacity: 0, y: -10, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8, scale: 0.98 }}
                    transition={{ duration: 0.2, ease: VIEW_EASE }}
                    className={`px-3.5 py-2.5 ui-inner border text-xs flex items-center justify-between gap-3 ${
                        toast.type === "error"
                            ? "bg-rose-500/12 border-rose-500/35 text-rose-500"
                            : toast.type === "success"
                              ? "bg-[var(--accent-subtle)] border-[var(--accent-border)] text-[var(--text-primary)]"
                              : "bg-[var(--bg-card)] border-[var(--border-card)] text-[var(--text-primary)]"
                    }`}
                >
                    <div className="flex items-center gap-2 min-w-0">
                        {toast.type === "error" ? (
                            <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                        ) : toast.type === "success" ? (
                            <Check className="w-4 h-4 shrink-0 text-[var(--accent-text)]" />
                        ) : (
                            <Radio className="w-4 h-4 shrink-0 text-[var(--accent-text)]" />
                        )}
                        <span className="truncate font-medium">{toast.text}</span>
                    </div>
                    <motion.button
                        type="button"
                        whileTap={{ scale: 0.88 }}
                        onClick={onClose}
                        className="p-1 ui-control text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] transition-colors cursor-pointer shrink-0"
                    >
                        <X className="w-3.5 h-3.5" />
                    </motion.button>
                </motion.div>
            )}
        </AnimatePresence>
    );
}

export function RoomsView({
    authUser,
    authLoading,
    sounds,
    activePlayingIds,
    onPlayRoomSound,
    onStopRoomSound,
    onImportRoomSoundToBoard,
}: RoomsViewProps) {
    const { t } = useTranslation();

    const [profile, setProfile] = useState<UserProfile | null>(null);
    const [profileLoading, setProfileLoading] = useState(false);
    const [authError, setAuthError] = useState<string | null>(null);
    const [isSigningIn, setIsSigningIn] = useState(false);

    // Lobby data
    const [friends, setFriends] = useState<FriendEntry[]>([]);
    const [incomingRequests, setIncomingRequests] = useState<FriendRequest[]>([]);
    const [outgoingRequests, setOutgoingRequests] = useState<FriendRequest[]>([]);
    const [ownedRooms, setOwnedRooms] = useState<Room[]>([]);
    const [joinedRooms, setJoinedRooms] = useState<JoinedRoomRef[]>([]);
    const [friendPublicRooms, setFriendPublicRooms] = useState<RoomSummaryForFeed[]>([]);

    // UI navigation state
    const [lobbyTab, setLobbyTab] = useState<LobbyTab>("rooms");
    const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
    const [roomSubTab, setRoomSubTab] = useState<RoomSubTab>("sounds");

    // Inside-room subscriptions
    const [activeRoom, setActiveRoom] = useState<Room | null>(null);
    const [roomCatalog, setRoomCatalog] = useState<RoomSoundEntry[]>([]);
    const [myMembership, setMyMembership] = useState<RoomMember | null>(null);
    const [roomDirectory, setRoomDirectory] = useState<RoomDirectoryEntry[]>([]);
    const [ownerMembersList, setOwnerMembersList] = useState<RoomMember[]>([]);
    const [roomChatMessages, setRoomChatMessages] = useState<RoomChatMessage[]>([]);
    const [chatDraft, setChatDraft] = useState("");
    const [isSendingChat, setIsSendingChat] = useState(false);
    const chatEndRef = useRef<HTMLDivElement | null>(null);

    // Forms & feedback
    const [toast, setToast] = useState<{
        type: "info" | "success" | "error";
        text: string;
    } | null>(null);
    const [copiedKey, setCopiedKey] = useState<string | null>(null);
    const [friendCodeInput, setFriendCodeInput] = useState("");
    const [isSendingFriendReq, setIsSendingFriendReq] = useState(false);
    const [joinCodeInput, setJoinCodeInput] = useState("");
    const [isJoiningByCode, setIsJoiningByCode] = useState(false);

    // Create Room Modal
    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
    const [newRoomName, setNewRoomName] = useState("");
    const [newRoomDesc, setNewRoomDesc] = useState("");
    const [newRoomVisibility, setNewRoomVisibility] = useState<RoomVisibility>("friends");
    const [newRoomDefaultPerms, setNewRoomDefaultPerms] = useState<RoomPermissions>({
        ...DEFAULT_ROOM_PERMS,
    });
    const [isCreatingRoom, setIsCreatingRoom] = useState(false);

    // Room Inline Name Edit
    const [isEditingRoomName, setIsEditingRoomName] = useState(false);
    const [roomNameDraft, setRoomNameDraft] = useState("");

    // Add Sound Modal inside Room
    const [isAddSoundModalOpen, setIsAddSoundModalOpen] = useState(false);
    const [addSoundSourceTab, setAddSoundSourceTab] = useState<"board" | "file">("board");
    const [boardSearchQuery, setBoardSearchQuery] = useState("");
    const [isUploadingSoundId, setIsUploadingSoundId] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    // Edit Sound inside Room
    const [editingSound, setEditingSound] = useState<RoomSoundEntry | null>(null);
    const [editSoundTitle, setEditSoundTitle] = useState("");
    const [editSoundCategory, setEditSoundCategory] = useState("");

    // Sound Playback/Download Loading
    const [loadingSoundIds, setLoadingSoundIds] = useState<Record<string, boolean>>({});
    const [importedSoundIds, setImportedSoundIds] = useState<Record<string, boolean>>({});

    // Governance / Role Builder
    const [newRoleName, setNewRoleName] = useState("");
    const [newRolePerms, setNewRolePerms] = useState<RoomPermissions>({ ...ALL_FALSE_PERMS });
    const [expandedMemberUid, setExpandedMemberUid] = useState<string | null>(null);
    const [confirmDeleteRoom, setConfirmDeleteRoom] = useState(false);

    const showToast = (type: "info" | "success" | "error", text: string) => {
        setToast({ type, text });
    };

    useEffect(() => {
        if (!toast) return;
        const timer = window.setTimeout(() => setToast(null), 4200);
        return () => window.clearTimeout(timer);
    }, [toast]);

    const handleCopy = (key: string, value: string) => {
        if (!value) return;
        navigator.clipboard?.writeText(value).catch(() => {});
        setCopiedKey(key);
        window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    };

    // Ensure profile & attach lobby listeners on sign-in
    useEffect(() => {
        if (!authUser) {
            setProfile(null);
            setFriends([]);
            setIncomingRequests([]);
            setOutgoingRequests([]);
            setOwnedRooms([]);
            setJoinedRooms([]);
            setFriendPublicRooms([]);
            setActiveRoomId(null);
            return;
        }

        let cancelled = false;
        setProfileLoading(true);
        void ensureUserProfile(authUser)
            .then((ensured) => {
                if (!cancelled) {
                    setProfile(ensured);
                    setProfileLoading(false);
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setAuthError(err instanceof Error ? err.message : String(err));
                    setProfileLoading(false);
                }
            });

        const unsubProfile = subscribeUserProfile(authUser.uid, (p) => {
            if (p) setProfile(p);
        });
        const unsubFriends = subscribeFriends(authUser.uid, setFriends);
        const unsubRequests = subscribeFriendRequests(authUser.uid, (inc, out) => {
            setIncomingRequests(inc);
            setOutgoingRequests(out);
        });
        const unsubOwned = subscribeOwnedRooms(authUser.uid, setOwnedRooms);
        const unsubJoined = subscribeJoinedRooms(authUser.uid, setJoinedRooms);

        return () => {
            cancelled = true;
            unsubProfile();
            unsubFriends();
            unsubRequests();
            unsubOwned();
            unsubJoined();
        };
    }, [authUser]);

    // Subscribe to friends' public room feeds
    useEffect(() => {
        if (!authUser) return;
        return subscribeFriendPublicRooms(friends, setFriendPublicRooms);
    }, [authUser, friends]);

    // Subscribe to active room & user membership
    useEffect(() => {
        if (!authUser || !activeRoomId) {
            setActiveRoom(null);
            setRoomCatalog([]);
            setMyMembership(null);
            setRoomDirectory([]);
            setOwnerMembersList([]);
            setRoomChatMessages([]);
            setChatDraft("");
            return;
        }

        const unsubRoom = subscribeRoom(activeRoomId, (r) => {
            setActiveRoom(r);
            if (!r) {
                setActiveRoomId(null);
                showToast("info", t("rooms.roomClosedOrRemoved"));
            }
        });
        const unsubCatalog = subscribeRoomCatalog(activeRoomId, setRoomCatalog);
        const unsubMember = subscribeRoomMembership(activeRoomId, authUser.uid, setMyMembership);
        const unsubChat = subscribeRoomChat(activeRoomId, setRoomChatMessages);

        return () => {
            unsubRoom();
            unsubCatalog();
            unsubMember();
            unsubChat();
        };
    }, [authUser, activeRoomId, t]);

    const isOwner = Boolean(activeRoom && authUser && activeRoom.ownerId === authUser.uid);

    // If kicked while viewing a room (not owner & no membership doc after room loaded)
    useEffect(() => {
        if (!activeRoom || !authUser || isOwner) return;
        const stillListed = joinedRooms.some((r) => r.roomId === activeRoom.id);
        if (!stillListed && myMembership === null) {
            const timer = window.setTimeout(() => {
                setActiveRoomId((cur) => {
                    if (cur === activeRoom.id) {
                        showToast("info", t("rooms.noLongerMember"));
                        return null;
                    }
                    return cur;
                });
            }, 1500);
            return () => window.clearTimeout(timer);
        }
    }, [activeRoom, authUser, isOwner, joinedRooms, myMembership, t]);

    const effectivePerms: RoomPermissions = useMemo(() => {
        if (isOwner) {
            return {
                addSound: true,
                editSound: true,
                deleteSound: true,
                editRoomName: true,
                viewMembers: true,
            };
        }
        return myMembership?.effectivePermissions ?? ALL_FALSE_PERMS;
    }, [isOwner, myMembership]);

    const canViewMembers = isOwner || effectivePerms.viewMembers;

    // Reset subtab if user loses viewMembers / governance permissions
    useEffect(() => {
        if (roomSubTab === "members" && !canViewMembers) setRoomSubTab("sounds");
        if (roomSubTab === "governance" && !isOwner) setRoomSubTab("sounds");
    }, [roomSubTab, canViewMembers, isOwner]);

    // Subscribe to member directory ONLY if owner or granted viewMembers
    useEffect(() => {
        if (!activeRoom || !canViewMembers) {
            setRoomDirectory([]);
            return;
        }
        return subscribeRoomDirectory(activeRoom.id, canViewMembers, setRoomDirectory);
    }, [activeRoom, canViewMembers]);

    // Owner member docs subscription for full role & per-user permission management
    useEffect(() => {
        if (!activeRoom || !isOwner) {
            setOwnerMembersList([]);
            return;
        }
        return subscribeRoomMembersForOwner(
            activeRoom.id,
            activeRoom.ownerId,
            isOwner,
            setOwnerMembersList,
        );
    }, [activeRoom, isOwner]);

    useEffect(() => {
        if (roomSubTab !== "chat") return;
        chatEndRef.current?.scrollIntoView({ block: "end" });
    }, [roomSubTab, roomChatMessages]);

    const handleSendRoomChat = async () => {
        if (!activeRoom || !profile || !chatDraft.trim() || isSendingChat) return;
        setIsSendingChat(true);
        try {
            await sendRoomChatMessage(activeRoom.id, profile, chatDraft);
            setChatDraft("");
        } catch (err) {
            showToast("error", err instanceof Error ? err.message : String(err));
        } finally {
            setIsSendingChat(false);
        }
    };

    const permLabels: Record<RoomPermissionKey, string> = useMemo(
        () => ({
            addSound: t("rooms.permAddSound"),
            editSound: t("rooms.permEditSound"),
            deleteSound: t("rooms.permDeleteSound"),
            editRoomName: t("rooms.permEditRoomName"),
            viewMembers: t("rooms.permViewMembers"),
        }),
        [t],
    );

    const handleGoogleSignIn = async () => {
        setAuthError(null);
        setIsSigningIn(true);
        try {
            await signInWithGoogle();
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            setAuthError(msg);
        } finally {
            setIsSigningIn(false);
        }
    };

    const handleSendFriendRequest = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!profile || !friendCodeInput.trim()) return;
        setIsSendingFriendReq(true);
        try {
            const res = await sendFriendRequestByCode(profile, friendCodeInput);
            if (res.status === "sent") {
                setFriendCodeInput("");
                showToast("success", t("rooms.friendRequestSent", { name: res.targetName || "" }));
            } else if (res.status === "not_found") {
                showToast("error", t("rooms.friendCodeNotFound"));
            } else if (res.status === "self") {
                showToast("info", t("rooms.friendCodeSelf"));
            } else if (res.status === "already_friend") {
                showToast("info", t("rooms.friendAlreadyAdded", { name: res.targetName || "" }));
            } else if (res.status === "already_pending") {
                showToast("info", t("rooms.friendAlreadyPending"));
            }
        } catch (err) {
            showToast("error", err instanceof Error ? err.message : String(err));
        } finally {
            setIsSendingFriendReq(false);
        }
    };

    const handleJoinByCode = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!profile || !joinCodeInput.trim()) return;
        setIsJoiningByCode(true);
        try {
            const res = await joinRoomByCode(profile, joinCodeInput);
            if (res.status === "not_found") {
                showToast("error", t("rooms.inviteCodeNotFound"));
            } else if (res.roomId) {
                setJoinCodeInput("");
                setRoomSubTab("sounds");
                setActiveRoomId(res.roomId);
                showToast("success", t("rooms.joinedRoomToast", { name: res.roomName || "" }));
            }
        } catch (err) {
            showToast("error", err instanceof Error ? err.message : String(err));
        } finally {
            setIsJoiningByCode(false);
        }
    };

    const handleCreateRoom = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!profile || !newRoomName.trim()) return;
        setIsCreatingRoom(true);
        try {
            const room = await createRoom(profile, {
                name: newRoomName,
                description: newRoomDesc,
                visibility: newRoomVisibility,
                defaultPermissions: newRoomDefaultPerms,
            });
            setIsCreateModalOpen(false);
            setNewRoomName("");
            setNewRoomDesc("");
            setNewRoomVisibility("friends");
            setNewRoomDefaultPerms({ ...DEFAULT_ROOM_PERMS });
            setRoomSubTab("sounds");
            setActiveRoomId(room.id);
            showToast("success", t("rooms.roomCreatedToast", { name: room.name }));
        } catch (err) {
            showToast("error", err instanceof Error ? err.message : String(err));
        } finally {
            setIsCreatingRoom(false);
        }
    };

    const handleOpenFriendRoom = async (summary: RoomSummaryForFeed) => {
        if (!profile) return;
        try {
            await joinFriendRoom(profile, summary);
            setRoomSubTab("sounds");
            setActiveRoomId(summary.roomId);
        } catch (err) {
            showToast("error", err instanceof Error ? err.message : String(err));
        }
    };

    const handleSaveInlineRoomName = async () => {
        if (!activeRoom || !roomNameDraft.trim()) {
            setIsEditingRoomName(false);
            return;
        }
        try {
            await updateRoomName(
                activeRoom.id,
                roomNameDraft.trim(),
                activeRoom.ownerId,
                isOwner ? activeRoom.inviteCode : undefined,
            );
            setIsEditingRoomName(false);
            showToast("success", t("rooms.roomNameUpdated"));
        } catch (err) {
            showToast("error", err instanceof Error ? err.message : String(err));
        }
    };

    const handleAddBoardSoundToRoom = async (sound: SoundItem) => {
        if (!activeRoom || !profile) return;
        setIsUploadingSoundId(sound.id);
        try {
            await addSoundToRoom(activeRoom, profile, {
                soundItem: sound,
                title: sound.title,
                category: sound.category,
                duration: sound.duration,
                synthPreset: sound.synthPreset,
                trimStart: sound.trimStart,
                trimEnd: sound.trimEnd,
            });
            setIsAddSoundModalOpen(false);
            showToast("success", t("rooms.soundAddedToast", { title: sound.title }));
        } catch (err) {
            showToast("error", err instanceof Error ? err.message : String(err));
        } finally {
            setIsUploadingSoundId(null);
        }
    };

    const handleUploadAudioFileToRoom = async (file: File) => {
        if (!activeRoom || !profile) return;
        setIsUploadingSoundId("file");
        try {
            const dataUrl = await readFileAsDataUrl(file);
            const duration = await measureAudioDuration(dataUrl);
            const cleanTitle = file.name.replace(/\.[^.]+$/, "").trim() || "Ses Dosyası";
            await addSoundToRoom(activeRoom, profile, {
                title: cleanTitle,
                category: "Özel",
                duration,
                dataUrl,
            });
            setIsAddSoundModalOpen(false);
            showToast("success", t("rooms.soundAddedToast", { title: cleanTitle }));
        } catch (err) {
            showToast("error", err instanceof Error ? err.message : String(err));
        } finally {
            setIsUploadingSoundId(null);
        }
    };

    const handlePlayOrStopEntry = async (entry: RoomSoundEntry) => {
        const playbackId = `room-${activeRoom?.id || "x"}-${entry.id}`;
        if (activePlayingIds.includes(playbackId)) {
            onStopRoomSound(playbackId);
            return;
        }
        setLoadingSoundIds((prev) => ({ ...prev, [entry.id]: true }));
        try {
            const dataUrl = activeRoom
                ? await fetchRoomSoundDataUrl(activeRoom.id, entry)
                : entry.remoteUrl;
            await onPlayRoomSound(entry, dataUrl, activeRoom?.id);
        } catch (err) {
            showToast("error", err instanceof Error ? err.message : String(err));
        } finally {
            setLoadingSoundIds((prev) => ({ ...prev, [entry.id]: false }));
        }
    };

    const handleImportEntry = async (entry: RoomSoundEntry) => {
        if (!activeRoom) return;
        setLoadingSoundIds((prev) => ({ ...prev, [entry.id]: true }));
        try {
            const dataUrl = await fetchRoomSoundDataUrl(activeRoom.id, entry);
            onImportRoomSoundToBoard(entry, dataUrl);
            setImportedSoundIds((prev) => ({ ...prev, [entry.id]: true }));
            showToast("success", t("rooms.soundImportedToast", { title: entry.title }));
        } catch (err) {
            showToast("error", err instanceof Error ? err.message : String(err));
        } finally {
            setLoadingSoundIds((prev) => ({ ...prev, [entry.id]: false }));
        }
    };

    const handleDownloadEntry = async (entry: RoomSoundEntry) => {
        if (!activeRoom) return;
        setLoadingSoundIds((prev) => ({ ...prev, [entry.id]: true }));
        try {
            const dataUrl = await fetchRoomSoundDataUrl(activeRoom.id, entry);
            if (!dataUrl) {
                showToast("info", t("rooms.downloadUnavailablePreset"));
                return;
            }
            const safeName = entry.title.replace(/[\\/:*?"<>|]/g, "_").trim() || "lir-sound";
            let ext = "mp3";
            if (entry.mimeType?.includes("wav") || dataUrl.startsWith("data:audio/wav")) ext = "wav";
            else if (entry.mimeType?.includes("ogg") || dataUrl.startsWith("data:audio/ogg")) ext = "ogg";
            else if (entry.mimeType?.includes("webm") || dataUrl.startsWith("data:audio/webm")) ext = "webm";

            const res = await fetch(dataUrl);
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `${safeName}.${ext}`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 4000);
        } catch (err) {
            showToast("error", err instanceof Error ? err.message : String(err));
        } finally {
            setLoadingSoundIds((prev) => ({ ...prev, [entry.id]: false }));
        }
    };

    const handleCreateRole = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!activeRoom || !newRoleName.trim()) return;
        const nextRole: RoomRole = {
            id: `role-${Date.now().toString(36)}`,
            name: newRoleName.trim().slice(0, 32),
            permissions: { ...newRolePerms },
        };
        try {
            await updateRoomSettings(
                activeRoom,
                { roles: [...activeRoom.roles, nextRole] },
                ownerMembersList,
            );
            setNewRoleName("");
            setNewRolePerms({ ...ALL_FALSE_PERMS });
            showToast("success", t("rooms.roleCreatedToast", { name: nextRole.name }));
        } catch (err) {
            showToast("error", err instanceof Error ? err.message : String(err));
        }
    };

    const handleToggleRolePerm = async (roleId: string, key: RoomPermissionKey) => {
        if (!activeRoom) return;
        const nextRoles = activeRoom.roles.map((r) =>
            r.id === roleId
                ? { ...r, permissions: { ...r.permissions, [key]: !r.permissions[key] } }
                : r,
        );
        try {
            await updateRoomSettings(activeRoom, { roles: nextRoles }, ownerMembersList);
        } catch (err) {
            showToast("error", err instanceof Error ? err.message : String(err));
        }
    };

    const handleDeleteRole = async (roleId: string) => {
        if (!activeRoom) return;
        const nextRoles = activeRoom.roles.filter((r) => r.id !== roleId);
        try {
            await updateRoomSettings(activeRoom, { roles: nextRoles }, ownerMembersList);
        } catch (err) {
            showToast("error", err instanceof Error ? err.message : String(err));
        }
    };

    const filteredBoardSounds = useMemo(() => {
        const q = boardSearchQuery.trim().toLowerCase();
        if (!q) return sounds;
        return sounds.filter(
            (s) =>
                s.title.toLowerCase().includes(q) ||
                s.category.toLowerCase().includes(q),
        );
    }, [sounds, boardSearchQuery]);

    const viewStateKey =
        authLoading || (authUser && profileLoading && !profile)
            ? "loading"
            : !authUser || !profile
              ? "auth"
              : activeRoomId && activeRoom
                ? `room-${activeRoom.id}`
                : "lobby";

    // -----------------------------------------------------------------------
    // Render with Lir-Native Studio Choreography
    // -----------------------------------------------------------------------
    return (
        <div className="flex-1 flex flex-col w-full">
            <AnimatePresence mode="wait">
                {/* ---------------------------------------------------------
                    STATE 1: LOADING ACCOUNT
                   --------------------------------------------------------- */}
                {viewStateKey === "loading" && (
                    <motion.div
                        key="rooms-loading"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.2, ease: VIEW_EASE }}
                        className="flex-1 flex flex-col gap-6 w-full"
                    >
                        <div className="flex items-center gap-3.5">
                            <div className="w-11 h-11 ui-inner bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                                <Users className="w-5 h-5" />
                            </div>
                            <div>
                                <h1 className="text-lg font-bold text-[var(--text-primary)] tracking-tight">
                                    {t("rooms.title")}
                                </h1>
                                <p className="text-xs sm:text-[13px] text-[var(--text-secondary)] mt-0.5">
                                    {t("rooms.subtitle")}
                                </p>
                            </div>
                        </div>

                        <div className="flex-1 flex items-center justify-center py-12">
                            <div
                                data-tour="rooms-panel"
                                className="app-card ui-card card-ambient-glow border border-[var(--border-card)] px-8 py-10 flex flex-col items-center gap-4 text-center max-w-sm w-full"
                            >
                                <div className="w-12 h-12 ui-inner bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-text)]">
                                    <RefreshCw className="w-5 h-5 animate-spin" />
                                </div>
                                <p className="text-sm font-semibold text-[var(--text-primary)]">
                                    {t("rooms.loadingAccount")}
                                </p>
                            </div>
                        </div>
                    </motion.div>
                )}

                {/* ---------------------------------------------------------
                    STATE 2: GOOGLE AUTH GATE
                   --------------------------------------------------------- */}
                {viewStateKey === "auth" && (
                    <motion.div
                        key="rooms-auth"
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.24, ease: VIEW_EASE }}
                        className="flex-1 flex flex-col gap-6 w-full"
                    >
                        {/* Lir Frameless Studio Header */}
                        <div className="flex flex-wrap items-center justify-between gap-4">
                            <div className="flex items-center gap-3.5">
                                <motion.div
                                    whileHover={{ scale: 1.06, rotate: -4 }}
                                    transition={SPRING_CARD}
                                    className="w-11 h-11 ui-inner bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent-text)] flex items-center justify-center shrink-0"
                                >
                                    <Users className="w-5 h-5" />
                                </motion.div>
                                <div>
                                    <h1 className="text-lg font-bold text-[var(--text-primary)] tracking-tight">
                                        {t("rooms.title")}
                                    </h1>
                                    <p className="text-xs sm:text-[13px] text-[var(--text-secondary)] mt-0.5">
                                        {t("rooms.subtitle")}
                                    </p>
                                </div>
                            </div>
                        </div>

                        {/* 12-Col Studio Auth Workspace */}
                        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
                            {/* Left: Google Sign-In Hero Panel */}
                            <motion.section
                                data-tour="rooms-panel"
                                initial={{ opacity: 0, y: 12 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.26, delay: 0.04, ease: VIEW_EASE }}
                                className="xl:col-span-7 app-card ui-card card-ambient-glow relative overflow-hidden border border-[var(--border-card)] p-6 sm:p-8 flex flex-col justify-between gap-6"
                            >
                                <div
                                    aria-hidden="true"
                                    className="pointer-events-none absolute top-0 left-0 right-0 h-[1.5px] card-spotlight-rim opacity-75"
                                />

                                <div className="flex flex-col gap-4">
                                    <div className="w-12 h-12 ui-inner bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent-text)] flex items-center justify-center">
                                        <ShieldCheck className="w-6 h-6" />
                                    </div>

                                    <div className="flex flex-col gap-2 max-w-xl">
                                        <h2 className="text-lg sm:text-xl font-bold text-[var(--text-primary)] tracking-tight">
                                            {t("rooms.signInTitle")}
                                        </h2>
                                        <p className="text-xs sm:text-[13px] text-[var(--text-secondary)] leading-relaxed">
                                            {t("rooms.signInDesc")}
                                        </p>
                                    </div>
                                </div>

                                <AnimatePresence>
                                    {authError && (
                                        <motion.div
                                            initial={{ opacity: 0, y: -6 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            exit={{ opacity: 0, y: -6 }}
                                            className="p-3 ui-inner bg-rose-500/12 border border-rose-500/35 text-rose-500 text-xs flex items-center gap-2.5"
                                        >
                                            <AlertCircle className="w-4 h-4 shrink-0" />
                                            <span>{authError}</span>
                                        </motion.div>
                                    )}
                                </AnimatePresence>

                                <div className="pt-4 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-4">
                                    <motion.button
                                        type="button"
                                        whileHover={{ scale: 1.02 }}
                                        whileTap={{ scale: 0.96 }}
                                        disabled={isSigningIn}
                                        onClick={() => void handleGoogleSignIn()}
                                        className="btn-accent inline-flex items-center gap-2.5 px-5 py-2.5 ui-control text-xs sm:text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                                    >
                                        {isSigningIn ? (
                                            <RefreshCw className="w-4 h-4 animate-spin" />
                                        ) : (
                                            <GoogleMark className="w-4 h-4" />
                                        )}
                                        <span>
                                            {isSigningIn
                                                ? t("rooms.signingIn")
                                                : t("rooms.signInGoogleBtn")}
                                        </span>
                                    </motion.button>
                                </div>
                            </motion.section>

                            {/* Right: Studio Capabilities Breakdown */}
                            <motion.section
                                initial={{ opacity: 0, y: 12 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.28, delay: 0.08, ease: VIEW_EASE }}
                                className="xl:col-span-5 app-card ui-card border border-[var(--border-card)] p-5 sm:p-6 flex flex-col justify-center"
                            >
                                <div className="divide-y divide-[var(--border-subtle)]">
                                    {[
                                        {
                                            icon: UserPlus,
                                            title: t("rooms.featureFriendsTitle"),
                                            desc: t("rooms.featureFriendsDesc"),
                                        },
                                        {
                                            icon: Volume2,
                                            title: t("rooms.featureRoomsTitle"),
                                            desc: t("rooms.featureRoomsDesc"),
                                        },
                                        {
                                            icon: Shield,
                                            title: t("rooms.featureRbacTitle"),
                                            desc: t("rooms.featureRbacDesc"),
                                        },
                                    ].map((feat, idx) => {
                                        const Icon = feat.icon;
                                        return (
                                            <motion.div
                                                key={feat.title}
                                                initial={{ opacity: 0, x: 8 }}
                                                animate={{ opacity: 1, x: 0 }}
                                                transition={{
                                                    duration: 0.24,
                                                    delay: 0.1 + idx * 0.05,
                                                    ease: VIEW_EASE,
                                                }}
                                                className="py-4 first:pt-1 last:pb-1 flex items-start gap-3.5"
                                            >
                                                <div className="w-9 h-9 ui-inner bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent-text)] flex items-center justify-center shrink-0 mt-0.5">
                                                    <Icon className="w-4 h-4" />
                                                </div>
                                                <div className="min-w-0">
                                                    <h3 className="text-xs sm:text-[13px] font-semibold text-[var(--text-primary)]">
                                                        {feat.title}
                                                    </h3>
                                                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed mt-1">
                                                        {feat.desc}
                                                    </p>
                                                </div>
                                            </motion.div>
                                        );
                                    })}
                                </div>
                            </motion.section>
                        </div>
                    </motion.div>
                )}

                {/* ---------------------------------------------------------
                    STATE 3: INSIDE ACTIVE ROOM WORKSPACE
                   --------------------------------------------------------- */}
                {viewStateKey.startsWith("room-") && activeRoom && authUser && profile && (
                    <motion.div
                        key={`active-room-${activeRoom.id}`}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.24, ease: VIEW_EASE }}
                        className="flex-1 flex flex-col gap-5 w-full"
                    >
                        <ToastBanner toast={toast} onClose={() => setToast(null)} />

                        {/* Frameless Room Studio Header */}
                        <div
                            data-tour="rooms-panel"
                            className="flex flex-wrap items-center justify-between gap-4"
                        >
                            <div className="flex items-center gap-3 min-w-0">
                                <motion.button
                                    type="button"
                                    whileHover={{ x: -2 }}
                                    whileTap={{ scale: 0.92 }}
                                    onClick={() => setActiveRoomId(null)}
                                    title={t("rooms.backToLobby")}
                                    className="w-10 h-10 ui-control bg-[var(--bg-island)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                                >
                                    <ArrowLeft className="w-4 h-4" />
                                </motion.button>

                                <div className="w-11 h-11 ui-inner bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                                    {activeRoom.visibility === "friends" ? (
                                        <Globe className="w-5 h-5" />
                                    ) : (
                                        <Lock className="w-5 h-5" />
                                    )}
                                </div>

                                <div className="min-w-0">
                                    <AnimatePresence mode="wait">
                                        {isEditingRoomName ? (
                                            <motion.div
                                                key="room-name-edit"
                                                initial={{ opacity: 0, y: -3 }}
                                                animate={{ opacity: 1, y: 0 }}
                                                exit={{ opacity: 0, y: -3 }}
                                                transition={{ duration: 0.15 }}
                                                className="flex flex-wrap items-center gap-1.5"
                                            >
                                                <input
                                                    autoFocus
                                                    value={roomNameDraft}
                                                    onChange={(e) => setRoomNameDraft(e.target.value)}
                                                    onKeyDown={(e) => {
                                                        if (e.key === "Enter")
                                                            void handleSaveInlineRoomName();
                                                        if (e.key === "Escape")
                                                            setIsEditingRoomName(false);
                                                    }}
                                                    className="px-3 py-1 ui-input bg-[var(--bg-input)] border border-[var(--accent-border)] text-sm font-bold text-[var(--text-primary)] focus:outline-none"
                                                />
                                                <motion.button
                                                    type="button"
                                                    whileTap={{ scale: 0.94 }}
                                                    onClick={() => void handleSaveInlineRoomName()}
                                                    className="btn-accent px-3 py-1 ui-control text-xs font-semibold cursor-pointer"
                                                >
                                                    {t("common.save")}
                                                </motion.button>
                                                <motion.button
                                                    type="button"
                                                    whileTap={{ scale: 0.94 }}
                                                    onClick={() => setIsEditingRoomName(false)}
                                                    className="px-2.5 py-1 ui-control bg-[var(--bg-island)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] cursor-pointer"
                                                >
                                                    {t("common.cancel")}
                                                </motion.button>
                                            </motion.div>
                                        ) : (
                                            <motion.div
                                                key="room-name-view"
                                                initial={{ opacity: 0, y: 3 }}
                                                animate={{ opacity: 1, y: 0 }}
                                                exit={{ opacity: 0, y: 3 }}
                                                transition={{ duration: 0.15 }}
                                                className="flex items-center gap-2 min-w-0"
                                            >
                                                <h1 className="text-lg font-bold text-[var(--text-primary)] tracking-tight truncate">
                                                    {activeRoom.name}
                                                </h1>
                                                {(isOwner || effectivePerms.editRoomName) && (
                                                    <motion.button
                                                        type="button"
                                                        whileTap={{ scale: 0.88 }}
                                                        onClick={() => {
                                                            setRoomNameDraft(activeRoom.name);
                                                            setIsEditingRoomName(true);
                                                        }}
                                                        title={t("rooms.editRoomNameBtn")}
                                                        className="p-1.5 ui-control text-[var(--text-muted)] hover:text-[var(--accent-text)] hover:bg-[var(--bg-island)] transition-colors cursor-pointer shrink-0"
                                                    >
                                                        <Pencil className="w-3.5 h-3.5" />
                                                    </motion.button>
                                                )}
                                            </motion.div>
                                        )}
                                    </AnimatePresence>

                                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)] mt-0.5">
                                        <span>
                                            {t("rooms.ownerLabel")}:{" "}
                                            <strong className="text-[var(--text-primary)] font-semibold">
                                                {activeRoom.ownerName}
                                            </strong>
                                        </span>
                                        <span aria-hidden="true">·</span>
                                        <span>
                                            {activeRoom.visibility === "friends"
                                                ? t("rooms.visibilityFriends")
                                                : t("rooms.visibilityInvite")}
                                        </span>
                                        <span aria-hidden="true">·</span>
                                        <span className="font-mono tabular-nums text-[var(--accent-text)] font-medium">
                                            {t("rooms.soundCount", { count: roomCatalog.length })}
                                        </span>
                                        {activeRoom.description && (
                                            <>
                                                <span aria-hidden="true">·</span>
                                                <span className="text-[var(--text-muted)] truncate max-w-xs">
                                                    {activeRoom.description}
                                                </span>
                                            </>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* Right Room Controls */}
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.96 }}
                                    onClick={() => handleCopy("invite", activeRoom.inviteCode)}
                                    title={t("rooms.copyInviteCode", { code: activeRoom.inviteCode })}
                                    className="inline-flex items-center gap-2 px-3 py-2 ui-control bg-[var(--bg-island)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] transition-colors cursor-pointer"
                                >
                                    <KeyRound className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                                    <span className="font-semibold tracking-wide">
                                        {activeRoom.inviteCode}
                                    </span>
                                    <AnimatePresence mode="wait">
                                        {copiedKey === "invite" ? (
                                            <motion.span
                                                key="inv-check"
                                                initial={{ scale: 0.7, opacity: 0 }}
                                                animate={{ scale: 1, opacity: 1 }}
                                                exit={{ scale: 0.7, opacity: 0 }}
                                                className="text-[var(--accent-text)]"
                                            >
                                                <Check className="w-3.5 h-3.5" />
                                            </motion.span>
                                        ) : (
                                            <motion.span
                                                key="inv-copy"
                                                initial={{ scale: 0.7, opacity: 0 }}
                                                animate={{ scale: 1, opacity: 1 }}
                                                exit={{ scale: 0.7, opacity: 0 }}
                                                className="text-[var(--text-muted)]"
                                            >
                                                <Copy className="w-3.5 h-3.5" />
                                            </motion.span>
                                        )}
                                    </AnimatePresence>
                                </motion.button>

                                {isOwner ? (
                                    <motion.button
                                        type="button"
                                        whileTap={{ scale: 0.95 }}
                                        onClick={() => setConfirmDeleteRoom(true)}
                                        className="inline-flex items-center gap-1.5 px-3 py-2 ui-control bg-rose-500/12 hover:bg-rose-500/20 border border-rose-500/35 text-xs font-medium text-rose-500 transition-colors cursor-pointer"
                                    >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        <span>{t("rooms.deleteRoomBtn")}</span>
                                    </motion.button>
                                ) : (
                                    <motion.button
                                        type="button"
                                        whileTap={{ scale: 0.95 }}
                                        onClick={() =>
                                            void leaveRoom(activeRoom.id, authUser.uid).then(() => {
                                                setActiveRoomId(null);
                                                showToast("info", t("rooms.leftRoomToast"));
                                            })
                                        }
                                        className="inline-flex items-center gap-1.5 px-3 py-2 ui-control bg-[var(--bg-island)] hover:bg-rose-500/12 border border-[var(--border-subtle)] hover:border-rose-500/35 text-xs font-medium text-[var(--text-secondary)] hover:text-rose-500 transition-colors cursor-pointer"
                                    >
                                        <LogOut className="w-3.5 h-3.5" />
                                        <span>{t("rooms.leaveRoomBtn")}</span>
                                    </motion.button>
                                )}
                            </div>
                        </div>

                        {/* Room Sub-Tabs Bar + Primary Sound CTA */}
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="inline-flex flex-wrap items-center p-1 ui-control bg-[var(--bg-island)] border border-[var(--border-subtle)] gap-1">
                                {(
                                    [
                                        {
                                            id: "sounds" as const,
                                            label: t("rooms.tabSounds"),
                                            icon: Music,
                                            visible: true,
                                        },
                                        {
                                            id: "chat" as const,
                                            label: t("rooms.tabChat"),
                                            icon: MessageCircle,
                                            visible: true,
                                        },
                                        {
                                            id: "members" as const,
                                            label: `${t("rooms.tabMembers")} (${roomDirectory.length + 1})`,
                                            icon: Users,
                                            visible: canViewMembers,
                                        },
                                        {
                                            id: "governance" as const,
                                            label: t("rooms.tabGovernance"),
                                            icon: Shield,
                                            visible: isOwner,
                                        },
                                    ] as const
                                )
                                    .filter((item) => item.visible)
                                    .map((tab) => {
                                        const Icon = tab.icon;
                                        const isActive = roomSubTab === tab.id;
                                        return (
                                            <motion.button
                                                key={tab.id}
                                                type="button"
                                                whileTap={{ scale: 0.96 }}
                                                onClick={() => setRoomSubTab(tab.id)}
                                                className={`relative flex items-center gap-1.5 px-3.5 py-1.5 ui-control text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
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
                                                        layoutId="roomsActiveTabPill"
                                                        transition={SPRING_PILL}
                                                        className="absolute inset-0 ui-control"
                                                        style={{
                                                            backgroundColor: "var(--btn-primary-bg)",
                                                        }}
                                                    />
                                                )}
                                                <Icon className="relative z-10 w-3.5 h-3.5" />
                                                <span className="relative z-10 tabular-nums">
                                                    {tab.label}
                                                </span>
                                            </motion.button>
                                        );
                                    })}
                            </div>

                            {roomSubTab === "sounds" && (isOwner || effectivePerms.addSound) && (
                                <motion.button
                                    type="button"
                                    whileHover={{ scale: 1.02 }}
                                    whileTap={{ scale: 0.95 }}
                                    onClick={() => {
                                        setBoardSearchQuery("");
                                        setIsAddSoundModalOpen(true);
                                    }}
                                    className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 ui-control text-xs font-semibold cursor-pointer"
                                >
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>{t("rooms.addSoundBtn")}</span>
                                </motion.button>
                            )}
                        </div>

                        {/* Sub-Tab Content */}
                        <AnimatePresence mode="wait">
                            {/* SUB-TAB 1: SOUNDS (SoundCard-Native Grid) */}
                            {roomSubTab === "sounds" && (
                                <motion.div
                                    key="room-subtab-sounds"
                                    initial={{ opacity: 0, y: 8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -6 }}
                                    transition={{ duration: 0.2, ease: VIEW_EASE }}
                                >
                                    {roomCatalog.length === 0 ? (
                                        <div className="app-card ui-card card-ambient-glow border border-[var(--border-card)] p-12 text-center flex flex-col items-center gap-3">
                                            <div className="w-12 h-12 ui-inner bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent-text)] flex items-center justify-center">
                                                <Music className="w-5 h-5" />
                                            </div>
                                            <p className="text-sm font-semibold text-[var(--text-primary)]">
                                                {t("rooms.noSoundsTitle")}
                                            </p>
                                            <p className="text-xs text-[var(--text-secondary)] max-w-md leading-relaxed">
                                                {t("rooms.noSoundsDesc")}
                                            </p>
                                            {(isOwner || effectivePerms.addSound) && (
                                                <motion.button
                                                    type="button"
                                                    whileHover={{ scale: 1.02 }}
                                                    whileTap={{ scale: 0.95 }}
                                                    onClick={() => {
                                                        setBoardSearchQuery("");
                                                        setIsAddSoundModalOpen(true);
                                                    }}
                                                    className="btn-accent mt-1 inline-flex items-center gap-1.5 px-4 py-2 ui-control text-xs font-semibold cursor-pointer"
                                                >
                                                    <Plus className="w-3.5 h-3.5" />
                                                    <span>{t("rooms.addSoundBtn")}</span>
                                                </motion.button>
                                            )}
                                        </div>
                                    ) : (
                                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                                            <AnimatePresence initial={false}>
                                                {roomCatalog.map((entry, idx) => {
                                                    const playbackId = `room-${activeRoom.id}-${entry.id}`;
                                                    const isPlaying =
                                                        activePlayingIds.includes(playbackId);
                                                    const isBusy = Boolean(loadingSoundIds[entry.id]);
                                                    const isImported = Boolean(
                                                        importedSoundIds[entry.id],
                                                    );

                                                    return (
                                                        <motion.div
                                                            key={entry.id}
                                                            layout
                                                            initial={{ opacity: 0, scale: 0.96, y: 10 }}
                                                            animate={{ opacity: 1, scale: 1, y: 0 }}
                                                            exit={{ opacity: 0, scale: 0.94, y: -6 }}
                                                            whileHover={{ y: -2 }}
                                                            transition={{
                                                                ...SPRING_CARD,
                                                                delay: Math.min(idx * 0.025, 0.15),
                                                            }}
                                                            className={`app-card ui-card ${
                                                                isPlaying ? "" : "card-ambient-glow"
                                                            } group relative overflow-hidden flex flex-col justify-between gap-4 p-4 border transition-colors ${
                                                                isPlaying
                                                                    ? "border-[var(--accent)] ring-1 ring-[var(--accent-border)]"
                                                                    : "border-[var(--border-card)] hover:border-[var(--border-hover)]"
                                                            }`}
                                                        >
                                                            {/* Playing Spotlight Layers (matches SoundCard) */}
                                                            <AnimatePresence>
                                                                {isPlaying && (
                                                                    <motion.div
                                                                        aria-hidden="true"
                                                                        initial={{ opacity: 0 }}
                                                                        animate={{ opacity: 1 }}
                                                                        exit={{ opacity: 0 }}
                                                                        transition={{ duration: 0.25 }}
                                                                        className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
                                                                    >
                                                                        <motion.div
                                                                            animate={{
                                                                                opacity: [0.82, 1, 0.86],
                                                                            }}
                                                                            transition={{
                                                                                repeat: Infinity,
                                                                                duration: 2.2,
                                                                                ease: "easeInOut",
                                                                            }}
                                                                            className="absolute inset-0 card-spotlight-beam"
                                                                        />
                                                                        <div className="absolute inset-0 card-spotlight-floor" />
                                                                        <div className="absolute top-0 left-0 right-0 h-[1.5px] card-spotlight-rim" />
                                                                    </motion.div>
                                                                )}
                                                            </AnimatePresence>

                                                            {/* Card Header */}
                                                            <div className="relative z-10 flex items-start justify-between gap-2.5">
                                                                <div className="flex items-center gap-3 min-w-0">
                                                                    <motion.div
                                                                        animate={
                                                                            isPlaying
                                                                                ? { scale: [1, 1.07, 1] }
                                                                                : { scale: 1 }
                                                                        }
                                                                        transition={
                                                                            isPlaying
                                                                                ? {
                                                                                      repeat: Infinity,
                                                                                      duration: 1.4,
                                                                                      ease: "easeInOut",
                                                                                  }
                                                                                : { duration: 0.2 }
                                                                        }
                                                                        className={`w-10 h-10 ui-input border flex items-center justify-center shrink-0 transition-colors ${
                                                                            isPlaying
                                                                                ? "bg-[var(--accent-subtle)] border-[var(--accent-border)] text-[var(--accent-text)]"
                                                                                : "bg-[var(--bg-inner)] border-[var(--border-subtle)] text-[var(--text-secondary)] group-hover:text-[var(--accent-text)]"
                                                                        }`}
                                                                    >
                                                                        <AudioLines className="w-5 h-5" />
                                                                    </motion.div>

                                                                    <div className="min-w-0">
                                                                        <h3
                                                                            className="text-sm font-semibold text-[var(--text-primary)] truncate"
                                                                            title={entry.title}
                                                                        >
                                                                            {entry.title}
                                                                        </h3>
                                                                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-secondary)] mt-0.5">
                                                                            <span className="truncate">
                                                                                {getCategoryLabel(
                                                                                    t,
                                                                                    entry.category,
                                                                                )}
                                                                            </span>
                                                                            <span aria-hidden="true">·</span>
                                                                            <span className="font-mono tabular-nums">
                                                                                {formatDuration(
                                                                                    entry.duration,
                                                                                )}
                                                                            </span>
                                                                            <span aria-hidden="true">·</span>
                                                                            <span className="truncate text-[var(--text-muted)]">
                                                                                {entry.addedByName}
                                                                            </span>
                                                                        </div>
                                                                    </div>
                                                                </div>

                                                                {(isOwner ||
                                                                    effectivePerms.editSound ||
                                                                    effectivePerms.deleteSound) && (
                                                                    <div className="flex items-center gap-1 shrink-0">
                                                                        {(isOwner ||
                                                                            effectivePerms.editSound) && (
                                                                            <motion.button
                                                                                type="button"
                                                                                whileTap={{ scale: 0.86 }}
                                                                                onClick={() => {
                                                                                    setEditingSound(entry);
                                                                                    setEditSoundTitle(
                                                                                        entry.title,
                                                                                    );
                                                                                    setEditSoundCategory(
                                                                                        entry.category,
                                                                                    );
                                                                                }}
                                                                                title={t(
                                                                                    "rooms.editSoundBtn",
                                                                                )}
                                                                                className="p-1.5 ui-control text-[var(--text-muted)] hover:text-[var(--accent-text)] hover:bg-[var(--bg-inner)] transition-colors cursor-pointer"
                                                                            >
                                                                                <Edit3 className="w-3.5 h-3.5" />
                                                                            </motion.button>
                                                                        )}
                                                                        {(isOwner ||
                                                                            effectivePerms.deleteSound) && (
                                                                            <motion.button
                                                                                type="button"
                                                                                whileTap={{ scale: 0.86 }}
                                                                                onClick={() =>
                                                                                    void deleteRoomSound(
                                                                                        activeRoom,
                                                                                        entry,
                                                                                    )
                                                                                        .then(() =>
                                                                                            showToast(
                                                                                                "info",
                                                                                                t(
                                                                                                    "rooms.soundDeletedToast",
                                                                                                ),
                                                                                            ),
                                                                                        )
                                                                                        .catch((err) =>
                                                                                            showToast(
                                                                                                "error",
                                                                                                err instanceof
                                                                                                    Error
                                                                                                    ? err.message
                                                                                                    : String(
                                                                                                          err,
                                                                                                      ),
                                                                                            ),
                                                                                        )
                                                                                }
                                                                                title={t(
                                                                                    "rooms.deleteSoundBtn",
                                                                                )}
                                                                                className="p-1.5 ui-control text-[var(--text-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                                                                            >
                                                                                <Trash2 className="w-3.5 h-3.5" />
                                                                            </motion.button>
                                                                        )}
                                                                    </div>
                                                                )}
                                                            </div>

                                                            {/* Card Footer Actions */}
                                                            <div className="relative z-10 flex items-center gap-2 pt-2.5 border-t border-[var(--border-subtle)]">
                                                                <motion.button
                                                                    type="button"
                                                                    whileTap={{ scale: 0.94 }}
                                                                    disabled={isBusy}
                                                                    onClick={() =>
                                                                        void handlePlayOrStopEntry(entry)
                                                                    }
                                                                    title={
                                                                        isPlaying
                                                                            ? t("soundCard.stop")
                                                                            : t("soundCard.play")
                                                                    }
                                                                    className={`h-8 px-3 ui-control inline-flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer shrink-0 disabled:opacity-50 ${
                                                                        isPlaying
                                                                            ? "bg-rose-500/15 border border-rose-500/45 text-rose-500 hover:bg-rose-500/25"
                                                                            : "btn-accent"
                                                                    }`}
                                                                >
                                                                    {isBusy ? (
                                                                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                                                    ) : isPlaying ? (
                                                                        <Square className="w-3 h-3 fill-current" />
                                                                    ) : (
                                                                        <Play className="w-3.5 h-3.5 fill-current" />
                                                                    )}
                                                                    <span>
                                                                        {isPlaying
                                                                            ? t("soundCard.stop")
                                                                            : t("soundCard.play")}
                                                                    </span>
                                                                </motion.button>

                                                                <motion.button
                                                                    type="button"
                                                                    whileTap={{ scale: 0.94 }}
                                                                    disabled={isBusy}
                                                                    onClick={() =>
                                                                        void handleImportEntry(entry)
                                                                    }
                                                                    className={`flex-1 h-8 px-2.5 ui-control inline-flex items-center justify-center gap-1.5 text-xs font-medium border transition-colors cursor-pointer min-w-0 disabled:opacity-50 ${
                                                                        isImported
                                                                            ? "bg-[var(--accent-subtle)] border-[var(--accent-border)] text-[var(--accent-text)]"
                                                                            : "bg-[var(--bg-inner)] hover:bg-[var(--bg-card-hover)] border-[var(--border-subtle)] text-[var(--text-primary)]"
                                                                    }`}
                                                                >
                                                                    {isImported ? (
                                                                        <Check className="w-3.5 h-3.5 shrink-0" />
                                                                    ) : (
                                                                        <Plus className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                                                                    )}
                                                                    <span className="truncate">
                                                                        {isImported
                                                                            ? t("rooms.importedToBoard")
                                                                            : t("rooms.addToBoardBtn")}
                                                                    </span>
                                                                </motion.button>

                                                                {(entry.hasAsset || entry.remoteUrl) && (
                                                                    <motion.button
                                                                        type="button"
                                                                        whileTap={{ scale: 0.9 }}
                                                                        disabled={isBusy}
                                                                        onClick={() =>
                                                                            void handleDownloadEntry(
                                                                                entry,
                                                                            )
                                                                        }
                                                                        title={t("rooms.downloadBtn")}
                                                                        className="h-8 w-8 ui-control bg-[var(--bg-inner)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                                                                    >
                                                                        <Download className="w-3.5 h-3.5" />
                                                                    </motion.button>
                                                                )}
                                                            </div>
                                                        </motion.div>
                                                    );
                                                })}
                                            </AnimatePresence>
                                        </div>
                                    )}
                                </motion.div>
                            )}

                            {/* SUB-TAB 2: SOCIAL CHAT */}
                            {roomSubTab === "chat" && (
                                <motion.section
                                    key="room-subtab-chat"
                                    initial={{ opacity: 0, y: 8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -6 }}
                                    transition={{ duration: 0.2, ease: VIEW_EASE }}
                                    className="app-card ui-card card-ambient-glow border border-[var(--border-card)] overflow-hidden flex flex-col"
                                >
                                    <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
                                        <div className="flex items-center gap-2.5">
                                            <div className="w-8 h-8 ui-inner bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent-text)] flex items-center justify-center">
                                                <MessageCircle className="w-4 h-4" />
                                            </div>
                                            <div>
                                                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                                                    {t("rooms.chatTitle")}
                                                </h2>
                                                <p className="text-[11px] text-[var(--text-secondary)]">
                                                    {t("rooms.chatSubtitle")}
                                                </p>
                                            </div>
                                        </div>
                                        <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                                            {roomChatMessages.length}
                                        </span>
                                    </div>

                                    <div className="h-[420px] max-h-[52vh] overflow-y-auto px-4 sm:px-5 py-4 flex flex-col gap-3">
                                        {roomChatMessages.length === 0 ? (
                                            <div className="flex-1 flex flex-col items-center justify-center text-center gap-2.5">
                                                <div className="w-11 h-11 ui-inner border border-[var(--border-subtle)] text-[var(--text-muted)] flex items-center justify-center">
                                                    <MessageCircle className="w-4.5 h-4.5" />
                                                </div>
                                                <p className="text-xs font-semibold text-[var(--text-primary)]">
                                                    {t("rooms.chatEmptyTitle")}
                                                </p>
                                                <p className="text-[11px] text-[var(--text-secondary)]">
                                                    {t("rooms.chatEmptyDesc")}
                                                </p>
                                            </div>
                                        ) : (
                                            roomChatMessages.map((message) => {
                                                const mine = message.senderUid === authUser?.uid;
                                                const time = Number.isFinite(message.createdAtMs)
                                                    ? new Date(message.createdAtMs).toLocaleTimeString([], {
                                                          hour: "2-digit",
                                                          minute: "2-digit",
                                                      })
                                                    : "";
                                                return (
                                                    <div
                                                        key={message.id}
                                                        className={`flex items-end gap-2.5 ${mine ? "justify-end" : "justify-start"}`}
                                                    >
                                                        {!mine && (
                                                            message.senderPhoto ? (
                                                                <img
                                                                    src={message.senderPhoto}
                                                                    alt=""
                                                                    referrerPolicy="no-referrer"
                                                                    className="w-8 h-8 ui-control object-cover border border-[var(--border-subtle)] shrink-0"
                                                                />
                                                            ) : (
                                                                <div className="w-8 h-8 ui-control bg-[var(--bg-card)] border border-[var(--border-subtle)] flex items-center justify-center text-xs font-bold text-[var(--text-primary)] shrink-0">
                                                                    {message.senderName.slice(0, 1).toUpperCase()}
                                                                </div>
                                                            )
                                                        )}
                                                        <div className={`max-w-[78%] flex flex-col ${mine ? "items-end" : "items-start"}`}>
                                                            <div className="flex items-center gap-2 mb-1 px-1">
                                                                <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                                                                    {mine ? t("rooms.chatYou") : message.senderName}
                                                                </span>
                                                                {time && (
                                                                    <span className="text-[10px] font-mono text-[var(--text-muted)]">
                                                                        {time}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className={`px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words ui-inner border ${
                                                                mine
                                                                    ? "bg-[var(--accent)] border-transparent text-[var(--btn-primary-text)]"
                                                                    : "bg-[var(--bg-inner)] border-[var(--border-subtle)] text-[var(--text-primary)]"
                                                            }`}>
                                                                {message.text}
                                                            </div>
                                                        </div>
                                                    </div>
                                                );
                                            })
                                        )}
                                        <div ref={chatEndRef} />
                                    </div>

                                    <form
                                        onSubmit={(event) => {
                                            event.preventDefault();
                                            void handleSendRoomChat();
                                        }}
                                        className="p-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-island)]"
                                    >
                                        <div className="flex items-end gap-2">
                                            <textarea
                                                value={chatDraft}
                                                onChange={(event) => setChatDraft(event.target.value.slice(0, 500))}
                                                onKeyDown={(event) => {
                                                    if (event.key === "Enter" && !event.shiftKey) {
                                                        event.preventDefault();
                                                        void handleSendRoomChat();
                                                    }
                                                }}
                                                rows={1}
                                                maxLength={500}
                                                placeholder={t("rooms.chatInputPlaceholder")}
                                                className="flex-1 min-h-[40px] max-h-28 resize-none px-3 py-2.5 ui-control bg-[var(--bg-inner)] border border-[var(--border-input)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
                                            />
                                            <motion.button
                                                type="submit"
                                                whileTap={{ scale: 0.94 }}
                                                disabled={!chatDraft.trim() || isSendingChat}
                                                className="h-10 w-10 btn-accent ui-control flex items-center justify-center cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                                                aria-label={t("rooms.chatSendBtn")}
                                            >
                                                <Send className="w-4 h-4" />
                                            </motion.button>
                                        </div>
                                        <div className="mt-1.5 px-0.5 text-right text-[10px] font-mono text-[var(--text-muted)]">
                                            {chatDraft.length}/500
                                        </div>
                                    </form>
                                </motion.section>
                            )}

                            {/* SUB-TAB 3: MEMBERS (Gated strictly on canViewMembers) */}
                            {roomSubTab === "members" && canViewMembers && (
                                <motion.section
                                    key="room-subtab-members"
                                    initial={{ opacity: 0, y: 8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -6 }}
                                    transition={{ duration: 0.2, ease: VIEW_EASE }}
                                    className="app-card ui-card border border-[var(--border-card)] overflow-hidden"
                                >
                                    <div className="divide-y divide-[var(--border-subtle)]">
                                        {/* Room Owner Row */}
                                        <div className="p-4 sm:px-5 flex items-center justify-between gap-3 bg-[var(--accent-subtle)]/35">
                                            <div className="flex items-center gap-3 min-w-0">
                                                <div className="w-10 h-10 ui-inner bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-text)] shrink-0">
                                                    <Crown className="w-4 h-4" />
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                                                        {activeRoom.ownerName}
                                                    </p>
                                                    <p className="text-xs font-medium text-[var(--accent-text)]">
                                                        {t("rooms.ownerBadge")}
                                                    </p>
                                                </div>
                                            </div>
                                        </div>

                                        {roomDirectory.length === 0 ? (
                                            <div className="p-8 text-center text-xs text-[var(--text-muted)]">
                                                {t("rooms.noOtherMembers")}
                                            </div>
                                        ) : (
                                            roomDirectory.map((dirEntry) => {
                                                const fullMember = ownerMembersList.find(
                                                    (m) => m.uid === dirEntry.uid,
                                                );
                                                const roleNames = dirEntry.roleIds
                                                    .map(
                                                        (rid) =>
                                                            activeRoom.roles.find(
                                                                (r) => r.id === rid,
                                                            )?.name,
                                                    )
                                                    .filter(Boolean)
                                                    .join(" · ");
                                                const isExpanded =
                                                    isOwner && expandedMemberUid === dirEntry.uid;

                                                return (
                                                    <div
                                                        key={dirEntry.uid}
                                                        className="p-4 sm:px-5 flex flex-col"
                                                    >
                                                        <div className="flex flex-wrap items-center justify-between gap-3">
                                                            <div className="flex items-center gap-3 min-w-0">
                                                                {dirEntry.photoURL ? (
                                                                    <img
                                                                        src={dirEntry.photoURL}
                                                                        alt=""
                                                                        referrerPolicy="no-referrer"
                                                                        className="w-10 h-10 ui-inner object-cover border border-[var(--border-subtle)] shrink-0"
                                                                    />
                                                                ) : (
                                                                    <div className="w-10 h-10 ui-inner bg-[var(--bg-inner)] border border-[var(--border-subtle)] flex items-center justify-center text-xs font-bold text-[var(--text-primary)] shrink-0">
                                                                        {dirEntry.displayName
                                                                            .slice(0, 1)
                                                                            .toUpperCase()}
                                                                    </div>
                                                                )}
                                                                <div className="min-w-0">
                                                                    <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                                                                        {dirEntry.displayName}
                                                                    </p>
                                                                    <p className="text-xs text-[var(--text-secondary)] truncate">
                                                                        {roleNames ||
                                                                            t(
                                                                                "rooms.defaultMemberRole",
                                                                            )}
                                                                    </p>
                                                                </div>
                                                            </div>

                                                            {isOwner && fullMember && (
                                                                <div className="flex items-center gap-2">
                                                                    <motion.button
                                                                        type="button"
                                                                        whileTap={{ scale: 0.95 }}
                                                                        onClick={() =>
                                                                            setExpandedMemberUid(
                                                                                isExpanded
                                                                                    ? null
                                                                                    : dirEntry.uid,
                                                                            )
                                                                        }
                                                                        className={`px-3 py-1.5 ui-control border text-xs font-medium transition-colors cursor-pointer ${
                                                                            isExpanded
                                                                                ? "bg-[var(--accent-subtle)] border-[var(--accent-border)] text-[var(--accent-text)]"
                                                                                : "bg-[var(--bg-inner)] hover:bg-[var(--bg-card-hover)] border-[var(--border-subtle)] text-[var(--text-primary)]"
                                                                        }`}
                                                                    >
                                                                        {isExpanded
                                                                            ? t("rooms.closePermsBtn")
                                                                            : t("rooms.managePermsBtn")}
                                                                    </motion.button>
                                                                    <motion.button
                                                                        type="button"
                                                                        whileTap={{ scale: 0.95 }}
                                                                        onClick={() =>
                                                                            void kickMember(
                                                                                activeRoom.id,
                                                                                dirEntry.uid,
                                                                            ).then(() =>
                                                                                showToast(
                                                                                    "info",
                                                                                    t(
                                                                                        "rooms.memberKickedToast",
                                                                                        {
                                                                                            name: dirEntry.displayName,
                                                                                        },
                                                                                    ),
                                                                                ),
                                                                            )
                                                                        }
                                                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 ui-control bg-rose-500/12 hover:bg-rose-500/20 border border-rose-500/35 text-xs font-medium text-rose-500 transition-colors cursor-pointer"
                                                                    >
                                                                        <UserMinus className="w-3.5 h-3.5" />
                                                                        <span>{t("rooms.kickBtn")}</span>
                                                                    </motion.button>
                                                                </div>
                                                            )}
                                                        </div>

                                                        <AnimatePresence initial={false}>
                                                            {isExpanded && fullMember && (
                                                                <motion.div
                                                                    key="member-perms-drawer"
                                                                    initial={{
                                                                        height: 0,
                                                                        opacity: 0,
                                                                    }}
                                                                    animate={{
                                                                        height: "auto",
                                                                        opacity: 1,
                                                                    }}
                                                                    exit={{ height: 0, opacity: 0 }}
                                                                    transition={{
                                                                        duration: 0.22,
                                                                        ease: VIEW_EASE,
                                                                    }}
                                                                    className="overflow-hidden"
                                                                >
                                                                    <div className="mt-4 pt-4 border-t border-[var(--border-subtle)] grid grid-cols-1 md:grid-cols-2 gap-5">
                                                                        {/* Assign Roles */}
                                                                        <div className="flex flex-col gap-2.5">
                                                                            <span className="text-xs font-semibold text-[var(--text-primary)]">
                                                                                {t(
                                                                                    "rooms.assignRolesLabel",
                                                                                )}
                                                                            </span>
                                                                            {activeRoom.roles
                                                                                .length === 0 ? (
                                                                                <p className="text-xs text-[var(--text-muted)]">
                                                                                    {t(
                                                                                        "rooms.noRolesCreatedYet",
                                                                                    )}
                                                                                </p>
                                                                            ) : (
                                                                                <div className="flex flex-col gap-2">
                                                                                    {activeRoom.roles.map(
                                                                                        (role) => {
                                                                                            const hasRole =
                                                                                                fullMember.roleIds.includes(
                                                                                                    role.id,
                                                                                                );
                                                                                            const toggleRole =
                                                                                                () => {
                                                                                                    const nextRoles =
                                                                                                        hasRole
                                                                                                            ? fullMember.roleIds.filter(
                                                                                                                  (
                                                                                                                      id,
                                                                                                                  ) =>
                                                                                                                      id !==
                                                                                                                      role.id,
                                                                                                              )
                                                                                                            : [
                                                                                                                  ...fullMember.roleIds,
                                                                                                                  role.id,
                                                                                                              ];
                                                                                                    void updateMemberAccess(
                                                                                                        activeRoom,
                                                                                                        fullMember,
                                                                                                        nextRoles,
                                                                                                        fullMember.userPermissions,
                                                                                                    );
                                                                                                };
                                                                                            return (
                                                                                                <div
                                                                                                    key={
                                                                                                        role.id
                                                                                                    }
                                                                                                    className="flex items-center justify-between gap-2 px-3 py-2 ui-inner bg-[var(--bg-inner)] border border-[var(--border-subtle)]"
                                                                                                >
                                                                                                    <span className="text-xs font-medium text-[var(--text-primary)]">
                                                                                                        {
                                                                                                            role.name
                                                                                                        }
                                                                                                    </span>
                                                                                                    <LirSwitch
                                                                                                        compact
                                                                                                        checked={
                                                                                                            hasRole
                                                                                                        }
                                                                                                        onToggle={
                                                                                                            toggleRole
                                                                                                        }
                                                                                                        ariaLabel={
                                                                                                            role.name
                                                                                                        }
                                                                                                    />
                                                                                                </div>
                                                                                            );
                                                                                        },
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>

                                                                        {/* Individual User Permission Overrides */}
                                                                        <div className="flex flex-col gap-2.5">
                                                                            <span className="text-xs font-semibold text-[var(--text-primary)]">
                                                                                {t(
                                                                                    "rooms.individualPermsLabel",
                                                                                )}
                                                                            </span>
                                                                            <div className="flex flex-col gap-2">
                                                                                {PERMISSION_KEYS.map(
                                                                                    (key) => {
                                                                                        const directOn =
                                                                                            fullMember
                                                                                                .userPermissions[
                                                                                                key
                                                                                            ];
                                                                                        const effectiveOn =
                                                                                            fullMember
                                                                                                .effectivePermissions[
                                                                                                key
                                                                                            ];
                                                                                        return (
                                                                                            <div
                                                                                                key={
                                                                                                    key
                                                                                                }
                                                                                                className="flex items-center justify-between gap-2 px-3 py-2 ui-inner bg-[var(--bg-inner)] border border-[var(--border-subtle)]"
                                                                                            >
                                                                                                <div className="min-w-0">
                                                                                                    <span className="text-xs text-[var(--text-primary)] block">
                                                                                                        {
                                                                                                            permLabels[
                                                                                                                key
                                                                                                            ]
                                                                                                        }
                                                                                                    </span>
                                                                                                    {!directOn &&
                                                                                                        effectiveOn && (
                                                                                                            <span className="text-[11px] text-[var(--accent-text)]">
                                                                                                                {t(
                                                                                                                    "rooms.inheritedFromRoleOrDefault",
                                                                                                                )}
                                                                                                            </span>
                                                                                                        )}
                                                                                                </div>
                                                                                                <LirSwitch
                                                                                                    compact
                                                                                                    checked={
                                                                                                        directOn
                                                                                                    }
                                                                                                    onToggle={() =>
                                                                                                        void updateMemberAccess(
                                                                                                            activeRoom,
                                                                                                            fullMember,
                                                                                                            fullMember.roleIds,
                                                                                                            {
                                                                                                                ...fullMember.userPermissions,
                                                                                                                [key]: !directOn,
                                                                                                            },
                                                                                                        )
                                                                                                    }
                                                                                                    ariaLabel={
                                                                                                        permLabels[
                                                                                                            key
                                                                                                        ]
                                                                                                    }
                                                                                                />
                                                                                            </div>
                                                                                        );
                                                                                    },
                                                                                )}
                                                                            </div>
                                                                        </div>
                                                                    </div>
                                                                </motion.div>
                                                            )}
                                                        </AnimatePresence>
                                                    </div>
                                                );
                                            })
                                        )}
                                    </div>
                                </motion.section>
                            )}

                            {/* SUB-TAB 3: GOVERNANCE & ROLES (Owner Only) */}
                            {roomSubTab === "governance" && isOwner && (
                                <motion.div
                                    key="room-subtab-governance"
                                    initial={{ opacity: 0, y: 8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -6 }}
                                    transition={{ duration: 0.2, ease: VIEW_EASE }}
                                    className="grid grid-cols-1 lg:grid-cols-2 gap-5"
                                >
                                    {/* Room Visibility & Default Permissions */}
                                    <section className="app-card ui-card card-ambient-glow border border-[var(--border-card)] p-5 flex flex-col gap-5">
                                        <h2 className="text-sm font-bold text-[var(--text-primary)] pb-3 border-b border-[var(--border-subtle)] flex items-center gap-2">
                                            <ShieldCheck className="w-4 h-4 text-[var(--accent-text)]" />
                                            <span>{t("rooms.roomSettingsTitle")}</span>
                                        </h2>

                                        <div className="flex flex-col gap-2">
                                            <span className="text-xs font-medium text-[var(--text-secondary)]">
                                                {t("rooms.visibilityLabel")}
                                            </span>
                                            <div className="grid grid-cols-2 gap-1 p-1 ui-control bg-[var(--bg-inner)] border border-[var(--border-subtle)]">
                                                {(["friends", "invite"] as const).map((vis) => {
                                                    const isActive = activeRoom.visibility === vis;
                                                    return (
                                                        <motion.button
                                                            key={vis}
                                                            type="button"
                                                            whileTap={{ scale: 0.97 }}
                                                            onClick={() =>
                                                                void updateRoomSettings(
                                                                    activeRoom,
                                                                    { visibility: vis },
                                                                    ownerMembersList,
                                                                )
                                                            }
                                                            className={`relative flex items-center justify-center gap-1.5 px-3 py-2 ui-control text-xs font-semibold cursor-pointer transition-colors ${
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
                                                                    layoutId="roomVisibilityPill"
                                                                    transition={SPRING_PILL}
                                                                    className="absolute inset-0 ui-control"
                                                                    style={{
                                                                        backgroundColor:
                                                                            "var(--btn-primary-bg)",
                                                                    }}
                                                                />
                                                            )}
                                                            {vis === "friends" ? (
                                                                <Globe className="relative z-10 w-3.5 h-3.5" />
                                                            ) : (
                                                                <Lock className="relative z-10 w-3.5 h-3.5" />
                                                            )}
                                                            <span className="relative z-10">
                                                                {vis === "friends"
                                                                    ? t("rooms.visibilityFriends")
                                                                    : t("rooms.visibilityInvite")}
                                                            </span>
                                                        </motion.button>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        <div className="flex items-center justify-between gap-3 pt-3 border-t border-[var(--border-subtle)]">
                                            <div>
                                                <p className="text-xs font-semibold text-[var(--text-primary)]">
                                                    {t("rooms.inviteCodeTitle")}
                                                </p>
                                                <p className="text-xs font-mono font-semibold text-[var(--accent-text)] mt-0.5 tracking-wider">
                                                    {activeRoom.inviteCode}
                                                </p>
                                            </div>
                                            <motion.button
                                                type="button"
                                                whileTap={{ scale: 0.95 }}
                                                onClick={() =>
                                                    void updateRoomSettings(
                                                        activeRoom,
                                                        { regenerateInviteCode: true },
                                                        ownerMembersList,
                                                    ).then(() =>
                                                        showToast(
                                                            "success",
                                                            t("rooms.inviteCodeRegenerated"),
                                                        ),
                                                    )
                                                }
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 ui-control bg-[var(--bg-inner)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] transition-colors cursor-pointer"
                                            >
                                                <RefreshCw className="w-3.5 h-3.5" />
                                                <span>{t("rooms.regenerateInviteBtn")}</span>
                                            </motion.button>
                                        </div>

                                        <div className="flex flex-col gap-3 pt-3 border-t border-[var(--border-subtle)]">
                                            <div>
                                                <p className="text-xs font-semibold text-[var(--text-primary)]">
                                                    {t("rooms.defaultPermsTitle")}
                                                </p>
                                                <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-relaxed">
                                                    {t("rooms.defaultPermsDesc")}
                                                </p>
                                            </div>
                                            <div className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] ui-inner bg-[var(--bg-inner)]">
                                                {PERMISSION_KEYS.map((key) => (
                                                    <div
                                                        key={key}
                                                        className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                                                    >
                                                        <span className="text-xs font-medium text-[var(--text-primary)]">
                                                            {permLabels[key]}
                                                        </span>
                                                        <LirSwitch
                                                            checked={
                                                                activeRoom.defaultPermissions[key]
                                                            }
                                                            onToggle={() =>
                                                                void updateRoomSettings(
                                                                    activeRoom,
                                                                    {
                                                                        defaultPermissions: {
                                                                            ...activeRoom.defaultPermissions,
                                                                            [key]: !activeRoom
                                                                                .defaultPermissions[
                                                                                key
                                                                            ],
                                                                        },
                                                                    },
                                                                    ownerMembersList,
                                                                )
                                                            }
                                                            ariaLabel={permLabels[key]}
                                                        />
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    </section>

                                    {/* Custom Roles Manager */}
                                    <section className="app-card ui-card card-ambient-glow border border-[var(--border-card)] p-5 flex flex-col gap-5">
                                        <h2 className="text-sm font-bold text-[var(--text-primary)] pb-3 border-b border-[var(--border-subtle)] flex items-center gap-2">
                                            <Shield className="w-4 h-4 text-[var(--accent-text)]" />
                                            <span>{t("rooms.rolesTitle")}</span>
                                        </h2>

                                        <form
                                            onSubmit={handleCreateRole}
                                            className="flex flex-col gap-3 pb-4 border-b border-[var(--border-subtle)]"
                                        >
                                            <div className="flex items-center gap-2">
                                                <input
                                                    type="text"
                                                    value={newRoleName}
                                                    onChange={(e) => setNewRoleName(e.target.value)}
                                                    placeholder={t("rooms.newRoleNamePlaceholder")}
                                                    className="flex-1 px-3 py-2 ui-input bg-[var(--bg-input)] border border-[var(--border-input)] text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-border)]"
                                                />
                                                <motion.button
                                                    type="submit"
                                                    whileTap={{ scale: 0.95 }}
                                                    disabled={!newRoleName.trim()}
                                                    className="btn-accent px-3.5 py-2 ui-control text-xs font-semibold cursor-pointer disabled:opacity-40"
                                                >
                                                    {t("rooms.createRoleBtn")}
                                                </motion.button>
                                            </div>
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                {PERMISSION_KEYS.map((key) => (
                                                    <div
                                                        key={key}
                                                        className="flex items-center justify-between gap-2 px-3 py-2 ui-inner bg-[var(--bg-inner)] border border-[var(--border-subtle)]"
                                                    >
                                                        <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                                                            {permLabels[key]}
                                                        </span>
                                                        <LirSwitch
                                                            compact
                                                            checked={newRolePerms[key]}
                                                            onToggle={() =>
                                                                setNewRolePerms((prev) => ({
                                                                    ...prev,
                                                                    [key]: !prev[key],
                                                                }))
                                                            }
                                                            ariaLabel={permLabels[key]}
                                                        />
                                                    </div>
                                                ))}
                                            </div>
                                        </form>

                                        {activeRoom.roles.length === 0 ? (
                                            <p className="text-xs text-[var(--text-muted)] py-2">
                                                {t("rooms.noRolesCreatedYet")}
                                            </p>
                                        ) : (
                                            <div className="flex flex-col gap-3">
                                                <AnimatePresence initial={false}>
                                                    {activeRoom.roles.map((role) => (
                                                        <motion.div
                                                            key={role.id}
                                                            layout
                                                            initial={{ opacity: 0, y: 6 }}
                                                            animate={{ opacity: 1, y: 0 }}
                                                            exit={{ opacity: 0, scale: 0.96 }}
                                                            transition={{ duration: 0.18 }}
                                                            className="p-3.5 ui-inner bg-[var(--bg-inner)] border border-[var(--border-subtle)] flex flex-col gap-2.5"
                                                        >
                                                            <div className="flex items-center justify-between gap-2">
                                                                <span className="text-xs font-bold text-[var(--text-primary)]">
                                                                    {role.name}
                                                                </span>
                                                                <motion.button
                                                                    type="button"
                                                                    whileTap={{ scale: 0.88 }}
                                                                    onClick={() =>
                                                                        void handleDeleteRole(
                                                                            role.id,
                                                                        )
                                                                    }
                                                                    className="p-1 ui-control text-[var(--text-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                                                                    title={t("rooms.deleteRoleBtn")}
                                                                >
                                                                    <Trash2 className="w-3.5 h-3.5" />
                                                                </motion.button>
                                                            </div>
                                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                                                {PERMISSION_KEYS.map((key) => (
                                                                    <div
                                                                        key={key}
                                                                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 ui-control bg-[var(--bg-card)] border border-[var(--border-subtle)]"
                                                                    >
                                                                        <span className="text-[11px] text-[var(--text-secondary)]">
                                                                            {permLabels[key]}
                                                                        </span>
                                                                        <LirSwitch
                                                                            compact
                                                                            checked={
                                                                                role.permissions[key]
                                                                            }
                                                                            onToggle={() =>
                                                                                void handleToggleRolePerm(
                                                                                    role.id,
                                                                                    key,
                                                                                )
                                                                            }
                                                                            ariaLabel={
                                                                                permLabels[key]
                                                                            }
                                                                        />
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        </motion.div>
                                                    ))}
                                                </AnimatePresence>
                                            </div>
                                        )}
                                    </section>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </motion.div>
                )}

                {/* ---------------------------------------------------------
                    STATE 4: SIGNED-IN LOBBY
                   --------------------------------------------------------- */}
                {viewStateKey === "lobby" && profile && (
                    <motion.div
                        key="rooms-lobby"
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.24, ease: VIEW_EASE }}
                        className="flex-1 flex flex-col gap-5 w-full"
                    >
                        {/* Frameless Lir Studio Header (Matches Soundboard / VoiceChanger / Makara / External Source) */}
                        <div
                            data-tour="rooms-panel"
                            className="flex flex-wrap items-center justify-between gap-4"
                        >
                            <div className="flex items-center gap-3.5 min-w-0">
                                <motion.div
                                    whileHover={{ scale: 1.05 }}
                                    transition={SPRING_CARD}
                                    className="w-11 h-11 ui-inner bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-center overflow-hidden shrink-0"
                                >
                                    {profile.photoURL ? (
                                        <img
                                            src={profile.photoURL}
                                            alt={profile.displayName}
                                            referrerPolicy="no-referrer"
                                            className="w-full h-full object-cover"
                                        />
                                    ) : (
                                        <span className="text-sm font-bold text-[var(--accent-text)]">
                                            {profile.displayName.slice(0, 1).toUpperCase()}
                                        </span>
                                    )}
                                </motion.div>
                                <div className="min-w-0">
                                    <h1 className="text-lg font-bold text-[var(--text-primary)] tracking-tight truncate">
                                        {profile.displayName}
                                    </h1>
                                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)] mt-0.5">
                                        <span>{t("rooms.friendCodeLabel")}:</span>
                                        <motion.button
                                            type="button"
                                            whileTap={{ scale: 0.95 }}
                                            onClick={() =>
                                                handleCopy("friendCode", profile.friendCode)
                                            }
                                            className="inline-flex items-center gap-1.5 px-2 py-0.5 ui-control bg-[var(--accent-subtle)] border border-[var(--accent-border)] font-mono font-semibold text-[var(--accent-text)] hover:brightness-110 transition-all cursor-pointer"
                                        >
                                            <span>{profile.friendCode}</span>
                                            <AnimatePresence mode="wait">
                                                {copiedKey === "friendCode" ? (
                                                    <motion.span
                                                        key="fc-check"
                                                        initial={{ scale: 0.7, opacity: 0 }}
                                                        animate={{ scale: 1, opacity: 1 }}
                                                        exit={{ scale: 0.7, opacity: 0 }}
                                                    >
                                                        <Check className="w-3 h-3" />
                                                    </motion.span>
                                                ) : (
                                                    <motion.span
                                                        key="fc-copy"
                                                        initial={{ scale: 0.7, opacity: 0 }}
                                                        animate={{ scale: 1, opacity: 1 }}
                                                        exit={{ scale: 0.7, opacity: 0 }}
                                                    >
                                                        <Copy className="w-3 h-3" />
                                                    </motion.span>
                                                )}
                                            </AnimatePresence>
                                        </motion.button>
                                    </div>
                                </div>
                            </div>

                            {/* Right Studio Controls */}
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <form
                                    onSubmit={handleJoinByCode}
                                    className="flex items-center gap-1 p-1 ui-control bg-[var(--bg-island)] border border-[var(--border-subtle)]"
                                >
                                    <KeyRound className="w-3.5 h-3.5 text-[var(--text-muted)] ml-2 shrink-0" />
                                    <input
                                        type="text"
                                        value={joinCodeInput}
                                        onChange={(e) =>
                                            setJoinCodeInput(e.target.value.toUpperCase())
                                        }
                                        placeholder={t("rooms.enterRoomCodePlaceholder")}
                                        className="w-32 sm:w-40 px-2 py-1 bg-transparent text-xs font-mono text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
                                    />
                                    <motion.button
                                        type="submit"
                                        whileTap={{ scale: 0.94 }}
                                        disabled={isJoiningByCode || !joinCodeInput.trim()}
                                        className="px-3 py-1 ui-control bg-[var(--bg-inner)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-primary)] transition-colors cursor-pointer disabled:opacity-40"
                                    >
                                        {t("rooms.joinByCodeBtn")}
                                    </motion.button>
                                </form>

                                <motion.button
                                    type="button"
                                    whileHover={{ scale: 1.02 }}
                                    whileTap={{ scale: 0.95 }}
                                    onClick={() => setIsCreateModalOpen(true)}
                                    className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 ui-control text-xs font-semibold cursor-pointer"
                                >
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>{t("rooms.createRoomBtn")}</span>
                                </motion.button>

                                <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.92 }}
                                    onClick={() => void signOutFirebase()}
                                    title={t("rooms.signOutBtn")}
                                    className="p-2 ui-control bg-[var(--bg-island)] hover:bg-rose-500/12 border border-[var(--border-subtle)] hover:border-rose-500/35 text-[var(--text-secondary)] hover:text-rose-500 transition-colors cursor-pointer"
                                >
                                    <LogOut className="w-4 h-4" />
                                </motion.button>
                            </div>
                        </div>

                        <ToastBanner toast={toast} onClose={() => setToast(null)} />

                        {/* Segmented Lobby Switcher with Spring Pill */}
                        <div className="inline-flex flex-wrap items-center p-1 ui-control bg-[var(--bg-island)] border border-[var(--border-subtle)] gap-1 self-start">
                            {(
                                [
                                    {
                                        id: "rooms" as const,
                                        icon: Volume2,
                                        label: `${t("rooms.tabMyRooms")} (${
                                            ownedRooms.length + joinedRooms.length
                                        })`,
                                    },
                                    {
                                        id: "friendRooms" as const,
                                        icon: Globe,
                                        label: `${t("rooms.tabFriendRooms")} (${
                                            friendPublicRooms.length
                                        })`,
                                    },
                                    {
                                        id: "friends" as const,
                                        icon: Users,
                                        label: `${t("rooms.tabFriends")} (${friends.length}${
                                            incomingRequests.length > 0
                                                ? ` · +${incomingRequests.length}`
                                                : ""
                                        })`,
                                    },
                                ] as const
                            ).map((tab) => {
                                const Icon = tab.icon;
                                const isActive = lobbyTab === tab.id;
                                return (
                                    <motion.button
                                        key={tab.id}
                                        type="button"
                                        whileTap={{ scale: 0.96 }}
                                        onClick={() => setLobbyTab(tab.id)}
                                        className={`relative flex items-center gap-1.5 px-3.5 py-1.5 ui-control text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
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
                                                layoutId="roomsLobbyTabPill"
                                                transition={SPRING_PILL}
                                                className="absolute inset-0 ui-control"
                                                style={{
                                                    backgroundColor: "var(--btn-primary-bg)",
                                                }}
                                            />
                                        )}
                                        <Icon className="relative z-10 w-3.5 h-3.5" />
                                        <span className="relative z-10 tabular-nums">
                                            {tab.label}
                                        </span>
                                    </motion.button>
                                );
                            })}
                        </div>

                        {/* Lobby Panel Content */}
                        <AnimatePresence mode="wait">
                            {/* TAB 1: MY & JOINED ROOMS */}
                            {lobbyTab === "rooms" && (
                                <motion.div
                                    key="lobby-tab-rooms"
                                    initial={{ opacity: 0, y: 8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -6 }}
                                    transition={{ duration: 0.2, ease: VIEW_EASE }}
                                    className="grid grid-cols-1 lg:grid-cols-2 gap-5"
                                >
                                    {/* Owned Rooms */}
                                    <section className="app-card ui-card card-ambient-glow border border-[var(--border-card)] p-5 flex flex-col gap-3">
                                        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
                                            <h2 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                                                <Crown className="w-4 h-4 text-[var(--accent-text)]" />
                                                <span>{t("rooms.ownedRoomsHeading")}</span>
                                            </h2>
                                            <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
                                                {ownedRooms.length}
                                            </span>
                                        </div>

                                        {ownedRooms.length === 0 ? (
                                            <div className="py-8 text-center flex flex-col items-center gap-2.5">
                                                <div className="w-10 h-10 ui-inner bg-[var(--bg-inner)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-muted)]">
                                                    <Volume2 className="w-4 h-4" />
                                                </div>
                                                <p className="text-xs text-[var(--text-muted)] max-w-xs leading-relaxed">
                                                    {t("rooms.noOwnedRooms")}
                                                </p>
                                            </div>
                                        ) : (
                                            <div className="flex flex-col gap-2">
                                                {ownedRooms.map((room, idx) => (
                                                    <motion.div
                                                        key={room.id}
                                                        initial={{ opacity: 0, y: 6 }}
                                                        animate={{ opacity: 1, y: 0 }}
                                                        transition={{
                                                            duration: 0.2,
                                                            delay: idx * 0.03,
                                                            ease: VIEW_EASE,
                                                        }}
                                                        className="p-3 ui-inner bg-[var(--bg-inner)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-subtle)] hover:border-[var(--border-hover)] flex items-center justify-between gap-3 transition-colors"
                                                    >
                                                        <div className="flex items-center gap-3 min-w-0">
                                                            <div className="w-9 h-9 ui-control bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                                                                {room.visibility === "friends" ? (
                                                                    <Globe className="w-4 h-4" />
                                                                ) : (
                                                                    <Lock className="w-4 h-4" />
                                                                )}
                                                            </div>
                                                            <div className="min-w-0">
                                                                <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                                                                    {room.name}
                                                                </p>
                                                                <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 truncate">
                                                                    {room.visibility === "friends"
                                                                        ? t("rooms.visibilityFriends")
                                                                        : t("rooms.visibilityInvite")}{" "}
                                                                    ·{" "}
                                                                    <span className="font-mono text-[var(--accent-text)]">
                                                                        {room.inviteCode}
                                                                    </span>
                                                                </p>
                                                            </div>
                                                        </div>
                                                        <motion.button
                                                            type="button"
                                                            whileTap={{ scale: 0.94 }}
                                                            onClick={() => {
                                                                setRoomSubTab("sounds");
                                                                setActiveRoomId(room.id);
                                                            }}
                                                            className="btn-accent px-3.5 py-1.5 ui-control text-xs font-semibold cursor-pointer shrink-0"
                                                        >
                                                            {t("rooms.openRoomBtn")}
                                                        </motion.button>
                                                    </motion.div>
                                                ))}
                                            </div>
                                        )}
                                    </section>

                                    {/* Joined Rooms */}
                                    <section className="app-card ui-card card-ambient-glow border border-[var(--border-card)] p-5 flex flex-col gap-3">
                                        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
                                            <h2 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                                                <Volume2 className="w-4 h-4 text-[var(--accent-text)]" />
                                                <span>{t("rooms.joinedRoomsHeading")}</span>
                                            </h2>
                                            <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
                                                {joinedRooms.length}
                                            </span>
                                        </div>

                                        {joinedRooms.length === 0 ? (
                                            <div className="py-8 text-center flex flex-col items-center gap-2.5">
                                                <div className="w-10 h-10 ui-inner bg-[var(--bg-inner)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-muted)]">
                                                    <KeyRound className="w-4 h-4" />
                                                </div>
                                                <p className="text-xs text-[var(--text-muted)] max-w-xs leading-relaxed">
                                                    {t("rooms.noJoinedRooms")}
                                                </p>
                                            </div>
                                        ) : (
                                            <div className="flex flex-col gap-2">
                                                {joinedRooms.map((ref, idx) => (
                                                    <motion.div
                                                        key={ref.roomId}
                                                        initial={{ opacity: 0, y: 6 }}
                                                        animate={{ opacity: 1, y: 0 }}
                                                        transition={{
                                                            duration: 0.2,
                                                            delay: idx * 0.03,
                                                            ease: VIEW_EASE,
                                                        }}
                                                        className="p-3 ui-inner bg-[var(--bg-inner)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-subtle)] hover:border-[var(--border-hover)] flex items-center justify-between gap-3 transition-colors"
                                                    >
                                                        <div className="flex items-center gap-3 min-w-0">
                                                            <div className="w-9 h-9 ui-control bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-secondary)] flex items-center justify-center shrink-0">
                                                                <AudioLines className="w-4 h-4" />
                                                            </div>
                                                            <div className="min-w-0">
                                                                <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                                                                    {ref.roomName}
                                                                </p>
                                                                <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 truncate">
                                                                    {t("rooms.ownerLabel")}:{" "}
                                                                    {ref.ownerName}
                                                                </p>
                                                            </div>
                                                        </div>
                                                        <motion.button
                                                            type="button"
                                                            whileTap={{ scale: 0.94 }}
                                                            onClick={() => {
                                                                setRoomSubTab("sounds");
                                                                setActiveRoomId(ref.roomId);
                                                            }}
                                                            className="px-3.5 py-1.5 ui-control bg-[var(--bg-card)] hover:bg-[var(--accent-subtle)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] text-xs font-semibold text-[var(--text-primary)] hover:text-[var(--accent-text)] transition-colors cursor-pointer shrink-0"
                                                        >
                                                            {t("rooms.openRoomBtn")}
                                                        </motion.button>
                                                    </motion.div>
                                                ))}
                                            </div>
                                        )}
                                    </section>
                                </motion.div>
                            )}

                            {/* TAB 2: FRIENDS' PUBLIC ROOMS */}
                            {lobbyTab === "friendRooms" && (
                                <motion.section
                                    key="lobby-tab-friendRooms"
                                    initial={{ opacity: 0, y: 8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -6 }}
                                    transition={{ duration: 0.2, ease: VIEW_EASE }}
                                    className="app-card ui-card card-ambient-glow border border-[var(--border-card)] p-5 flex flex-col gap-4"
                                >
                                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
                                        <h2 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                                            <Globe className="w-4 h-4 text-[var(--accent-text)]" />
                                            <span>{t("rooms.friendPublicRoomsHeading")}</span>
                                        </h2>
                                        <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
                                            {friendPublicRooms.length}
                                        </span>
                                    </div>

                                    {friendPublicRooms.length === 0 ? (
                                        <div className="py-10 text-center flex flex-col items-center gap-2.5">
                                            <div className="w-11 h-11 ui-inner bg-[var(--bg-inner)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-muted)]">
                                                <Globe className="w-5 h-5" />
                                            </div>
                                            <p className="text-xs text-[var(--text-muted)] max-w-sm leading-relaxed">
                                                {t("rooms.noFriendPublicRooms")}
                                            </p>
                                        </div>
                                    ) : (
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                                            {friendPublicRooms.map((summary, idx) => (
                                                <motion.div
                                                    key={summary.roomId}
                                                    initial={{ opacity: 0, y: 8 }}
                                                    animate={{ opacity: 1, y: 0 }}
                                                    whileHover={{ y: -2 }}
                                                    transition={{
                                                        ...SPRING_CARD,
                                                        delay: Math.min(idx * 0.03, 0.12),
                                                    }}
                                                    className="p-4 ui-inner bg-[var(--bg-inner)] border border-[var(--border-subtle)] hover:border-[var(--border-hover)] flex items-center justify-between gap-3 transition-colors"
                                                >
                                                    <div className="flex items-center gap-3 min-w-0">
                                                        <div className="w-10 h-10 ui-control bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                                                            <Volume2 className="w-4 h-4" />
                                                        </div>
                                                        <div className="min-w-0">
                                                            <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                                                                {summary.name}
                                                            </p>
                                                            <p className="text-xs text-[var(--text-secondary)] mt-0.5 truncate">
                                                                {summary.ownerName} ·{" "}
                                                                <span className="font-mono tabular-nums text-[var(--accent-text)]">
                                                                    {t("rooms.soundCount", {
                                                                        count: summary.soundCount,
                                                                    })}
                                                                </span>
                                                                {summary.description
                                                                    ? ` · ${summary.description}`
                                                                    : ""}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <motion.button
                                                        type="button"
                                                        whileTap={{ scale: 0.94 }}
                                                        onClick={() =>
                                                            void handleOpenFriendRoom(summary)
                                                        }
                                                        className="btn-accent px-3.5 py-1.5 ui-control text-xs font-semibold cursor-pointer shrink-0"
                                                    >
                                                        {t("rooms.enterRoomBtn")}
                                                    </motion.button>
                                                </motion.div>
                                            ))}
                                        </div>
                                    )}
                                </motion.section>
                            )}

                            {/* TAB 3: FRIENDS & REQUESTS */}
                            {lobbyTab === "friends" && (
                                <motion.div
                                    key="lobby-tab-friends"
                                    initial={{ opacity: 0, y: 8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -6 }}
                                    transition={{ duration: 0.2, ease: VIEW_EASE }}
                                    className="grid grid-cols-1 lg:grid-cols-2 gap-5"
                                >
                                    {/* Add Friend & Pending Requests */}
                                    <section className="app-card ui-card card-ambient-glow border border-[var(--border-card)] p-5 flex flex-col gap-4">
                                        <h2 className="text-sm font-bold text-[var(--text-primary)] pb-3 border-b border-[var(--border-subtle)] flex items-center gap-2">
                                            <UserPlus className="w-4 h-4 text-[var(--accent-text)]" />
                                            <span>{t("rooms.addFriendHeading")}</span>
                                        </h2>

                                        <form
                                            onSubmit={handleSendFriendRequest}
                                            className="flex items-center gap-2"
                                        >
                                            <input
                                                type="text"
                                                value={friendCodeInput}
                                                onChange={(e) =>
                                                    setFriendCodeInput(e.target.value.toUpperCase())
                                                }
                                                placeholder={t("rooms.friendCodePlaceholder")}
                                                className="flex-1 px-3 py-2 ui-input bg-[var(--bg-input)] border border-[var(--border-input)] text-xs font-mono text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-border)]"
                                            />
                                            <motion.button
                                                type="submit"
                                                whileTap={{ scale: 0.95 }}
                                                disabled={
                                                    isSendingFriendReq || !friendCodeInput.trim()
                                                }
                                                className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 ui-control text-xs font-semibold cursor-pointer disabled:opacity-40"
                                            >
                                                <UserPlus className="w-3.5 h-3.5" />
                                                <span>{t("rooms.sendFriendReqBtn")}</span>
                                            </motion.button>
                                        </form>

                                        <AnimatePresence initial={false}>
                                            {incomingRequests.length > 0 && (
                                                <motion.div
                                                    initial={{ opacity: 0, height: 0 }}
                                                    animate={{ opacity: 1, height: "auto" }}
                                                    exit={{ opacity: 0, height: 0 }}
                                                    className="flex flex-col gap-2 pt-3 border-t border-[var(--border-subtle)] overflow-hidden"
                                                >
                                                    <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                                                        {t("rooms.incomingRequestsHeading")}
                                                    </h3>
                                                    <div className="flex flex-col gap-2">
                                                        {incomingRequests.map((req) => (
                                                            <motion.div
                                                                key={req.id}
                                                                layout
                                                                initial={{ opacity: 0, y: 4 }}
                                                                animate={{ opacity: 1, y: 0 }}
                                                                exit={{ opacity: 0, x: -10 }}
                                                                className="p-2.5 ui-inner bg-[var(--bg-inner)] border border-[var(--border-subtle)] flex items-center justify-between gap-2"
                                                            >
                                                                <div className="min-w-0">
                                                                    <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                                                                        {req.fromName}
                                                                    </p>
                                                                    <p className="text-[11px] font-mono text-[var(--text-muted)]">
                                                                        {req.fromFriendCode}
                                                                    </p>
                                                                </div>
                                                                <div className="flex items-center gap-1.5 shrink-0">
                                                                    <motion.button
                                                                        type="button"
                                                                        whileTap={{ scale: 0.92 }}
                                                                        onClick={() =>
                                                                            void respondFriendRequest(
                                                                                req,
                                                                                true,
                                                                            )
                                                                        }
                                                                        className="btn-accent px-2.5 py-1 ui-control text-[11px] font-semibold cursor-pointer"
                                                                    >
                                                                        {t("rooms.acceptBtn")}
                                                                    </motion.button>
                                                                    <motion.button
                                                                        type="button"
                                                                        whileTap={{ scale: 0.92 }}
                                                                        onClick={() =>
                                                                            void respondFriendRequest(
                                                                                req,
                                                                                false,
                                                                            )
                                                                        }
                                                                        className="px-2.5 py-1 ui-control bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] cursor-pointer"
                                                                    >
                                                                        {t("rooms.rejectBtn")}
                                                                    </motion.button>
                                                                </div>
                                                            </motion.div>
                                                        ))}
                                                    </div>
                                                </motion.div>
                                            )}
                                        </AnimatePresence>

                                        <AnimatePresence initial={false}>
                                            {outgoingRequests.length > 0 && (
                                                <motion.div
                                                    initial={{ opacity: 0, height: 0 }}
                                                    animate={{ opacity: 1, height: "auto" }}
                                                    exit={{ opacity: 0, height: 0 }}
                                                    className="flex flex-col gap-2 pt-3 border-t border-[var(--border-subtle)] overflow-hidden"
                                                >
                                                    <h3 className="text-xs font-semibold text-[var(--text-secondary)]">
                                                        {t("rooms.outgoingRequestsHeading")}
                                                    </h3>
                                                    <div className="divide-y divide-[var(--border-subtle)]">
                                                        {outgoingRequests.map((req) => (
                                                            <div
                                                                key={req.id}
                                                                className="py-2 flex items-center justify-between gap-2"
                                                            >
                                                                <span className="text-xs text-[var(--text-primary)] truncate">
                                                                    {req.toName} (
                                                                    <span className="font-mono text-[var(--text-muted)]">
                                                                        {req.toFriendCode}
                                                                    </span>
                                                                    )
                                                                </span>
                                                                <motion.button
                                                                    type="button"
                                                                    whileTap={{ scale: 0.92 }}
                                                                    onClick={() =>
                                                                        void cancelFriendRequest(
                                                                            req.id,
                                                                        )
                                                                    }
                                                                    className="text-[11px] text-[var(--text-muted)] hover:text-rose-500 transition-colors cursor-pointer"
                                                                >
                                                                    {t("common.cancel")}
                                                                </motion.button>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </motion.div>
                                            )}
                                        </AnimatePresence>
                                    </section>

                                    {/* Friends Directory */}
                                    <section className="app-card ui-card card-ambient-glow border border-[var(--border-card)] p-5 flex flex-col gap-3">
                                        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
                                            <h2 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                                                <Users className="w-4 h-4 text-[var(--accent-text)]" />
                                                <span>{t("rooms.friendsListHeading")}</span>
                                            </h2>
                                            <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
                                                {friends.length}
                                            </span>
                                        </div>

                                        {friends.length === 0 ? (
                                            <div className="py-8 text-center flex flex-col items-center gap-2.5">
                                                <div className="w-10 h-10 ui-inner bg-[var(--bg-inner)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-muted)]">
                                                    <Users className="w-4 h-4" />
                                                </div>
                                                <p className="text-xs text-[var(--text-muted)] max-w-xs leading-relaxed">
                                                    {t("rooms.noFriendsYet")}
                                                </p>
                                            </div>
                                        ) : (
                                            <div className="flex flex-col gap-2">
                                                <AnimatePresence initial={false}>
                                                    {friends.map((friend) => (
                                                        <motion.div
                                                            key={friend.uid}
                                                            layout
                                                            initial={{ opacity: 0, y: 6 }}
                                                            animate={{ opacity: 1, y: 0 }}
                                                            exit={{ opacity: 0, x: -10 }}
                                                            className="p-2.5 ui-inner bg-[var(--bg-inner)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-subtle)] flex items-center justify-between gap-3 transition-colors"
                                                        >
                                                            <div className="flex items-center gap-3 min-w-0">
                                                                {friend.photoURL ? (
                                                                    <img
                                                                        src={friend.photoURL}
                                                                        alt=""
                                                                        referrerPolicy="no-referrer"
                                                                        className="w-9 h-9 ui-control object-cover border border-[var(--border-subtle)] shrink-0"
                                                                    />
                                                                ) : (
                                                                    <div className="w-9 h-9 ui-control bg-[var(--bg-card)] border border-[var(--border-subtle)] flex items-center justify-center text-xs font-bold text-[var(--text-primary)] shrink-0">
                                                                        {friend.displayName
                                                                            .slice(0, 1)
                                                                            .toUpperCase()}
                                                                    </div>
                                                                )}
                                                                <div className="min-w-0">
                                                                    <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                                                                        {friend.displayName}
                                                                    </p>
                                                                    <p className="text-[11px] font-mono text-[var(--text-muted)]">
                                                                        {friend.friendCode}
                                                                    </p>
                                                                </div>
                                                            </div>

                                                            <motion.button
                                                                type="button"
                                                                whileTap={{ scale: 0.88 }}
                                                                onClick={() =>
                                                                    void removeFriend(
                                                                        profile.uid,
                                                                        friend.uid,
                                                                    ).then(() =>
                                                                        showToast(
                                                                            "info",
                                                                            t(
                                                                                "rooms.friendRemovedToast",
                                                                            ),
                                                                        ),
                                                                    )
                                                                }
                                                                title={t("rooms.removeFriendBtn")}
                                                                className="p-2 ui-control bg-[var(--bg-card)] hover:bg-rose-500/12 border border-[var(--border-subtle)] hover:border-rose-500/35 text-[var(--text-muted)] hover:text-rose-500 transition-colors cursor-pointer shrink-0"
                                                            >
                                                                <UserMinus className="w-3.5 h-3.5" />
                                                            </motion.button>
                                                        </motion.div>
                                                    ))}
                                                </AnimatePresence>
                                            </div>
                                        )}
                                    </section>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* -------------------------------------------------------------
                SHARED MODALS (Animated with Spring Physics & Lir Tokens)
               ------------------------------------------------------------- */}

            {/* 1. Create Room Modal */}
            <AnimatePresence>
                {isCreateModalOpen && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm"
                        style={{ backgroundColor: "var(--modal-backdrop)" }}
                    >
                        <motion.form
                            onSubmit={handleCreateRoom}
                            initial={{ opacity: 0, scale: 0.95, y: 10 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: 8 }}
                            transition={SPRING_CARD}
                            className="w-full max-w-md bg-[var(--bg-modal)] border border-[var(--border-card)] ui-modal p-6 flex flex-col gap-4"
                        >
                            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
                                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                                    {t("rooms.createModalTitle")}
                                </h3>
                                <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.88 }}
                                    onClick={() => setIsCreateModalOpen(false)}
                                    className="p-1.5 ui-control text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-inner)] transition-colors cursor-pointer"
                                >
                                    <X className="w-4 h-4" />
                                </motion.button>
                            </div>

                            <div className="flex flex-col gap-3.5">
                                <div className="flex flex-col gap-1.5">
                                    <label className="text-xs font-medium text-[var(--text-secondary)]">
                                        {t("rooms.roomNameLabel")}
                                    </label>
                                    <input
                                        autoFocus
                                        required
                                        type="text"
                                        value={newRoomName}
                                        onChange={(e) => setNewRoomName(e.target.value)}
                                        placeholder={t("rooms.roomNamePlaceholder")}
                                        className="w-full px-3 py-2 ui-input bg-[var(--bg-input)] border border-[var(--border-input)] text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-border)]"
                                    />
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <label className="text-xs font-medium text-[var(--text-secondary)]">
                                        {t("rooms.roomDescLabel")}
                                    </label>
                                    <input
                                        type="text"
                                        value={newRoomDesc}
                                        onChange={(e) => setNewRoomDesc(e.target.value)}
                                        placeholder={t("rooms.roomDescPlaceholder")}
                                        className="w-full px-3 py-2 ui-input bg-[var(--bg-input)] border border-[var(--border-input)] text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-border)]"
                                    />
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <label className="text-xs font-medium text-[var(--text-secondary)]">
                                        {t("rooms.visibilityLabel")}
                                    </label>
                                    <div className="grid grid-cols-2 gap-1 p-1 ui-control bg-[var(--bg-inner)] border border-[var(--border-subtle)]">
                                        {(["friends", "invite"] as const).map((vis) => {
                                            const isActive = newRoomVisibility === vis;
                                            return (
                                                <motion.button
                                                    key={vis}
                                                    type="button"
                                                    whileTap={{ scale: 0.97 }}
                                                    onClick={() => setNewRoomVisibility(vis)}
                                                    className={`relative flex items-center justify-center gap-1.5 px-3 py-2 ui-control text-xs font-semibold cursor-pointer transition-colors ${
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
                                                            layoutId="createRoomVisibilityPill"
                                                            transition={SPRING_PILL}
                                                            className="absolute inset-0 ui-control"
                                                            style={{
                                                                backgroundColor:
                                                                    "var(--btn-primary-bg)",
                                                            }}
                                                        />
                                                    )}
                                                    {vis === "friends" ? (
                                                        <Globe className="relative z-10 w-3.5 h-3.5" />
                                                    ) : (
                                                        <Lock className="relative z-10 w-3.5 h-3.5" />
                                                    )}
                                                    <span className="relative z-10">
                                                        {vis === "friends"
                                                            ? t("rooms.visibilityFriends")
                                                            : t("rooms.visibilityInvite")}
                                                    </span>
                                                </motion.button>
                                            );
                                        })}
                                    </div>
                                </div>

                                <div className="flex flex-col gap-2 pt-2 border-t border-[var(--border-subtle)]">
                                    <span className="text-xs font-semibold text-[var(--text-secondary)]">
                                        {t("rooms.defaultPermsTitle")}
                                    </span>
                                    <div className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] ui-inner bg-[var(--bg-inner)]">
                                        {PERMISSION_KEYS.map((key) => (
                                            <div
                                                key={key}
                                                className="px-3 py-2 flex items-center justify-between gap-3"
                                            >
                                                <span className="text-xs text-[var(--text-primary)]">
                                                    {permLabels[key]}
                                                </span>
                                                <LirSwitch
                                                    compact
                                                    checked={newRoomDefaultPerms[key]}
                                                    onToggle={() =>
                                                        setNewRoomDefaultPerms((prev) => ({
                                                            ...prev,
                                                            [key]: !prev[key],
                                                        }))
                                                    }
                                                    ariaLabel={permLabels[key]}
                                                />
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
                                <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.95 }}
                                    onClick={() => setIsCreateModalOpen(false)}
                                    className="px-3.5 py-2 ui-control bg-[var(--bg-inner)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)] cursor-pointer"
                                >
                                    {t("common.cancel")}
                                </motion.button>
                                <motion.button
                                    type="submit"
                                    whileTap={{ scale: 0.95 }}
                                    disabled={isCreatingRoom || !newRoomName.trim()}
                                    className="btn-accent px-4 py-2 ui-control text-xs font-semibold cursor-pointer disabled:opacity-40"
                                >
                                    {t("rooms.createRoomBtn")}
                                </motion.button>
                            </div>
                        </motion.form>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* 2. Add Sound to Room Modal */}
            <AnimatePresence>
                {isAddSoundModalOpen && activeRoom && (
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
                            className="w-full max-w-lg max-h-[82vh] bg-[var(--bg-modal)] border border-[var(--border-card)] ui-modal p-5 flex flex-col gap-4"
                        >
                            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
                                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                                    {t("rooms.addSoundModalTitle")}
                                </h3>
                                <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.88 }}
                                    onClick={() => setIsAddSoundModalOpen(false)}
                                    className="p-1.5 ui-control text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-inner)] transition-colors cursor-pointer"
                                >
                                    <X className="w-4 h-4" />
                                </motion.button>
                            </div>

                            <div className="inline-flex p-1 ui-control bg-[var(--bg-island)] border border-[var(--border-subtle)] gap-1 self-start">
                                {(
                                    [
                                        { id: "board" as const, label: t("rooms.fromMyBoardTab") },
                                        { id: "file" as const, label: t("rooms.fromFileTab") },
                                    ] as const
                                ).map((tab) => {
                                    const isActive = addSoundSourceTab === tab.id;
                                    return (
                                        <motion.button
                                            key={tab.id}
                                            type="button"
                                            whileTap={{ scale: 0.96 }}
                                            onClick={() => setAddSoundSourceTab(tab.id)}
                                            className={`relative px-3.5 py-1.5 ui-control text-xs font-semibold cursor-pointer transition-colors ${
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
                                                    layoutId="roomsAddSoundSourcePill"
                                                    transition={SPRING_PILL}
                                                    className="absolute inset-0 ui-control"
                                                    style={{
                                                        backgroundColor: "var(--btn-primary-bg)",
                                                    }}
                                                />
                                            )}
                                            <span className="relative z-10">{tab.label}</span>
                                        </motion.button>
                                    );
                                })}
                            </div>

                            {addSoundSourceTab === "board" ? (
                                <>
                                    <div className="relative flex items-center">
                                        <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 pointer-events-none" />
                                        <input
                                            type="text"
                                            value={boardSearchQuery}
                                            onChange={(e) => setBoardSearchQuery(e.target.value)}
                                            placeholder={t("rooms.searchBoardPlaceholder")}
                                            className="w-full pl-9 pr-3 py-2 ui-input bg-[var(--bg-input)] border border-[var(--border-input)] text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-border)]"
                                        />
                                    </div>
                                    <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] ui-inner bg-[var(--bg-inner)] min-h-[160px]">
                                        {filteredBoardSounds.length === 0 ? (
                                            <div className="p-8 text-center text-xs text-[var(--text-muted)]">
                                                {t("rooms.noBoardSoundsMatch")}
                                            </div>
                                        ) : (
                                            filteredBoardSounds.map((s) => (
                                                <div
                                                    key={s.id}
                                                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--bg-card-hover)] transition-colors"
                                                >
                                                    <div className="min-w-0">
                                                        <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                                                            {s.title}
                                                        </p>
                                                        <p className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums mt-0.5">
                                                            {getCategoryLabel(t, s.category)} ·{" "}
                                                            {formatDuration(s.duration)}
                                                        </p>
                                                    </div>
                                                    <motion.button
                                                        type="button"
                                                        whileTap={{ scale: 0.94 }}
                                                        disabled={isUploadingSoundId === s.id}
                                                        onClick={() =>
                                                            void handleAddBoardSoundToRoom(s)
                                                        }
                                                        className="btn-accent px-3 py-1.5 ui-control text-xs font-semibold cursor-pointer shrink-0 disabled:opacity-50"
                                                    >
                                                        {isUploadingSoundId === s.id
                                                            ? t("rooms.uploadingSound")
                                                            : t("rooms.shareSoundBtn")}
                                                    </motion.button>
                                                </div>
                                            ))
                                        )}
                                    </div>
                                </>
                            ) : (
                                <motion.div
                                    whileHover={{ scale: 1.01 }}
                                    whileTap={{ scale: 0.99 }}
                                    onClick={() => fileInputRef.current?.click()}
                                    className="border-2 border-dashed border-[var(--border-input)] hover:border-[var(--accent-border)] ui-inner bg-[var(--bg-inner)] p-8 flex flex-col items-center justify-center text-center cursor-pointer gap-2.5 transition-colors"
                                >
                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        accept="audio/*"
                                        className="hidden"
                                        onChange={(e) => {
                                            const f = e.target.files?.[0];
                                            if (f) void handleUploadAudioFileToRoom(f);
                                            e.currentTarget.value = "";
                                        }}
                                    />
                                    <div className="w-11 h-11 ui-inner bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-text)]">
                                        <Upload className="w-5 h-5" />
                                    </div>
                                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                                        {isUploadingSoundId === "file"
                                            ? t("rooms.uploadingSound")
                                            : t("rooms.selectAudioFileHint")}
                                    </p>
                                    <p className="text-[11px] text-[var(--text-muted)]">
                                        {t("rooms.maxFileSizeHint")}
                                    </p>
                                </motion.div>
                            )}
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* 3. Edit Room Sound Modal */}
            <AnimatePresence>
                {editingSound && activeRoom && (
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
                            className="w-full max-w-sm bg-[var(--bg-modal)] border border-[var(--border-card)] ui-modal p-5 flex flex-col gap-4"
                        >
                            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
                                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                                    {t("rooms.editSoundModalTitle")}
                                </h3>
                                <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.88 }}
                                    onClick={() => setEditingSound(null)}
                                    className="p-1 ui-control text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                                >
                                    <X className="w-4 h-4" />
                                </motion.button>
                            </div>
                            <div className="flex flex-col gap-3">
                                <div className="flex flex-col gap-1">
                                    <label className="text-xs font-medium text-[var(--text-secondary)]">
                                        {t("rooms.soundTitleLabel")}
                                    </label>
                                    <input
                                        type="text"
                                        value={editSoundTitle}
                                        onChange={(e) => setEditSoundTitle(e.target.value)}
                                        placeholder={t("rooms.soundTitleLabel")}
                                        className="w-full px-3 py-2 ui-input bg-[var(--bg-input)] border border-[var(--border-input)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-border)]"
                                    />
                                </div>
                                <div className="flex flex-col gap-1">
                                    <label className="text-xs font-medium text-[var(--text-secondary)]">
                                        {t("rooms.soundCategoryLabel")}
                                    </label>
                                    <input
                                        type="text"
                                        value={editSoundCategory}
                                        onChange={(e) => setEditSoundCategory(e.target.value)}
                                        placeholder={t("rooms.soundCategoryLabel")}
                                        className="w-full px-3 py-2 ui-input bg-[var(--bg-input)] border border-[var(--border-input)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-border)]"
                                    />
                                </div>
                            </div>
                            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
                                <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.95 }}
                                    onClick={() => setEditingSound(null)}
                                    className="px-3 py-1.5 ui-control bg-[var(--bg-inner)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] cursor-pointer"
                                >
                                    {t("common.cancel")}
                                </motion.button>
                                <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.95 }}
                                    onClick={() => {
                                        void editRoomSound(activeRoom.id, editingSound, {
                                            title: editSoundTitle,
                                            category: editSoundCategory,
                                        }).then(() => {
                                            setEditingSound(null);
                                            showToast("success", t("rooms.soundUpdatedToast"));
                                        });
                                    }}
                                    className="btn-accent px-3.5 py-1.5 ui-control text-xs font-semibold cursor-pointer"
                                >
                                    {t("common.save")}
                                </motion.button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* 4. Confirm Delete Room Modal */}
            <AnimatePresence>
                {confirmDeleteRoom && activeRoom && (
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
                            className="w-full max-w-sm bg-[var(--bg-modal)] border border-[var(--border-card)] ui-modal p-6 flex flex-col gap-4"
                        >
                            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
                                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                                    {t("rooms.deleteRoomConfirmTitle")}
                                </h3>
                                <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.88 }}
                                    onClick={() => setConfirmDeleteRoom(false)}
                                    className="p-1 ui-control text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                                >
                                    <X className="w-4 h-4" />
                                </motion.button>
                            </div>
                            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                                {t("rooms.deleteRoomConfirmDesc", { name: activeRoom.name })}
                            </p>
                            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
                                <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.95 }}
                                    onClick={() => setConfirmDeleteRoom(false)}
                                    className="px-3.5 py-1.5 ui-control bg-[var(--bg-inner)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] cursor-pointer"
                                >
                                    {t("common.cancel")}
                                </motion.button>
                                <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.95 }}
                                    onClick={() =>
                                        void deleteRoom(activeRoom, ownerMembersList).then(() => {
                                            setConfirmDeleteRoom(false);
                                            setActiveRoomId(null);
                                            showToast("info", t("rooms.roomDeletedToast"));
                                        })
                                    }
                                    className="px-3.5 py-1.5 ui-control bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-semibold cursor-pointer"
                                >
                                    {t("rooms.deleteRoomBtn")}
                                </motion.button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
