import { version as PACKAGE_VERSION } from "../../package.json";

export const RELEASES_API =
    "https://api.github.com/repos/SiberizmBey/Lir/releases";

export type UpdateChannel = "stable" | "beta" | "nightly" | "rc";

export interface ParsedVersion {
    raw: string;
    channel: UpdateChannel;
    parts: number[];
    pre: number;
}

const CHANNEL_RE = /-(beta|nightly|rc|stable)(?:[.\-](\d+))?$/i;

/**
 * -beta / -nightly / -rc keep their own channel.
 * -stable and a plain vX.Y.Z share the stable channel.
 */
export function parseVersion(raw: string): ParsedVersion {
    const text = String(raw || "")
        .trim()
        .replace(/^v/i, "");
    const match = CHANNEL_RE.exec(text);
    const baseText = match ? text.slice(0, match.index) : text;
    const parts = baseText.split(".").map((part) => {
        const value = parseInt(part, 10);
        return Number.isFinite(value) ? value : 0;
    });
    const channel = (match ? match[1].toLowerCase() : "stable") as UpdateChannel;
    const pre = match && match[2] ? parseInt(match[2], 10) : 0;
    return { raw: text, channel, parts, pre };
}

export function compareVersions(a: ParsedVersion, b: ParsedVersion): number {
    const length = Math.max(a.parts.length, b.parts.length);
    for (let index = 0; index < length; index += 1) {
        const left = a.parts[index] ?? 0;
        const right = b.parts[index] ?? 0;
        if (left !== right) return left > right ? 1 : -1;
    }
    if (a.pre !== b.pre) return a.pre > b.pre ? 1 : -1;
    return 0;
}

export function getInstalledVersion(): string {
    return PACKAGE_VERSION;
}

export interface UpdateInfo {
    version: string;
    url: string;
    channel: UpdateChannel;
}

interface GitHubRelease {
    tag_name?: string;
    html_url?: string;
    draft?: boolean;
}

let updateCache: Promise<UpdateInfo | null> | null = null;

/**
 * Session-scoped lookup shared by every surface that reports releases
 * (Dynamic Island + notification capsule), so they never disagree.
 */
export function checkForUpdateCached(): Promise<UpdateInfo | null> {
    if (!updateCache) {
        updateCache = checkForUpdate().catch(() => null);
    }
    return updateCache;
}

export async function checkForUpdate(
    current: string = getInstalledVersion(),
): Promise<UpdateInfo | null> {
    const installed = parseVersion(current);

    const response = await fetch(`${RELEASES_API}?per_page=30`, {
        headers: { Accept: "application/vnd.github+json" },
    });
    if (!response.ok) return null;

    const releases = (await response.json()) as GitHubRelease[];
    if (!Array.isArray(releases)) return null;

    let best: { parsed: ParsedVersion; info: UpdateInfo } | null = null;

    for (const release of releases) {
        if (!release || release.draft || !release.tag_name) continue;
        const parsed = parseVersion(release.tag_name);
        // Only releases from the channel the installed build belongs to.
        if (parsed.channel !== installed.channel) continue;
        if (!best || compareVersions(parsed, best.parsed) > 0) {
            best = {
                parsed,
                info: {
                    version: String(release.tag_name).replace(/^v/i, ""),
                    url: release.html_url || "",
                    channel: parsed.channel,
                },
            };
        }
    }

    if (!best) return null;
    if (compareVersions(best.parsed, installed) <= 0) return null;
    return best.info;
}
