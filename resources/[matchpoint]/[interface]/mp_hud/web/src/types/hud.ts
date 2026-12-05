export interface HudData {
  health: number;
  armour: number;
  playerName: string;
  serverId: string;
  avatar: string;
  source: string;
}

export interface WeaponData {
  visible: boolean;
  weapon: string;
  ammo: number;
  reserve: number;
}

export interface VoiceData {
  talking: boolean;
  range: number;
}

export interface VehicleData {
  inVehicle: boolean;
  speed: number;
  speedUnit: string;
  fuel: number;
  gear?: number | string;
  seatbelt?: boolean;
}

export interface ConfigData {
  scale: number;
  healthConfig: {
    LowThreshold: number;
    CriticalThreshold: number;
    SmoothTransition: boolean;
  };
  avatarConfig: {
    Enabled: boolean;
    Fallback: string;
  };
  weaponImagePath: string;
  useInventoryImages?: boolean;
  WeaponHUD?: {
    HideWhenUnarmed: boolean;
  };
  vehicleConfig?: {
    Enabled: boolean;
    SpeedUnit: string;
    PlayerHudVehicleBottom: string;
  };
}
