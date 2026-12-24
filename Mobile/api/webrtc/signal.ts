interface ApiRequest {
    method?: string;
    query?: Record<string, string | string[] | undefined>;
    body?: unknown;
}

interface ApiResponse {
    setHeader(name: string, value: string): void;
    status(code: number): ApiResponse;
    json(body: unknown): void;
    end?(body?: string): void;
}

interface StoredRoomMeta {
    roomCode: string;
    hostSecret: string;
    deviceId: string;
    deviceName: string;
    requirePin: boolean;
    soundCount: number;
    updatedAt: number;
}

interface StoredOffer {
    sessionId: string;
    deviceName: string;
    pin?: string;
    pairToken?: string;
    sdp: unknown;
    createdAt: number;
}

interface StoredAnswer {
    status: "ok" | "rejected";
    reason?: string;
    sdp?: unknown;
    deviceId?: string;
    deviceName?: string;
    createdAt: number;
}

interface MemoryEntry {
    value: string;
    expiresAt: number;
}

const MEMORY_STORE: Map<string, MemoryEntry> =
    (globalThis as { __lirRtcMemoryStore?: Map<string, MemoryEntry> })
        .__lirRtcMemoryStore ?? new Map<string, MemoryEntry>();
(
    globalThis as { __lirRtcMemoryStore?: Map<string, MemoryEntry> }
).__lirRtcMemoryStore = MEMORY_STORE;

// Upstash ücretsiz planı ayda 500.000 komutla sınırlıdır. Kota dolunca
// (veya Redis'e erişilemezse) sinyal geçici olarak sıcak lambda belleğinde
// tutulur; böylece mobil kumanda tamamen çalışmaz hale gelmez.
const REDIS_QUOTA_COOLDOWN_MS = 5 * 60 * 1000;
let redisBlockedUntil = 0;

class RedisQuotaError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "RedisQuotaError";
    }
}

function isRedisFallbackError(err: unknown): boolean {
    return err instanceof RedisQuotaError || err instanceof TypeError;
}

function getRedisConfig(): { url: string; token: string } | null {
    const url = (
        process.env.UPSTASH_REDIS_REST_URL ||
        process.env.KV_REST_API_URL ||
        ""
    ).trim();
    const token = (
        process.env.UPSTASH_REDIS_REST_TOKEN ||
        process.env.KV_REST_API_TOKEN ||
        ""
    ).trim();
    if (url && token) {
        return { url: url.replace(/\/+$/, ""), token };
    }
    return null;
}

async function redisCommand(cmd: string[]): Promise<unknown> {
    const cfg = getRedisConfig();
    if (!cfg) return null;
    const res = await fetch(cfg.url, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${cfg.token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify(cmd),
    });
    if (!res.ok) {
        const details = (await res.text()).trim();
        if (/max\s+(daily\s+)?requests?\s+limit\s+exceeded/i.test(details)) {
            redisBlockedUntil = Date.now() + REDIS_QUOTA_COOLDOWN_MS;
            console.warn(
                "Upstash Redis kotası doldu; geçici bellek moduna geçildi:",
                details.slice(0, 180),
            );
            throw new RedisQuotaError(details.slice(0, 300));
        }
        throw new Error(
            `Redis REST error ${res.status}${details ? `: ${details.slice(0, 300)}` : ""}`,
        );
    }
    const data = (await res.json()) as { result?: unknown };
    return data.result ?? null;
}

function isRedisUsable(): boolean {
    return Boolean(getRedisConfig()) && Date.now() >= redisBlockedUntil;
}

function memoryGet(key: string): string | null {
    const entry = MEMORY_STORE.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
        MEMORY_STORE.delete(key);
        return null;
    }
    return entry.value;
}

function memoryGetDel(key: string): string | null {
    const value = memoryGet(key);
    MEMORY_STORE.delete(key);
    return value;
}

function memorySet(key: string, value: string, ttlSeconds: number): void {
    MEMORY_STORE.set(key, {
        value,
        expiresAt: Date.now() + ttlSeconds * 1000,
    });
}

async function kvGet(key: string): Promise<string | null> {
    if (isRedisUsable()) {
        try {
            const val = await redisCommand(["GET", key]);
            return typeof val === "string" ? val : null;
        } catch (err) {
            if (!isRedisFallbackError(err)) throw err;
        }
    }
    return memoryGet(key);
}

// Okuma ve silmeyi tek komutta yapar (GETDEL). GET + DEL iki komut sayılır.
async function kvGetDel(key: string): Promise<string | null> {
    if (isRedisUsable()) {
        try {
            const val = await redisCommand(["GETDEL", key]);
            return typeof val === "string" ? val : null;
        } catch (err) {
            if (!isRedisFallbackError(err)) throw err;
        }
    }
    return memoryGetDel(key);
}

async function kvSet(
    key: string,
    value: string,
    ttlSeconds: number,
): Promise<void> {
    if (isRedisUsable()) {
        try {
            await redisCommand(["SET", key, value, "EX", String(ttlSeconds)]);
            return;
        } catch (err) {
            if (!isRedisFallbackError(err)) throw err;
        }
    }
    memorySet(key, value, ttlSeconds);
}

async function kvDel(key: string): Promise<void> {
    if (isRedisUsable()) {
        try {
            await redisCommand(["DEL", key]);
            return;
        } catch (err) {
            if (!isRedisFallbackError(err)) throw err;
        }
    }
    MEMORY_STORE.delete(key);
}

function normalizeRoomCode(raw: unknown): string {
    if (typeof raw !== "string") return "";
    return raw
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 12);
}

function getParam(
    query: Record<string, string | string[] | undefined> | undefined,
    key: string,
): string {
    const val = query?.[key];
    if (Array.isArray(val)) return val[0] || "";
    return typeof val === "string" ? val : "";
}

function parseBody(raw: unknown): Record<string, unknown> {
    if (raw && typeof raw === "object") return raw as Record<string, unknown>;
    if (typeof raw === "string") {
        try {
            const parsed = JSON.parse(raw);
            return parsed && typeof parsed === "object"
                ? (parsed as Record<string, unknown>)
                : {};
        } catch {
            return {};
        }
    }
    return {};
}

function parseStoredRoom(raw: string, roomCode: string): StoredRoomMeta | null {
    try {
        const room = JSON.parse(raw) as Partial<StoredRoomMeta>;
        if (
            !room ||
            typeof room.roomCode !== "string" ||
            room.roomCode !== roomCode ||
            typeof room.hostSecret !== "string" ||
            !room.hostSecret ||
            typeof room.deviceId !== "string" ||
            typeof room.deviceName !== "string" ||
            typeof room.requirePin !== "boolean" ||
            typeof room.soundCount !== "number" ||
            !Number.isFinite(room.soundCount) ||
            typeof room.updatedAt !== "number" ||
            !Number.isFinite(room.updatedAt)
        ) {
            throw new Error("Stored room metadata has an invalid shape.");
        }
        return {
            roomCode: room.roomCode,
            hostSecret: room.hostSecret,
            deviceId: room.deviceId,
            deviceName: room.deviceName,
            requirePin: room.requirePin,
            soundCount: room.soundCount,
            updatedAt: room.updatedAt,
        };
    } catch (err) {
        console.error(`Invalid WebRTC room metadata for ${roomCode}:`, err);
        return null;
    }
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization",
    );
    res.setHeader("Cache-Control", "no-store");

    if (req.method === "OPTIONS") {
        res.status(204).end?.("");
        return;
    }

    const storageMode = isRedisUsable() ? "redis" : "memory";

    try {
        if (req.method === "GET") {
            const action = getParam(req.query, "action");

            if (action === "status") {
                return res.status(200).json({
                    ok: true,
                    protocol: "lir-webrtc-signal-v1",
                    storage: storageMode,
                });
            }

            if (action === "room") {
                const roomCode = normalizeRoomCode(
                    getParam(req.query, "roomCode"),
                );
                if (!roomCode) {
                    return res.status(400).json({ error: "roomCode required" });
                }
                const roomKey = `lir_rtc_room_${roomCode}`;
                const rawRoom = await kvGet(roomKey);
                if (!rawRoom) {
                    return res.status(404).json({
                        exists: false,
                        storage: storageMode,
                    });
                }
                const room = parseStoredRoom(rawRoom, roomCode);
                if (!room) {
                    await kvDel(roomKey);
                    return res.status(404).json({
                        exists: false,
                        storage: storageMode,
                    });
                }
                return res.status(200).json({
                    exists: true,
                    roomCode: room.roomCode,
                    deviceId: room.deviceId,
                    deviceName: room.deviceName,
                    requirePin: room.requirePin,
                    soundCount: room.soundCount,
                    storage: storageMode,
                });
            }

            if (action === "client-poll") {
                const roomCode = normalizeRoomCode(
                    getParam(req.query, "roomCode"),
                );
                const sessionId = getParam(req.query, "sessionId").trim();
                if (!roomCode || !sessionId) {
                    return res
                        .status(400)
                        .json({ error: "roomCode and sessionId required" });
                }
                const ansKey = `lir_rtc_ans_${roomCode}_${sessionId}`;
                const rawAns = await kvGetDel(ansKey);
                if (!rawAns) {
                    return res.status(200).json({ ready: false });
                }
                const ans = JSON.parse(rawAns) as StoredAnswer;
                return res.status(200).json({
                    ready: true,
                    ...ans,
                });
            }

            return res.status(400).json({ error: "Unknown GET action" });
        }

        if (req.method === "POST") {
            const body = parseBody(req.body);
            const action = typeof body.action === "string" ? body.action : "";
            const roomCode = normalizeRoomCode(body.roomCode);

            if (!roomCode) {
                return res
                    .status(400)
                    .json({ error: "Bilgisayar bağlantı kodu gerekli." });
            }

            if (action === "host-poll") {
                const hostSecret =
                    typeof body.hostSecret === "string"
                        ? body.hostSecret.trim()
                        : "";
                if (!hostSecret || hostSecret.length < 8) {
                    return res
                        .status(401)
                        .json({ error: "Geçersiz host anahtarı." });
                }

                const roomKey = `lir_rtc_room_${roomCode}`;
                // Yeni istemciler oda kaydını yalnızca "refresh" bayrağıyla
                // belirli aralıklarla yeniler. Böylece her yoklama tek komut
                // (GETDEL) harcar. Eski istemciler bayrağı göndermez ve oda
                // kaydını eskisi gibi her yoklamada yeniler.
                const refreshRoom =
                    body.refresh !== false || !isRedisUsable();
                if (refreshRoom) {
                    const existingRaw = await kvGet(roomKey);
                    if (existingRaw) {
                        const existing = parseStoredRoom(existingRaw, roomCode);
                        if (!existing) {
                            await kvDel(roomKey);
                        } else {
                            if (
                                existing.hostSecret !== hostSecret &&
                                Date.now() - existing.updatedAt < 25000
                            ) {
                                return res
                                    .status(409)
                                    .json({
                                        error: "Bu kod şu anda başka bir cihaz tarafından kullanılıyor.",
                                    });
                            }
                        }
                    }

                    const nextMeta: StoredRoomMeta = {
                        roomCode,
                        hostSecret,
                        deviceId:
                            typeof body.deviceId === "string" &&
                            body.deviceId.trim()
                                ? body.deviceId.trim().slice(0, 48)
                                : `lir-${roomCode}`,
                        deviceName:
                            typeof body.deviceName === "string" &&
                            body.deviceName.trim()
                                ? body.deviceName.trim().slice(0, 48)
                                : "Lir Masaüstü",
                        requirePin: Boolean(body.requirePin),
                        soundCount:
                            typeof body.soundCount === "number"
                                ? body.soundCount
                                : 0,
                        updatedAt: Date.now(),
                    };
                    await kvSet(roomKey, JSON.stringify(nextMeta), 105);
                }

                const offersKey = `lir_rtc_offers_${roomCode}`;
                const rawOffers = await kvGetDel(offersKey);
                let offers: StoredOffer[] = [];
                if (rawOffers) {
                    const parsed = JSON.parse(rawOffers) as StoredOffer[];
                    if (Array.isArray(parsed)) {
                        offers = parsed.filter(
                            (o) => Date.now() - o.createdAt < 35000,
                        );
                    }
                }

                return res.status(200).json({
                    ok: true,
                    storage: storageMode,
                    offers,
                });
            }

            if (action === "host-answer") {
                const hostSecret =
                    typeof body.hostSecret === "string"
                        ? body.hostSecret.trim()
                        : "";
                const sessionId =
                    typeof body.sessionId === "string"
                        ? body.sessionId.trim()
                        : "";
                if (!sessionId) {
                    return res
                        .status(400)
                        .json({ error: "sessionId required" });
                }
                const roomKey = `lir_rtc_room_${roomCode}`;
                const rawRoom = await kvGet(roomKey);
                if (!rawRoom) {
                    return res.status(404).json({ error: "Oda bulunamadı." });
                }
                const room = parseStoredRoom(rawRoom, roomCode);
                if (!room) {
                    await kvDel(roomKey);
                    return res.status(404).json({ error: "Oda bulunamadı." });
                }
                if (room.hostSecret !== hostSecret) {
                    return res.status(401).json({ error: "Yetkisiz host." });
                }

                const answer: StoredAnswer = {
                    status: body.status === "rejected" ? "rejected" : "ok",
                    reason:
                        typeof body.reason === "string"
                            ? body.reason
                            : undefined,
                    sdp: body.sdp,
                    deviceId: room.deviceId,
                    deviceName: room.deviceName,
                    createdAt: Date.now(),
                };
                await kvSet(
                    `lir_rtc_ans_${roomCode}_${sessionId}`,
                    JSON.stringify(answer),
                    60,
                );
                return res.status(200).json({ ok: true });
            }

            if (action === "client-offer") {
                const sessionId =
                    typeof body.sessionId === "string"
                        ? body.sessionId.trim()
                        : "";
                if (!sessionId || !body.sdp) {
                    return res
                        .status(400)
                        .json({ error: "Eksik WebRTC teklif verisi." });
                }
                const roomKey = `lir_rtc_room_${roomCode}`;
                const rawRoom = await kvGet(roomKey);
                if (!rawRoom) {
                    return res.status(404).json({
                        error: "Bu koda sahip Lir bilgisayarı şu anda çevrimiçi değil.",
                    });
                }
                const room = parseStoredRoom(rawRoom, roomCode);
                if (!room) {
                    await kvDel(roomKey);
                    return res.status(404).json({
                        error: "Bu koda sahip Lir bilgisayarı şu anda çevrimiçi değil.",
                    });
                }
                const offersKey = `lir_rtc_offers_${roomCode}`;
                const rawOffers = await kvGet(offersKey);
                const existingOffers: StoredOffer[] = rawOffers
                    ? (JSON.parse(rawOffers) as StoredOffer[]).filter(
                          (o) =>
                              Date.now() - o.createdAt < 35000 &&
                              o.sessionId !== sessionId,
                      )
                    : [];

                existingOffers.push({
                    sessionId,
                    deviceName:
                        typeof body.deviceName === "string" &&
                        body.deviceName.trim()
                            ? body.deviceName.trim().slice(0, 48)
                            : "Android Web Kumanda",
                    pin:
                        typeof body.pin === "string"
                            ? body.pin.trim()
                            : undefined,
                    pairToken:
                        typeof body.pairToken === "string"
                            ? body.pairToken.trim()
                            : undefined,
                    sdp: body.sdp,
                    createdAt: Date.now(),
                });

                await kvSet(
                    offersKey,
                    JSON.stringify(existingOffers.slice(-8)),
                    60,
                );
                return res.status(200).json({
                    ok: true,
                    storage: storageMode,
                    deviceId: room.deviceId,
                    deviceName: room.deviceName,
                    requirePin: room.requirePin,
                });
            }

            return res.status(400).json({ error: "Unknown POST action" });
        }

        return res.status(405).json({ error: "Method not allowed" });
    } catch (err) {
        console.error("WebRTC signal error:", err);
        return res.status(500).json({ error: "Sinyal sunucusu hatası." });
    }
}
