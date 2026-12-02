import { BoardProfile, TelemetrySnapshot } from '../types/mesh';

export type HelpSectionId = 'power' | 'rf' | 'dfu' | 'transport';

export interface HelpTopic {
  id: HelpSectionId;
  title: string;
  subtitle: string;
  items: {
    term: string;
    badge: string;
    plainEnglish: string;
    targetRange: string;
  }[];
}

export const BOARD_PROFILES: Record<'p1-pro' | 'wio-l1-pro', BoardProfile> = {
  'p1-pro': {
    id: 'p1-pro',
    shortName: 'SenseCAP P1-Pro',
    fullName: 'Seeed Studio SenseCAP Solar Node P1-Pro',
    mcu: 'Nordic nRF52840',
    radio: 'Semtech SX1262 (915 MHz US)',
    powerSource: '5W Solar Panel + MPPT + 4x18650 Pack',
    uf2DriveLabel: 'SENSECAP_P1 / NRF52BOOT',
    firmwarePrefix: 'firmware-seeed-sensecap-solar-',
    antennaConnector: 'N-Female External Fiberglass',
    batteryChemistry: '1S Li-Ion 18650 (3.0V–4.20V)',
    notes: 'Built-in solar charge controller pauses charging below 0°C (32°F) to protect Li-Ion cells.'
  },
  'wio-l1-pro': {
    id: 'wio-l1-pro',
    shortName: 'Wio Tracker L1 Pro',
    fullName: 'Seeed Studio Wio Tracker L1 Pro',
    mcu: 'Nordic nRF52840',
    radio: 'Semtech SX1262 (915 MHz US)',
    powerSource: '2000mAh LiPo + USB-C 5V',
    uf2DriveLabel: 'WIO_L1_PRO / NRF52BOOT',
    firmwarePrefix: 'firmware-wio-tracker-l1-',
    antennaConnector: 'SMA / IPEX Whip or Stubby',
    batteryChemistry: '1S LiPo (3.2V–4.20V)',
    notes: 'Includes onboard L76K GNSS GPS + OLED screen. Double-tap Reset button to force UF2 bootloader.'
  }
};

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: 'power',
    title: '1. Battery, Solar & Channel Duty',
    subtitle: 'Understanding nRF52840 power curves and mesh airtime limits',
    items: [
      {
        term: 'Battery Voltage (V) & Charge (%)',
        badge: 'POWER',
        plainEnglish:
          'Single-cell Li-Ion/LiPo batteries top out at 4.20V (100%) and cut off around 3.20V (0%). Because nRF52840 radios sip power (~10–15 mA idle), a healthy 18650 pack runs for weeks without sun.',
        targetRange: '3.70V – 4.20V Healthy | < 3.45V Recharge Soon'
      },
      {
        term: 'Solar MPPT & Cold-Weather Cutoff',
        badge: 'SOLAR',
        plainEnglish:
          'On the SenseCAP P1-Pro, the solar MPPT controller harvests daylight into the 18650 pack. If internal board temperature drops below 0°C (32°F), the charger safely blocks charging current until the pack warms up.',
        targetRange: '4.15V–4.22V Float while charging in sun'
      },
      {
        term: 'Channel Utilization (ChUtil %)',
        badge: 'AIRTIME',
        plainEnglish:
          'How busy your LoRa frequency channel is across all nearby nodes combined. Above 25%, nodes start backing off telemetry broadcasts to prevent packet collisions.',
        targetRange: '< 15% Clean | > 25% Congested Mesh'
      },
      {
        term: 'Air TX Utilization (AirTX %)',
        badge: 'DUTY',
        plainEnglish:
          'How much airtime THIS specific node is spending transmitting. High AirTX drains battery faster and happens if GPS/Telemetry intervals are set too aggressively.',
        targetRange: '< 5% Normal | > 10% Heavy TX'
      }
    ]
  },
  {
    id: 'rf',
    title: '2. Antenna Readings (SNR, RSSI & Fade Margin)',
    subtitle: 'How to compare antennas accurately without an inline VNA',
    items: [
      {
        term: 'SNR (Signal-to-Noise Ratio)',
        badge: 'MOST IMPORTANT',
        plainEnglish:
          'How clearly the LoRa radio hears a packet above background RF static. LoRa can decode signals well below the noise floor (down to -20 dB on LongFast!). Higher positive numbers mean cleaner reception.',
        targetRange: '+5 to +12 dB Great | -15 to -20 dB Edge of Link'
      },
      {
        term: 'RSSI (Received Signal Strength)',
        badge: 'POWER LEVEL',
        plainEnglish:
          'Raw signal power arriving at your antenna port in dBm (always negative). Closer to 0 is stronger (-65 dBm is strong; -122 dBm is very weak).',
        targetRange: '-60 to -95 dBm Strong | < -118 dBm Weak'
      },
      {
        term: 'Fade Margin (dB)',
        badge: 'HEADROOM',
        plainEnglish:
          'How many decibels of signal cushion you have before packets drop completely (calculated against LongFast -20 dB SNR floor). Rain, wet leaves, and fog eat 6–12 dB of margin.',
        targetRange: '> 15 dB Weatherproof Link | < 6 dB Fragile'
      },
      {
        term: 'Antenna A/B Comparative Testing',
        badge: 'BENCHMARK',
        plainEnglish:
          'Keep both radios in the exact same spot, transmit a Traceroute/Ping to a fixed distant node, log Antenna A, swap to Antenna B, and compare average SNR & RSSI gains.',
        targetRange: '+3 dB Gain = 2x Effective Signal Power'
      }
    ]
  },
  {
    id: 'dfu',
    title: '3. nRF52840 UF2 Firmware Flashing',
    subtitle: 'Safe USB bootloader flashing for Seeed P1-Pro & Wio Tracker L1 Pro',
    items: [
      {
        term: 'Why nRF52840 Uses UF2 Drives',
        badge: 'BOOTLOADER',
        plainEnglish:
          'Unlike ESP32 boards that flash over raw serial streams, Nordic nRF52840 boards mount as a removable USB flash drive (e.g., NRF52BOOT) when placed in DFU mode. Dragging or writing the .uf2 file flashes the firmware and auto-reboots.',
        targetRange: 'Zero driver headaches on Windows, Mac, or Linux'
      },
      {
        term: 'Step 1: 1200-Baud Touch vs. Double-Reset',
        badge: 'TRIGGER',
        plainEnglish:
          'Opening and closing the USB serial port at 1200 bps tells Meshtastic firmware to reboot into the UF2 bootloader. If a board ever locks up, quickly double-clicking the physical RST button forces the exact same UF2 drive to appear.',
        targetRange: 'USB Data Cable Required (not charge-only)'
      },
      {
        term: 'Step 2: Direct UF2 Write',
        badge: 'FLASH',
        plainEnglish:
          'Select your official Meshtastic .uf2 firmware file for your exact board (SenseCAP Solar vs. Wio Tracker L1), then either use the direct drive writer button or copy the .uf2 file onto the mounted USB drive.',
        targetRange: 'Never unplug USB until the drive unmounts itself'
      }
    ]
  },
  {
    id: 'transport',
    title: '4. Bluetooth vs. USB Connection Rules',
    subtitle: 'Browser requirements and single-client BLE behavior',
    items: [
      {
        term: 'Wireless Bluetooth (Web Bluetooth)',
        badge: 'WIRELESS',
        plainEnglish:
          'Works in Chrome, Edge, and Brave on Windows, Mac, Linux, and Android. Gives full live telemetry, battery voltage, SNR/RSSI, and Traceroute pings without touching a cable.',
        targetRange: 'Disconnect phone Meshtastic app first (1 BLE slot)'
      },
      {
        term: 'Hardwired USB (Web Serial)',
        badge: 'USB CABLE',
        plainEnglish:
          'Gives the exact same live telemetry PLUS 1200-baud DFU bootloader triggering for firmware updates. Ideal when bench-testing on your laptop.',
        targetRange: '115200 baud default Meshtastic serial speed'
      },
      {
        term: 'Why It Must Run on Localhost / HTTPS',
        badge: 'SECURITY',
        plainEnglish:
          'Chrome and Edge block Web Bluetooth and Web Serial on raw file:// URLs for security. Running via Vite dev server (http://localhost:8080) unlocks both hardware APIs.',
        targetRange: 'http://localhost:8080 in Chrome or Edge'
      }
    ]
  }
];

export function translateLiveReading(snap: TelemetrySnapshot, profile: BoardProfile): {
  statusLevel: 'optimal' | 'caution' | 'warning';
  headline: string;
  details: string[];
} {
  const details: string[] = [];
  let statusLevel: 'optimal' | 'caution' | 'warning' = 'optimal';

  // Power interpretation
  if (snap.voltage >= 4.12) {
    details.push(
      `Battery is near full saturation (${snap.voltage.toFixed(2)}V / ${Math.min(100, snap.batteryLevel)}%). ${
        profile.id === 'p1-pro'
          ? 'Solar MPPT float state is healthy.'
          : 'LiPo cell is fully topped off.'
      }`
    );
  } else if (snap.voltage >= 3.65) {
    details.push(
      `Battery is in its normal flat discharge plateau (${snap.voltage.toFixed(2)}V / ${snap.batteryLevel}%). Plenty of runtime remaining.`
    );
  } else {
    statusLevel = 'warning';
    details.push(
      `Battery voltage is getting low (${snap.voltage.toFixed(2)}V / ${snap.batteryLevel}%). Connect USB-C or verify solar panel orientation.`
    );
  }

  // Channel duty interpretation
  if (snap.channelUtilization > 25) {
    if (statusLevel === 'optimal') statusLevel = 'caution';
    details.push(
      `Channel Utilization is elevated at ${snap.channelUtilization.toFixed(1)}% (>25% threshold). Local mesh traffic is busy; non-essential telemetry may throttle.`
    );
  } else {
    details.push(
      `LoRa channel airtime is clear (${snap.channelUtilization.toFixed(1)}% ChUtil, ${snap.airUtilTx.toFixed(1)}% local TX).`
    );
  }

  // RF link interpretation
  const fadeMargin = Math.max(0, snap.snr - -20);
  if (snap.snr >= 2) {
    details.push(
      `RF Link is strong: ${snap.snr.toFixed(1)} dB SNR (${snap.rssi} dBm RSSI) gives ${fadeMargin.toFixed(
        1
      )} dB of fade margin above the -20 dB LongFast decode floor.`
    );
  } else if (snap.snr >= -10) {
    if (statusLevel === 'optimal') statusLevel = 'caution';
    details.push(
      `RF Link is usable (${snap.snr.toFixed(1)} dB SNR / ${snap.rssi} dBm RSSI, ${fadeMargin.toFixed(
        1
      )} dB fade margin). Higher antenna elevation or gain would improve storm headroom.`
    );
  } else {
    statusLevel = 'warning';
    details.push(
      `RF Link is near the noise floor (${snap.snr.toFixed(1)} dB SNR / ${snap.rssi} dBm RSSI). Check coax connectors, antenna placement, or line-of-sight.`
    );
  }

  const headline =
    statusLevel === 'optimal'
      ? `${profile.shortName}: All Power, Airtime & RF Margins Nominal`
      : statusLevel === 'caution'
      ? `${profile.shortName}: Operational — Minor Airtime or Link Margin Notice`
      : `${profile.shortName}: Attention Needed on Battery or Weak RF Signal`;

  return { statusLevel, headline, details };
}
