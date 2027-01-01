export type Member = {
  id: string;
  name: string;
  color: string; // avatar background
  online: boolean;
  bot?: boolean;
  role?: string;
};

export type Reaction = {
  emoji: string;
  count: number;
  me: boolean; // "me" = the current user (id "me")
};

export type Message = {
  id: string;
  channelId: string;
  authorId: string;
  text: string;
  ts: string; // ISO timestamp
  editedAt?: string;
  kind?: "text" | "action"; // action = /me italic message
  reactions: Reaction[];
};

export type Channel = {
  id: string;
  name: string;
  topic: string;
  unread: number;
  dm?: boolean;
};

export type Bootstrap = {
  channels: Channel[];
  members: Member[];
  me: string; // current user id
};
