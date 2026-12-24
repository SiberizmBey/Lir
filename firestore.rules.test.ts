/**
 * Security TDD specification runner verifying the Dirty Dozen attack payloads
 * against Lir's Firestore security invariants.
 */

export interface DirtyDozenCase {
  id: string;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
  enforcedByRule: string;
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 'DD-01',
    name: 'Unverified Email Spoof',
    path: '/users/attacker',
    operation: 'create',
    payload: { uid: 'attacker', displayName: 'Evil', photoURL: '', friendCode: 'EVIL01' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'isVerified() checks request.auth.token.email_verified == true',
  },
  {
    id: 'DD-02',
    name: 'PII Leak Read',
    path: '/users/victim/private/info',
    operation: 'get',
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'isOwner(userId) on /users/{userId}/private/{docId}',
  },
  {
    id: 'DD-03',
    name: 'Self-Assigned Room Permissions on Join',
    path: '/rooms/room-1/members/attacker',
    operation: 'create',
    payload: {
      uid: 'attacker',
      ownerId: 'victim',
      roleIds: ['admin'],
      effectivePermissions: { addSound: true, editSound: true, deleteSound: true, editRoomName: true, viewMembers: true },
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'incoming().roleIds.size() == 0 && incoming().effectivePermissions == room.defaultPermissions',
  },
  {
    id: 'DD-04',
    name: 'Role Escalation Update',
    path: '/rooms/room-1/members/attacker',
    operation: 'update',
    payload: {
      effectivePermissions: { addSound: true, editSound: true, deleteSound: true, editRoomName: true, viewMembers: true },
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'isRoomOwner(roomId) required for member updates',
  },
  {
    id: 'DD-05',
    name: 'Shadow Field Injection',
    path: '/rooms/room-1',
    operation: 'create',
    payload: { id: 'room-1', ownerId: 'attacker', name: 'Test', isAdmin: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'data.keys().hasOnly([...])',
  },
  {
    id: 'DD-06',
    name: 'Unauthorized Member Directory Snooping',
    path: '/rooms/room-1/directory/members',
    operation: 'get',
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'isRoomOwner(roomId) || hasMemberPermission(roomId, "viewMembers")',
  },
  {
    id: 'DD-07',
    name: 'Unauthorized Sound Delete',
    path: '/rooms/room-1/catalog/sounds',
    operation: 'update',
    payload: { sounds: {} },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'hasMemberPermission(roomId, "deleteSound") required when keys are removed',
  },
  {
    id: 'DD-08',
    name: 'Unauthorized Room Rename',
    path: '/rooms/room-1',
    operation: 'update',
    payload: { name: 'Hacked Room' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'hasMemberPermission(roomId, "editRoomName") required for non-owner rename',
  },
  {
    id: 'DD-09',
    name: 'Post-Kick Sound Access',
    path: '/rooms/room-1/catalog/sounds',
    operation: 'get',
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'isRoomMember(roomId) checks exists(/rooms/$(roomId)/members/$(request.auth.uid))',
  },
  {
    id: 'DD-10',
    name: 'Friend Feed Scraping',
    path: '/users/victim/friendFeed/rooms',
    operation: 'get',
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'exists(/users/$(userId)/friends/$(request.auth.uid))',
  },
  {
    id: 'DD-11',
    name: 'Fake Friend Injection',
    path: '/users/victim/friends/attacker',
    operation: 'create',
    payload: { uid: 'attacker', displayName: 'Fake', photoURL: '', friendCode: 'FAKE1' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'getAfter(/friendRequests/...) status == "accepted"',
  },
  {
    id: 'DD-12',
    name: 'ID Poisoning / Resource Exhaustion',
    path: '/rooms/' + 'a'.repeat(200),
    operation: 'create',
    payload: { id: 'a'.repeat(200), name: 'x'.repeat(2000) },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'isValidId(roomId) && data.name.size() <= 80',
  },
];
