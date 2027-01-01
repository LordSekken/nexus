# Nexus settings map

Nexus has one settings overlay with three roots: **User**, **Server** and **Channel**.
Every row that opens a new page pushes onto a stack. The header shows breadcrumbs for the
whole stack and a back button pops one level, so you always keep your place. The same
pattern works on desktop (left nav + content) and phone (list first, then one screen at a
time with a back button).

```
Settings
├── User Settings
│   ├── My Account            profile, email, status, custom status, password, 2FA,
│   │                         sign-in state / Log out / Sign in or create account
│   ├── Appearance            theme, font scale, cozy/compact messages
│   ├── Notifications         desktop, mentions only, sounds, unread badge, browser permission,
│   │                         test sound
│   ├── Voice & Video         input/output device, volumes, noise suppression, echo cancel, input mode
│   ├── Privacy & Safety      DMs from members, read receipts, typing indicator, friend requests
│   ├── Devices               signed-in devices, sign out
│   ├── Language              UI language preference
│   ├── Advanced              auto gain, spoilers
│   └── Developer             developer mode, copy app state, API endpoint list
├── Server Settings (per server, e.g. Nexus)
│   ├── Overview              name, icon, description, colour, counts, shortcuts
│   ├── Roles
│   │   └── @Role             (role picker list → one role)
│   │       ├── Permissions   server-level permissions with Allow/Inherit/Deny legend
│   │       ├── Colour & Display  name, colour, hoist, mentionable, delete role
│   │       └── Members       tick members to give/remove the role
│   ├── Emoji                 list, add, delete custom emoji
│   ├── Stickers              list, add, delete stickers
│   ├── Invites               create (channel, max uses, expiry), list, copy, delete
│   ├── Moderation            shortcuts to members/bans/audit + slowmode per channel
│   ├── Audit Log             actor, action, target, detail, time
│   ├── Integrations          webhooks, bots (tokens), custom slash commands
│   ├── Members               member list, role tags, kick, open profile
│   ├── Bans                  ban by name/id + reason, unban list
│   ├── Server Profile        preview card, description, banner colour
│   └── Delete Server         type server name to confirm (owner only)
├── Channel Settings (per channel, e.g. #design)
│   ├── Overview              name, topic, slowmode, category, save
│   ├── Permissions           role/member overwrites: Allow / Deny / Inherit
│   ├── Invites               invites that point at this channel
│   ├── Webhooks              channel webhooks: create, URL, delete
│   └── Delete Channel        type channel name to confirm
└── Category Settings (per category, e.g. Text Channels)
    ├── Overview              rename, list of channels inside
    ├── Permissions           category overwrites: Allow / Deny / Inherit
    └── Delete Category       channels stay, move to no category
```

## Nesting example

`Settings > Nexus > Roles > @Mod > Permissions`

1. Open the guild header menu and choose **Server Settings** (`Settings > Nexus > Overview`).
2. Choose **Roles** → screen `Settings > Nexus > Roles`.
3. Click **@Mod** → role home with three rows (`Permissions`, `Colour & Display`, `Members`).
4. Click **Permissions** → `Settings > Nexus > Roles > @Mod > Permissions`.
5. **Back** returns to `Settings > Nexus > Roles > @Mod` without losing the selected role.
   Clicking any breadcrumb jumps straight back to that level.

On a phone, the same path is: Channels tab → guild header → Server Settings → Roles → @Mod
→ Permissions. Breadcrumbs wrap, the back arrow is at the top left, and the close button is
at the top right.

## Permission inheritance

```
Server roles (@everyone + the member's roles)   ← base: Allow or Inherit (not granted)
        │
        ▼
Category overwrite                              ← Allow / Deny / Inherit per permission
        │  (applies to every channel in the category)
        ▼
Channel overwrite                               ← Allow / Deny / Inherit per permission
        │  (a thread inherits its parent channel first, then its own override)
        ▼
Effective permission for a member               ← Allowed / Denied, with the source shown
```

- **Allow** on a channel or category grants the permission even when the server does not.
- **Deny** removes it even when a role allows it.
- **Inherit** removes the overwrite for that target and lets the level above decide.
- Setting **Inherit** on both category and channel falls back to the server role.
- Members with **Administrator** bypass every overwrite; the matrix shows
  `Effective: Allowed (administrator)`.
- The database stores overwrites as `allow[]` and `deny[]` lists per target (role or member)
  per channel or category. There is no separate "inherit" row: inherit means the permission
  is in neither list.

### What each row in the Permissions matrix shows

For every permission (grouped into General, Membership, Text, Advanced) the row shows:

- **Server:** Allow or Inherit (from roles)
- **Category:** Allow / Deny / Inherit (when the target channel has a category)
- **Channel** (or **Category**): Allow / Deny / Inherit for the selected role or member
- **Effective:** Allowed or Denied, and the source (server role, category override, channel
  override, administrator, not granted)
- Three buttons: **Allow**, **Deny**, **Inherit**; the active one is pressed and coloured.

The selected target (role or member) is chosen with the Roles/Members switch and dropdown at
the top. Changes save immediately to `PUT /api/channels/<channelOrCategoryId>/permissions`
and the row updates from the server response.

## Role-level vs channel-level

- **Role → Permissions** sets the server base for that role. It has two states plus the
  legend: Allow turns it on; Inherit leaves it to @everyone (default). Deny is only a channel
  or category overwrite, where all three buttons exist.
- **Channel/Category → Permissions** is the three-state matrix above.

## Files

- `components/SettingsRoot.tsx` — overlay, nav, breadcrumbs/back stack, all screens.
- `components/settings/PermissionMatrix.tsx` — tri-state editor and effective result.
- `lib/permissions.ts` — permission list, inheritance engine and trace used on both server
  and client.
- `lib/store.ts` — `setOverwrite`, `getPermissionTrace`, role/channel/guild settings APIs.
