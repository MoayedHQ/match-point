export interface Command {
  name: string;
  args?: string;
  description: string;
}
export interface Message {
  id: number;
  src?: number;
  name: string;
  text: string;
  label?: string;
  avatar?: string;
  role?: string;
  roleColor?: string;
  nameColor?: string;
  system?: boolean;
  at: number;
}
export interface Blocked {
  id: number;
  name: string;
}
export interface Perms {
  warn: boolean;
  mute: boolean;
  ban: boolean;
  delete: boolean;
}
export interface Session {
  commands: Command[];
  blocks: Blocked[];
  perms: Perms;
  self: number;
}

export type Action = 'warn' | 'mute' | 'ban';
export type Overlay =
  { kind: 'menu'; message: Message } | { kind: 'form'; message: Message; action: Action } | { kind: 'blocks' } | null;
