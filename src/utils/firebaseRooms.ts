import {
  collection,
  deleteDoc,
  addDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  where,
  orderBy,
  limit,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType, type User } from '../firebase';
import {
  FriendCodeLookup,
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
} from '../types/sound';
import { isAssetUri, loadAudioAssetDataUrl } from './audioAssetStorage';

export const ALL_FALSE_PERMS: RoomPermissions = {
  addSound: false,
  editSound: false,
  deleteSound: false,
  editRoomName: false,
  viewMembers: false,
};

export const DEFAULT_ROOM_PERMS: RoomPermissions = {
  addSound: false,
  editSound: false,
  deleteSound: false,
  editRoomName: false,
  viewMembers: false,
};

export const PERMISSION_KEYS: RoomPermissionKey[] = [
  'addSound',
  'editSound',
  'deleteSound',
  'editRoomName',
  'viewMembers',
];

const INLINE_AUDIO_LIMIT = 400_000;
const CHUNK_SIZE = 420_000;
const MAX_CHUNKS = 12;

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

function generateCode(length: number): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function makeRoomId(): string {
  return `room-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function makeSoundId(): string {
  return `rsnd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function sanitizeDisplayName(raw: string | null | undefined): string {
  const trimmed = (raw || 'Lir Kullanıcısı').trim().slice(0, 60);
  return trimmed.length > 0 ? trimmed : 'Lir Kullanıcısı';
}

function sanitizePhoto(raw: string | null | undefined): string {
  return (raw || '').trim().slice(0, 500);
}

function normalizePerms(raw: unknown): RoomPermissions {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    addSound: Boolean(src.addSound),
    editSound: Boolean(src.editSound),
    deleteSound: Boolean(src.deleteSound),
    editRoomName: Boolean(src.editRoomName),
    viewMembers: Boolean(src.viewMembers),
  };
}

export function computeEffectivePermissions(
  defaultPermissions: RoomPermissions,
  roles: RoomRole[],
  roleIds: string[],
  userPermissions: RoomPermissions,
): RoomPermissions {
  const result: RoomPermissions = { ...normalizePerms(defaultPermissions) };
  for (const roleId of roleIds) {
    const role = roles.find((r) => r.id === roleId);
    if (!role) continue;
    for (const key of PERMISSION_KEYS) {
      if (role.permissions[key]) result[key] = true;
    }
  }
  for (const key of PERMISSION_KEYS) {
    if (userPermissions[key]) result[key] = true;
  }
  return result;
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const userRef = doc(db, 'users', user.uid);
  const privateRef = doc(db, 'users', user.uid, 'private', 'info');
  const feedRef = doc(db, 'users', user.uid, 'friendFeed', 'rooms');

  const displayName = sanitizeDisplayName(user.displayName || user.email?.split('@')[0]);
  const photoURL = sanitizePhoto(user.photoURL);
  const email = (user.email || '').trim().slice(0, 120);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
  }

  if (snap.exists()) {
    const data = snap.data() as Record<string, unknown>;
    const existingCode = String(data.friendCode || '');
    const code = /^[A-Z0-9-]{4,16}$/.test(existingCode) ? existingCode : generateCode(8);
    const batch = writeBatch(db);
    let needsUpdate = false;

    if (data.displayName !== displayName || data.photoURL !== photoURL || existingCode !== code) {
      batch.update(userRef, {
        displayName,
        photoURL,
        friendCode: code,
        updatedAt: serverTimestamp(),
      });
      needsUpdate = true;
    }

    try {
      const codeRef = doc(db, 'friendCodes', code);
      const codeSnap = await getDoc(codeRef);
      if (!codeSnap.exists()) {
        batch.set(codeRef, {
          code,
          uid: user.uid,
          displayName,
          photoURL,
          updatedAt: serverTimestamp(),
        });
        needsUpdate = true;
      } else if (needsUpdate) {
        batch.update(codeRef, {
          displayName,
          photoURL,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `friendCodes/${code}`);
    }

    try {
      const privSnap = await getDoc(privateRef);
      if (!privSnap.exists()) {
        batch.set(privateRef, {
          uid: user.uid,
          email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        needsUpdate = true;
      } else if (privSnap.data()?.email !== email) {
        batch.update(privateRef, {
          email,
          updatedAt: serverTimestamp(),
        });
        needsUpdate = true;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${user.uid}/private/info`);
    }

    if (needsUpdate) {
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
      }
    }

    return {
      uid: user.uid,
      displayName,
      photoURL,
      friendCode: code,
    };
  }

  // Generate unique friend code
  let friendCode = generateCode(8);
  for (let attempt = 0; attempt < 4; attempt++) {
    const candidate = generateCode(8);
    try {
      const existing = await getDoc(doc(db, 'friendCodes', candidate));
      if (!existing.exists()) {
        friendCode = candidate;
        break;
      }
    } catch {
      friendCode = candidate;
      break;
    }
  }

  const batch = writeBatch(db);
  batch.set(userRef, {
    uid: user.uid,
    displayName,
    photoURL,
    friendCode,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(privateRef, {
    uid: user.uid,
    email,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'friendCodes', friendCode), {
    code: friendCode,
    uid: user.uid,
    displayName,
    photoURL,
    updatedAt: serverTimestamp(),
  });
  batch.set(feedRef, {
    ownerId: user.uid,
    rooms: [],
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
  }

  return {
    uid: user.uid,
    displayName,
    photoURL,
    friendCode,
  };
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      onData({
        uid: String(d.uid || uid),
        displayName: String(d.displayName || ''),
        photoURL: String(d.photoURL || ''),
        friendCode: String(d.friendCode || ''),
      });
    },
    (err) => handleFirestoreError(err, OperationType.GET, path),
  );
}

export function subscribeFriends(
  uid: string,
  onData: (friends: FriendEntry[]) => void,
): Unsubscribe {
  const path = `users/${uid}/friends`;
  return onSnapshot(
    collection(db, 'users', uid, 'friends'),
    (snap) => {
      const list: FriendEntry[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          uid: String(data.uid || d.id),
          displayName: String(data.displayName || ''),
          photoURL: String(data.photoURL || ''),
          friendCode: String(data.friendCode || ''),
          addedAtMs: toMs(data.addedAt),
        };
      });
      list.sort((a, b) => b.addedAtMs - a.addedAtMs);
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path),
  );
}

export function subscribeFriendRequests(
  uid: string,
  onData: (incoming: FriendRequest[], outgoing: FriendRequest[]) => void,
): Unsubscribe {
  let incomingList: FriendRequest[] = [];
  let outgoingList: FriendRequest[] = [];

  const emit = () => onData([...incomingList], [...outgoingList]);

  const mapDoc = (d: { id: string; data: () => Record<string, unknown> }): FriendRequest => {
    const data = d.data();
    return {
      id: d.id,
      fromUid: String(data.fromUid || ''),
      toUid: String(data.toUid || ''),
      fromName: String(data.fromName || ''),
      fromPhoto: String(data.fromPhoto || ''),
      fromFriendCode: String(data.fromFriendCode || ''),
      toName: String(data.toName || ''),
      toPhoto: String(data.toPhoto || ''),
      toFriendCode: String(data.toFriendCode || ''),
      status: (data.status as FriendRequest['status']) || 'pending',
      createdAtMs: toMs(data.createdAt),
    };
  };

  const unsubIn = onSnapshot(
    query(collection(db, 'friendRequests'), where('toUid', '==', uid)),
    (snap) => {
      incomingList = snap.docs
        .map((d) => mapDoc({ id: d.id, data: () => d.data() }))
        .filter((r) => r.status === 'pending')
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      emit();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'friendRequests(incoming)'),
  );

  const unsubOut = onSnapshot(
    query(collection(db, 'friendRequests'), where('fromUid', '==', uid)),
    (snap) => {
      outgoingList = snap.docs
        .map((d) => mapDoc({ id: d.id, data: () => d.data() }))
        .filter((r) => r.status === 'pending')
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      emit();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'friendRequests(outgoing)'),
  );

  return () => {
    unsubIn();
    unsubOut();
  };
}

export async function sendFriendRequestByCode(
  me: UserProfile,
  rawCode: string,
): Promise<{ status: 'sent' | 'not_found' | 'self' | 'already_friend' | 'already_pending'; targetName?: string }> {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (code.length < 4) return { status: 'not_found' };

  let codeSnap;
  try {
    codeSnap = await getDoc(doc(db, 'friendCodes', code));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `friendCodes/${code}`);
  }

  if (!codeSnap.exists()) return { status: 'not_found' };
  const target = codeSnap.data() as FriendCodeLookup;
  if (target.uid === me.uid) return { status: 'self' };

  try {
    const existingFriend = await getDoc(doc(db, 'users', me.uid, 'friends', target.uid));
    if (existingFriend.exists()) {
      return { status: 'already_friend', targetName: target.displayName };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${me.uid}/friends/${target.uid}`);
  }

  const reqId = `${me.uid}_${target.uid}`;
  const reqRef = doc(db, 'friendRequests', reqId);

  try {
    const existingReq = await getDoc(reqRef);
    if (existingReq.exists()) {
      const st = existingReq.data()?.status;
      if (st === 'pending') {
        return { status: 'already_pending', targetName: target.displayName };
      }
      // Clean up old rejected/accepted request so a new request can be created
      await deleteDoc(reqRef);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `friendRequests/${reqId}`);
  }

  try {
    await setDoc(reqRef, {
      fromUid: me.uid,
      toUid: target.uid,
      fromName: sanitizeDisplayName(me.displayName),
      fromPhoto: sanitizePhoto(me.photoURL),
      fromFriendCode: me.friendCode,
      toName: sanitizeDisplayName(target.displayName),
      toPhoto: sanitizePhoto(target.photoURL),
      toFriendCode: target.code,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `friendRequests/${reqId}`);
  }

  return { status: 'sent', targetName: target.displayName };
}

export async function respondFriendRequest(req: FriendRequest, accept: boolean): Promise<void> {
  const reqRef = doc(db, 'friendRequests', req.id);
  const batch = writeBatch(db);

  batch.update(reqRef, {
    status: accept ? 'accepted' : 'rejected',
    updatedAt: serverTimestamp(),
  });

  if (accept) {
    batch.set(doc(db, 'users', req.toUid, 'friends', req.fromUid), {
      uid: req.fromUid,
      displayName: sanitizeDisplayName(req.fromName),
      photoURL: sanitizePhoto(req.fromPhoto),
      friendCode: req.fromFriendCode,
      addedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', req.fromUid, 'friends', req.toUid), {
      uid: req.toUid,
      displayName: sanitizeDisplayName(req.toName),
      photoURL: sanitizePhoto(req.toPhoto),
      friendCode: req.toFriendCode,
      addedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `friendRequests/${req.id}`);
  }
}

export async function cancelFriendRequest(reqId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'friendRequests', reqId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `friendRequests/${reqId}`);
  }
}

export async function removeFriend(myUid: string, friendUid: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'users', myUid, 'friends', friendUid));
  batch.delete(doc(db, 'users', friendUid, 'friends', myUid));
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${myUid}/friends/${friendUid}`);
  }
}

function mapRoomDoc(id: string, d: Record<string, unknown>): Room {
  const rawRoles = Array.isArray(d.roles) ? d.roles : [];
  const roles: RoomRole[] = rawRoles
    .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
    .map((r) => ({
      id: String(r.id || ''),
      name: String(r.name || ''),
      permissions: normalizePerms(r.permissions),
    }));

  return {
    id,
    ownerId: String(d.ownerId || ''),
    ownerName: String(d.ownerName || ''),
    name: String(d.name || ''),
    description: String(d.description || ''),
    visibility: (d.visibility === 'invite' ? 'invite' : 'friends') as RoomVisibility,
    inviteCode: String(d.inviteCode || ''),
    defaultPermissions: normalizePerms(d.defaultPermissions),
    roles,
    createdAtMs: toMs(d.createdAt),
    updatedAtMs: toMs(d.updatedAt),
  };
}

export function subscribeOwnedRooms(
  uid: string,
  onData: (rooms: Room[]) => void,
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'rooms'), where('ownerId', '==', uid)),
    (snap) => {
      const list = snap.docs
        .map((d) => mapRoomDoc(d.id, d.data()))
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'rooms(owned)'),
  );
}

export function subscribeJoinedRooms(
  uid: string,
  onData: (refs: JoinedRoomRef[]) => void,
): Unsubscribe {
  const path = `users/${uid}/joinedRooms`;
  return onSnapshot(
    collection(db, 'users', uid, 'joinedRooms'),
    (snap) => {
      const list: JoinedRoomRef[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            roomId: String(data.roomId || d.id),
            roomName: String(data.roomName || ''),
            ownerId: String(data.ownerId || ''),
            ownerName: String(data.ownerName || ''),
            joinedAtMs: toMs(data.joinedAt),
          };
        })
        .sort((a, b) => b.joinedAtMs - a.joinedAtMs);
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path),
  );
}

export function subscribeFriendPublicRooms(
  friends: FriendEntry[],
  onData: (rooms: RoomSummaryForFeed[]) => void,
): Unsubscribe {
  if (friends.length === 0) {
    onData([]);
    return () => {};
  }

  const byOwner = new Map<string, RoomSummaryForFeed[]>();
  const emit = () => {
    const merged: RoomSummaryForFeed[] = [];
    for (const arr of byOwner.values()) {
      merged.push(...arr);
    }
    merged.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    onData(merged);
  };

  const unsubs = friends.map((friend) =>
    onSnapshot(
      doc(db, 'users', friend.uid, 'friendFeed', 'rooms'),
      (snap) => {
        if (!snap.exists()) {
          byOwner.set(friend.uid, []);
          emit();
          return;
        }
        const data = snap.data();
        const rawRooms = Array.isArray(data.rooms) ? data.rooms : [];
        const parsed: RoomSummaryForFeed[] = rawRooms
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .map((item) => ({
            roomId: String(item.roomId || ''),
            ownerId: friend.uid,
            ownerName: String(item.ownerName || friend.displayName),
            name: String(item.name || ''),
            description: String(item.description || ''),
            inviteCode: String(item.inviteCode || ''),
            soundCount: Number(item.soundCount || 0),
            updatedAtMs: Number(item.updatedAtMs || Date.now()),
          }))
          .filter((r) => r.roomId && r.name);
        byOwner.set(friend.uid, parsed);
        emit();
      },
      () => {
        // Ignore transient friend-removal race before friend list unsubscribes
        byOwner.set(friend.uid, []);
        emit();
      },
    ),
  );

  return () => unsubs.forEach((u) => u());
}

async function syncOwnerFriendFeed(ownerId: string, soundCountOverrides?: Record<string, number>): Promise<void> {
  try {
    const ownedSnap = await getDocs(
      query(collection(db, 'rooms'), where('ownerId', '==', ownerId)),
    );
    const summaries: Array<Record<string, unknown>> = [];
    for (const d of ownedSnap.docs) {
      const r = mapRoomDoc(d.id, d.data());
      if (r.visibility !== 'friends') continue;
      let count = soundCountOverrides?.[r.id];
      if (count === undefined) {
        try {
          const catSnap = await getDoc(doc(db, 'rooms', r.id, 'catalog', 'sounds'));
          const soundsMap = catSnap.exists() ? (catSnap.data()?.sounds as Record<string, unknown> | undefined) : undefined;
          count = soundsMap ? Object.keys(soundsMap).length : 0;
        } catch {
          count = 0;
        }
      }
      summaries.push({
        roomId: r.id,
        ownerId: r.ownerId,
        ownerName: r.ownerName,
        name: r.name,
        description: r.description,
        inviteCode: r.inviteCode,
        soundCount: count,
        updatedAtMs: r.updatedAtMs || Date.now(),
      });
    }

    await setDoc(doc(db, 'users', ownerId, 'friendFeed', 'rooms'), {
      ownerId,
      rooms: summaries.slice(0, 20),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${ownerId}/friendFeed/rooms`);
  }
}

export async function createRoom(
  owner: UserProfile,
  params: {
    name: string;
    description: string;
    visibility: RoomVisibility;
    defaultPermissions: RoomPermissions;
  },
): Promise<Room> {
  const roomId = makeRoomId();
  const inviteCode = generateCode(8);
  const cleanName = params.name.trim().slice(0, 80) || 'Yeni Oda';
  const cleanDesc = params.description.trim().slice(0, 240);
  const ownerName = sanitizeDisplayName(owner.displayName);
  const perms = normalizePerms(params.defaultPermissions);

  const batch = writeBatch(db);
  batch.set(doc(db, 'rooms', roomId), {
    id: roomId,
    ownerId: owner.uid,
    ownerName,
    name: cleanName,
    description: cleanDesc,
    visibility: params.visibility,
    inviteCode,
    defaultPermissions: perms,
    roles: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'rooms', roomId, 'catalog', 'sounds'), {
    ownerId: owner.uid,
    sounds: {},
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'rooms', roomId, 'directory', 'members'), {
    ownerId: owner.uid,
    members: {},
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'roomInvites', inviteCode), {
    inviteCode,
    roomId,
    ownerId: owner.uid,
    roomName: cleanName,
    defaultPermissions: perms,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `rooms/${roomId}`);
  }

  await syncOwnerFriendFeed(owner.uid, { [roomId]: 0 });

  return {
    id: roomId,
    ownerId: owner.uid,
    ownerName,
    name: cleanName,
    description: cleanDesc,
    visibility: params.visibility,
    inviteCode,
    defaultPermissions: perms,
    roles: [],
    createdAtMs: Date.now(),
    updatedAtMs: Date.now(),
  };
}

export async function updateRoomName(roomId: string, nextName: string, ownerId: string, inviteCode?: string): Promise<void> {
  const cleanName = nextName.trim().slice(0, 80);
  if (!cleanName) return;

  const isOwner = auth.currentUser?.uid === ownerId;
  try {
    await updateDoc(doc(db, 'rooms', roomId), {
      name: cleanName,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomId}`);
  }

  if (isOwner) {
    if (inviteCode) {
      try {
        await updateDoc(doc(db, 'roomInvites', inviteCode), {
          roomName: cleanName,
        });
      } catch {
        // non-critical
      }
    }
    await syncOwnerFriendFeed(ownerId);
  }
}

export async function updateRoomSettings(
  room: Room,
  patch: {
    name?: string;
    description?: string;
    visibility?: RoomVisibility;
    defaultPermissions?: RoomPermissions;
    roles?: RoomRole[];
    regenerateInviteCode?: boolean;
  },
  members: RoomMember[],
): Promise<string> {
  const nextName = (patch.name ?? room.name).trim().slice(0, 80) || room.name;
  const nextDesc = (patch.description ?? room.description).trim().slice(0, 240);
  const nextVisibility = patch.visibility ?? room.visibility;
  const nextDefaults = patch.defaultPermissions
    ? normalizePerms(patch.defaultPermissions)
    : room.defaultPermissions;
  const nextRoles = patch.roles ?? room.roles;
  const nextInviteCode = patch.regenerateInviteCode ? generateCode(8) : room.inviteCode;

  const batch = writeBatch(db);
  batch.update(doc(db, 'rooms', room.id), {
    name: nextName,
    description: nextDesc,
    visibility: nextVisibility,
    inviteCode: nextInviteCode,
    defaultPermissions: nextDefaults,
    roles: nextRoles,
    updatedAt: serverTimestamp(),
  });

  if (patch.regenerateInviteCode) {
    batch.delete(doc(db, 'roomInvites', room.inviteCode));
    batch.set(doc(db, 'roomInvites', nextInviteCode), {
      inviteCode: nextInviteCode,
      roomId: room.id,
      ownerId: room.ownerId,
      roomName: nextName,
      defaultPermissions: nextDefaults,
      createdAt: serverTimestamp(),
    });
  } else {
    batch.update(doc(db, 'roomInvites', room.inviteCode), {
      roomName: nextName,
      defaultPermissions: nextDefaults,
    });
  }

  // Recompute member effectivePermissions whenever roles or defaults change
  if (members.length > 0 && (patch.defaultPermissions || patch.roles)) {
    const validRoleIds = new Set(nextRoles.map((r) => r.id));
    const dirPatch: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    for (const member of members) {
      const filteredRoleIds = member.roleIds.filter((id) => validRoleIds.has(id));
      const effective = computeEffectivePermissions(
        nextDefaults,
        nextRoles,
        filteredRoleIds,
        member.userPermissions,
      );
      batch.update(doc(db, 'rooms', room.id, 'members', member.uid), {
        roleIds: filteredRoleIds,
        userPermissions: member.userPermissions,
        effectivePermissions: effective,
        updatedAt: serverTimestamp(),
      });
      dirPatch[`members.${member.uid}`] = {
        uid: member.uid,
        displayName: member.displayName,
        photoURL: member.photoURL,
        roleIds: filteredRoleIds,
        effectivePermissions: effective,
        joinedAtMs: member.joinedAtMs,
      };
    }
    batch.update(doc(db, 'rooms', room.id, 'directory', 'members'), dirPatch);
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${room.id}`);
  }

  await syncOwnerFriendFeed(room.ownerId);
  return nextInviteCode;
}

export async function updateMemberAccess(
  room: Room,
  member: RoomMember,
  nextRoleIds: string[],
  nextUserPermissions: RoomPermissions,
): Promise<void> {
  const effective = computeEffectivePermissions(
    room.defaultPermissions,
    room.roles,
    nextRoleIds,
    nextUserPermissions,
  );
  const batch = writeBatch(db);
  batch.update(doc(db, 'rooms', room.id, 'members', member.uid), {
    roleIds: nextRoleIds,
    userPermissions: nextUserPermissions,
    effectivePermissions: effective,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'rooms', room.id, 'directory', 'members'), {
    [`members.${member.uid}`]: {
      uid: member.uid,
      displayName: member.displayName,
      photoURL: member.photoURL,
      roleIds: nextRoleIds,
      effectivePermissions: effective,
      joinedAtMs: member.joinedAtMs,
    },
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${room.id}/members/${member.uid}`);
  }
}

export async function deleteRoom(room: Room, members: RoomMember[]): Promise<void> {
  const batch = writeBatch(db);
  for (const m of members) {
    batch.delete(doc(db, 'rooms', room.id, 'members', m.uid));
    batch.delete(doc(db, 'users', m.uid, 'joinedRooms', room.id));
  }
  batch.delete(doc(db, 'rooms', room.id, 'catalog', 'sounds'));
  batch.delete(doc(db, 'rooms', room.id, 'directory', 'members'));
  batch.delete(doc(db, 'roomInvites', room.inviteCode));
  batch.delete(doc(db, 'rooms', room.id));

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `rooms/${room.id}`);
  }

  await syncOwnerFriendFeed(room.ownerId);
}

export async function joinRoomByCode(
  user: UserProfile,
  rawCode: string,
): Promise<{ status: 'joined' | 'not_found' | 'owner'; roomId?: string; roomName?: string }> {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (code.length < 4) return { status: 'not_found' };

  let invSnap;
  try {
    invSnap = await getDoc(doc(db, 'roomInvites', code));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `roomInvites/${code}`);
  }
  if (!invSnap.exists()) return { status: 'not_found' };

  const inv = invSnap.data();
  const roomId = String(inv.roomId || '');
  const ownerId = String(inv.ownerId || '');
  const roomName = String(inv.roomName || '');
  const defaultPermissions = normalizePerms(inv.defaultPermissions);

  if (ownerId === user.uid) {
    return { status: 'owner', roomId, roomName };
  }

  // Resolve ownerName cleanly
  let ownerName = 'Oda Sahibi';
  try {
    const ownerSnap = await getDoc(doc(db, 'users', ownerId));
    if (ownerSnap.exists()) {
      ownerName = sanitizeDisplayName(ownerSnap.data()?.displayName);
    }
  } catch {
    // keep fallback
  }

  // Check if already a member
  try {
    const existingMember = await getDoc(doc(db, 'rooms', roomId, 'members', user.uid));
    if (existingMember.exists()) {
      return { status: 'joined', roomId, roomName };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `rooms/${roomId}/members/${user.uid}`);
  }

  const displayName = sanitizeDisplayName(user.displayName);
  const photoURL = sanitizePhoto(user.photoURL);
  const batch = writeBatch(db);
  batch.set(doc(db, 'rooms', roomId, 'members', user.uid), {
    uid: user.uid,
    ownerId,
    displayName,
    photoURL,
    roleIds: [],
    userPermissions: ALL_FALSE_PERMS,
    effectivePermissions: defaultPermissions,
    joinCode: code,
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'rooms', roomId, 'directory', 'members'), {
    [`members.${user.uid}`]: {
      uid: user.uid,
      displayName,
      photoURL,
      roleIds: [],
      effectivePermissions: defaultPermissions,
      joinedAtMs: Date.now(),
    },
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'users', user.uid, 'joinedRooms', roomId), {
    roomId,
    roomName: roomName.slice(0, 80) || 'Oda',
    ownerId,
    ownerName,
    joinedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `rooms/${roomId}/members/${user.uid}`);
  }

  return { status: 'joined', roomId, roomName };
}

export async function joinFriendRoom(
  user: UserProfile,
  summary: RoomSummaryForFeed,
): Promise<void> {
  if (summary.ownerId === user.uid) return;

  try {
    const existing = await getDoc(doc(db, 'rooms', summary.roomId, 'members', user.uid));
    if (existing.exists()) return;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `rooms/${summary.roomId}/members/${user.uid}`);
  }

  let roomSnap;
  try {
    roomSnap = await getDoc(doc(db, 'rooms', summary.roomId));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `rooms/${summary.roomId}`);
  }
  if (!roomSnap.exists()) return;
  const room = mapRoomDoc(roomSnap.id, roomSnap.data());

  const displayName = sanitizeDisplayName(user.displayName);
  const photoURL = sanitizePhoto(user.photoURL);
  const batch = writeBatch(db);
  batch.set(doc(db, 'rooms', room.id, 'members', user.uid), {
    uid: user.uid,
    ownerId: room.ownerId,
    displayName,
    photoURL,
    roleIds: [],
    userPermissions: ALL_FALSE_PERMS,
    effectivePermissions: room.defaultPermissions,
    joinCode: '',
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'rooms', room.id, 'directory', 'members'), {
    [`members.${user.uid}`]: {
      uid: user.uid,
      displayName,
      photoURL,
      roleIds: [],
      effectivePermissions: room.defaultPermissions,
      joinedAtMs: Date.now(),
    },
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'users', user.uid, 'joinedRooms', room.id), {
    roomId: room.id,
    roomName: room.name.slice(0, 80) || 'Oda',
    ownerId: room.ownerId,
    ownerName: sanitizeDisplayName(room.ownerName),
    joinedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `rooms/${room.id}/members/${user.uid}`);
  }
}

export async function leaveRoom(roomId: string, uid: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'rooms', roomId, 'members', uid));
  batch.update(doc(db, 'rooms', roomId, 'directory', 'members'), {
    [`members.${uid}`]: deleteField(),
    updatedAt: serverTimestamp(),
  });
  batch.delete(doc(db, 'users', uid, 'joinedRooms', roomId));
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `rooms/${roomId}/members/${uid}`);
  }
}

export async function kickMember(roomId: string, memberUid: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'rooms', roomId, 'members', memberUid));
  batch.update(doc(db, 'rooms', roomId, 'directory', 'members'), {
    [`members.${memberUid}`]: deleteField(),
    updatedAt: serverTimestamp(),
  });
  batch.delete(doc(db, 'users', memberUid, 'joinedRooms', roomId));
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `rooms/${roomId}/members/${memberUid}`);
  }
}

export function subscribeRoom(
  roomId: string,
  onData: (room: Room | null) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'rooms', roomId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapRoomDoc(snap.id, snap.data()));
    },
    (err) => handleFirestoreError(err, OperationType.GET, `rooms/${roomId}`),
  );
}

export function subscribeRoomChat(
  roomId: string,
  onData: (messages: RoomChatMessage[]) => void,
): Unsubscribe {
  const messagesRef = collection(db, 'rooms', roomId, 'chatMessages');
  return onSnapshot(
    query(messagesRef, orderBy('createdAt', 'asc'), limit(100)),
    (snap) => {
      const list = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          senderUid: String(data.senderUid || ''),
          senderName: String(data.senderName || ''),
          senderPhoto: String(data.senderPhoto || ''),
          text: String(data.text || ''),
          createdAtMs: toMs(data.createdAt),
        };
      });
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `rooms/${roomId}/chatMessages`),
  );
}

export async function sendRoomChatMessage(
  roomId: string,
  profile: UserProfile,
  text: string,
): Promise<void> {
  const cleanText = text.trim().slice(0, 500);
  if (!cleanText) throw new Error('Mesaj boş olamaz.');
  if (!auth.currentUser) throw new Error('Oturum açmanız gerekiyor.');

  try {
    await addDoc(collection(db, 'rooms', roomId, 'chatMessages'), {
      senderUid: auth.currentUser.uid,
      senderName: sanitizeDisplayName(profile.displayName),
      senderPhoto: sanitizePhoto(profile.photoURL),
      text: cleanText,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `rooms/${roomId}/chatMessages`);
  }
}

export function subscribeRoomCatalog(
  roomId: string,
  onData: (sounds: RoomSoundEntry[]) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'rooms', roomId, 'catalog', 'sounds'),
    (snap) => {
      if (!snap.exists()) {
        onData([]);
        return;
      }
      const rawMap = (snap.data()?.sounds || {}) as Record<string, Record<string, unknown>>;
      const list: RoomSoundEntry[] = Object.entries(rawMap).map(([id, item]) => ({
        id,
        title: String(item.title || 'Adsız Ses'),
        category: String(item.category || 'Özel'),
        duration: Number(item.duration || 0),
        addedByUid: String(item.addedByUid || ''),
        addedByName: String(item.addedByName || ''),
        synthPreset: typeof item.synthPreset === 'string' && item.synthPreset ? item.synthPreset : undefined,
        remoteUrl: typeof item.remoteUrl === 'string' && item.remoteUrl ? item.remoteUrl : undefined,
        mimeType: typeof item.mimeType === 'string' && item.mimeType ? item.mimeType : undefined,
        hasAsset: Boolean(item.hasAsset),
        trimStart: typeof item.trimStart === 'number' ? item.trimStart : undefined,
        trimEnd: typeof item.trimEnd === 'number' ? item.trimEnd : undefined,
        createdAtMs: Number(item.createdAtMs || Date.now()),
        updatedAtMs: Number(item.updatedAtMs || Date.now()),
      }));
      list.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.GET, `rooms/${roomId}/catalog/sounds`),
  );
}

export function subscribeRoomMembership(
  roomId: string,
  uid: string,
  onData: (member: RoomMember | null) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'rooms', roomId, 'members', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      onData({
        uid: String(d.uid || uid),
        ownerId: String(d.ownerId || ''),
        displayName: String(d.displayName || ''),
        photoURL: String(d.photoURL || ''),
        roleIds: Array.isArray(d.roleIds) ? d.roleIds.map(String) : [],
        userPermissions: normalizePerms(d.userPermissions),
        effectivePermissions: normalizePerms(d.effectivePermissions),
        joinCode: String(d.joinCode || ''),
        joinedAtMs: toMs(d.joinedAt),
        updatedAtMs: toMs(d.updatedAt),
      });
    },
    (err) => handleFirestoreError(err, OperationType.GET, `rooms/${roomId}/members/${uid}`),
  );
}

export function subscribeRoomDirectory(
  roomId: string,
  enabled: boolean,
  onData: (entries: RoomDirectoryEntry[]) => void,
): Unsubscribe {
  if (!enabled) {
    onData([]);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'rooms', roomId, 'directory', 'members'),
    (snap) => {
      if (!snap.exists()) {
        onData([]);
        return;
      }
      const rawMap = (snap.data()?.members || {}) as Record<string, Record<string, unknown>>;
      const list: RoomDirectoryEntry[] = Object.entries(rawMap).map(([uid, item]) => ({
        uid,
        displayName: String(item.displayName || ''),
        photoURL: String(item.photoURL || ''),
        roleIds: Array.isArray(item.roleIds) ? item.roleIds.map(String) : [],
        effectivePermissions: normalizePerms(item.effectivePermissions),
        joinedAtMs: Number(item.joinedAtMs || Date.now()),
      }));
      list.sort((a, b) => a.joinedAtMs - b.joinedAtMs);
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.GET, `rooms/${roomId}/directory/members`),
  );
}

export function subscribeRoomMembersForOwner(
  roomId: string,
  ownerId: string,
  isOwner: boolean,
  onData: (members: RoomMember[]) => void,
): Unsubscribe {
  if (!isOwner) {
    onData([]);
    return () => {};
  }
  return onSnapshot(
    query(collection(db, 'rooms', roomId, 'members'), where('ownerId', '==', ownerId)),
    (snap) => {
      const list: RoomMember[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          uid: String(data.uid || d.id),
          ownerId: String(data.ownerId || ownerId),
          displayName: String(data.displayName || ''),
          photoURL: String(data.photoURL || ''),
          roleIds: Array.isArray(data.roleIds) ? data.roleIds.map(String) : [],
          userPermissions: normalizePerms(data.userPermissions),
          effectivePermissions: normalizePerms(data.effectivePermissions),
          joinCode: String(data.joinCode || ''),
          joinedAtMs: toMs(data.joinedAt),
          updatedAtMs: toMs(data.updatedAt),
        };
      });
      list.sort((a, b) => a.joinedAtMs - b.joinedAtMs);
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, `rooms/${roomId}/members`),
  );
}

async function resolveDataUrlFromSoundItem(sound: SoundItem): Promise<string | undefined> {
  const rawUrl = sound.dataUrl;
  if (!rawUrl) return undefined;
  if (rawUrl.startsWith('data:')) {
    return rawUrl;
  }
  if (isAssetUri(rawUrl)) {
    const loaded = await loadAudioAssetDataUrl(rawUrl);
    return loaded || undefined;
  }
  return undefined;
}

export async function addSoundToRoom(
  room: Room,
  user: UserProfile,
  source: {
    soundItem?: SoundItem;
    title: string;
    category: string;
    duration: number;
    dataUrl?: string;
    synthPreset?: string;
    remoteUrl?: string;
    trimStart?: number;
    trimEnd?: number;
  },
): Promise<RoomSoundEntry> {
  const soundId = makeSoundId();
  let resolvedDataUrl = source.dataUrl;
  if (!resolvedDataUrl && source.soundItem) {
    resolvedDataUrl = await resolveDataUrlFromSoundItem(source.soundItem);
  }
  const remoteUrl =
    source.remoteUrl ||
    (source.soundItem?.dataUrl && !source.soundItem.dataUrl.startsWith('data:') && !isAssetUri(source.soundItem.dataUrl)
      ? source.soundItem.dataUrl
      : undefined);

  let hasAsset = false;
  let mimeType: string | undefined;

  if (resolvedDataUrl && resolvedDataUrl.startsWith('data:')) {
    const mimeMatch = /^data:([^;]+);/.exec(resolvedDataUrl);
    mimeType = mimeMatch?.[1] || 'audio/mpeg';

    if (resolvedDataUrl.length > CHUNK_SIZE * MAX_CHUNKS) {
      throw new Error('Ses dosyası oda paylaşımı için çok büyük (maksimum ~3.5 MB). Makara ile kısaltıp tekrar deneyebilirsiniz.');
    }

    hasAsset = true;
    const isInline = resolvedDataUrl.length <= INLINE_AUDIO_LIMIT;
    const chunks: string[] = [];
    if (!isInline) {
      for (let i = 0; i < resolvedDataUrl.length; i += CHUNK_SIZE) {
        chunks.push(resolvedDataUrl.slice(i, i + CHUNK_SIZE));
      }
    }

    try {
      await setDoc(doc(db, 'rooms', room.id, 'soundAssets', soundId), {
        soundId,
        ownerId: room.ownerId,
        addedByUid: user.uid,
        inlineAudio: isInline ? resolvedDataUrl : '',
        chunkCount: chunks.length,
        createdAt: serverTimestamp(),
      });
      if (chunks.length > 0) {
        const chunkBatch = writeBatch(db);
        chunks.forEach((chunkData, idx) => {
          chunkBatch.set(doc(db, 'rooms', room.id, 'soundAssets', soundId, 'chunks', String(idx)), {
            index: idx,
            addedByUid: user.uid,
            data: chunkData,
          });
        });
        await chunkBatch.commit();
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `rooms/${room.id}/soundAssets/${soundId}`);
    }
  }

  const now = Date.now();
  const entry: RoomSoundEntry = {
    id: soundId,
    title: source.title.trim().slice(0, 90) || 'Yeni Ses',
    category: source.category.trim().slice(0, 40) || 'Özel',
    duration: Number.isFinite(source.duration) ? Math.max(0, source.duration) : 0,
    addedByUid: user.uid,
    addedByName: sanitizeDisplayName(user.displayName),
    ...(source.synthPreset ? { synthPreset: source.synthPreset } : {}),
    ...(remoteUrl ? { remoteUrl } : {}),
    ...(mimeType ? { mimeType } : {}),
    hasAsset,
    ...(typeof source.trimStart === 'number' ? { trimStart: source.trimStart } : {}),
    ...(typeof source.trimEnd === 'number' ? { trimEnd: source.trimEnd } : {}),
    createdAtMs: now,
    updatedAtMs: now,
  };

  try {
    await updateDoc(doc(db, 'rooms', room.id, 'catalog', 'sounds'), {
      [`sounds.${soundId}`]: entry,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${room.id}/catalog/sounds`);
  }

  if (user.uid === room.ownerId) {
    await syncOwnerFriendFeed(room.ownerId);
  }

  return entry;
}

export async function editRoomSound(
  roomId: string,
  entry: RoomSoundEntry,
  patch: { title: string; category: string },
): Promise<void> {
  const updated: RoomSoundEntry = {
    ...entry,
    title: patch.title.trim().slice(0, 90) || entry.title,
    category: patch.category.trim().slice(0, 40) || entry.category,
    updatedAtMs: Date.now(),
  };
  try {
    await updateDoc(doc(db, 'rooms', roomId, 'catalog', 'sounds'), {
      [`sounds.${entry.id}`]: updated,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${roomId}/catalog/sounds`);
  }
}

export async function deleteRoomSound(
  room: Room,
  entry: RoomSoundEntry,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'rooms', room.id, 'catalog', 'sounds'), {
      [`sounds.${entry.id}`]: deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `rooms/${room.id}/catalog/sounds`);
  }

  if (entry.hasAsset) {
    try {
      const assetRef = doc(db, 'rooms', room.id, 'soundAssets', entry.id);
      const assetSnap = await getDoc(assetRef);
      if (assetSnap.exists()) {
        const chunkCount = Number(assetSnap.data()?.chunkCount || 0);
        const batch = writeBatch(db);
        for (let i = 0; i < chunkCount; i++) {
          batch.delete(doc(db, 'rooms', room.id, 'soundAssets', entry.id, 'chunks', String(i)));
        }
        batch.delete(assetRef);
        await batch.commit();
      }
    } catch {
      // ignore cleanup failure after catalog removal
    }
  }

  if (auth.currentUser?.uid === room.ownerId) {
    await syncOwnerFriendFeed(room.ownerId);
  }
}

const roomAssetCache = new Map<string, string>();

export async function fetchRoomSoundDataUrl(
  roomId: string,
  entry: RoomSoundEntry,
): Promise<string | undefined> {
  if (!entry.hasAsset) return entry.remoteUrl;
  const cacheKey = `${roomId}:${entry.id}:${entry.updatedAtMs}`;
  const cached = roomAssetCache.get(cacheKey);
  if (cached) return cached;

  let assetSnap;
  try {
    assetSnap = await getDoc(doc(db, 'rooms', roomId, 'soundAssets', entry.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `rooms/${roomId}/soundAssets/${entry.id}`);
  }
  if (!assetSnap.exists()) return entry.remoteUrl;

  const data = assetSnap.data();
  const inline = String(data.inlineAudio || '');
  if (inline) {
    roomAssetCache.set(cacheKey, inline);
    return inline;
  }

  const chunkCount = Number(data.chunkCount || 0);
  if (chunkCount <= 0) return entry.remoteUrl;

  const chunkSnaps = await Promise.all(
    Array.from({ length: chunkCount }, (_, idx) =>
      getDoc(doc(db, 'rooms', roomId, 'soundAssets', entry.id, 'chunks', String(idx))),
    ),
  );
  const fullDataUrl = chunkSnaps.map((s) => (s.exists() ? String(s.data()?.data || '') : '')).join('');
  if (fullDataUrl) {
    roomAssetCache.set(cacheKey, fullDataUrl);
    return fullDataUrl;
  }
  return entry.remoteUrl;
}
