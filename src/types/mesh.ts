export type BoardProfileId = 'p1-pro' | 'wio-l1-pro';

export type TransportMode = 'disconnected' | 'ble' | 'serial' | 'sim';

export interface BoardProfile {
  id: BoardProfileId;
  shortName: string;
  fullName: string;
  mcu: string;
  radio: string;
  powerSource: string;
  uf2DriveLabel: string;
  firmwarePrefix: string;
  antennaConnector: string;
  batteryChemistry: string;
  notes: string;
}

export interface TelemetrySnapshot {
  timestamp: number;
  batteryLevel: number;       // 0-100% (or >100 when external power plugged in on some firmware builds)
  voltage: number;            // Volts (e.g. 4.14V)
  channelUtilization: number; // % (0-100)
  airUtilTx: number;          // % (0-100)
  uptimeSeconds: number;
  temperatureC: number | null;
  solarWatts: number | null;
  chargeCurrentMa: number | null;
  snr: number;                // dB
  rssi: number;               // dBm
  hopsAway: number;
}

export interface DiscoveredNode {
  num: number;
  idHex: string;
  longName: string;
  shortName: string;
  hwModel: string;
  lastHeard: number;
  snr: number;
  rssi: number;
  hopsAway: number;
  batteryLevel?: number;
  voltage?: number;
}

export interface AntennaBenchmarkEntry {
  id: string;
  timestamp: string;
  antennaLabel: string;
  targetNode: string;
  rssi: number;
  snr: number;
  fadeMarginDb: number;
  hops: number;
  notes: string;
}

export interface PacketLogEntry {
  id: string;
  time: string;
  portnum: string;
  fromHex: string;
  toHex: string;
  snr?: number;
  rssi?: number;
  summary: string;
  rawJson: string;
}
