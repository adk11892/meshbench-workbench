import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Antenna,
  BatteryCharging,
  Bluetooth,
  BookOpen,
  Cpu,
  Download,
  FolderUp,
  HelpCircle,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Send,
  ShieldCheck,
  Sun,
  Terminal,
  Trash2,
  Usb,
  WifiOff,
  Zap
} from 'lucide-react';
import { BOARD_PROFILES, HelpSectionId } from './data/fieldGuide';
import { HelpModal } from './components/HelpModal';
import { formatNodeHex, RealMeshtasticBridge } from './services/meshtasticService';
import {
  AntennaBenchmarkEntry,
  BoardProfileId,
  DiscoveredNode,
  PacketLogEntry,
  TelemetrySnapshot,
  TransportMode
} from './types/mesh';

const INITIAL_TELEMETRY: Record<BoardProfileId, TelemetrySnapshot> = {
  'p1-pro': {
    timestamp: Date.now(),
    batteryLevel: 92,
    voltage: 4.14,
    channelUtilization: 11.4,
    airUtilTx: 2.3,
    uptimeSeconds: 418320,
    temperatureC: 18.4,
    solarWatts: 3.4,
    chargeCurrentMa: 680,
    snr: 7.5,
    rssi: -84,
    hopsAway: 0
  },
  'wio-l1-pro': {
    timestamp: Date.now(),
    batteryLevel: 84,
    voltage: 4.05,
    channelUtilization: 12.1,
    airUtilTx: 3.1,
    uptimeSeconds: 94210,
    temperatureC: 22.1,
    solarWatts: null,
    chargeCurrentMa: 450,
    snr: 5.0,
    rssi: -91,
    hopsAway: 0
  }
};

function formatUptime(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return `${d}d ${h}h ${m}m`;
}

export default function App() {
  const [selectedBoard, setSelectedBoard] = useState<BoardProfileId>('p1-pro');
  const [transportMode, setTransportMode] = useState<TransportMode>('sim');
  const [statusBanner, setStatusBanner] = useState<string>(
    'Bench Simulator active — Click Connect Bluetooth or Connect USB to stream live packets from your node.'
  );
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Live hardware node state
  const [myNodeNum, setMyNodeNum] = useState<number | null>(null);
  const [discoveredNodes, setDiscoveredNodes] = useState<Record<number, DiscoveredNode>>({});
  const [selectedTargetNode, setSelectedTargetNode] = useState<number | 'local'>('local');

  // Telemetry & history
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(INITIAL_TELEMETRY['p1-pro']);
  const [history, setHistory] = useState<TelemetrySnapshot[]>(() => {
    const now = Date.now();
    return Array.from({ length: 24 }, (_, idx) => ({
      ...INITIAL_TELEMETRY['p1-pro'],
      timestamp: now - (23 - idx) * 2000,
      voltage: Number((4.12 + Math.sin(idx / 4) * 0.02).toFixed(3)),
      channelUtilization: Number((10.8 + Math.cos(idx / 3) * 1.6).toFixed(1))
    }));
  });
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  // Antenna A/B Benchmark Logger
  const [antennaLabel, setAntennaLabel] = useState<string>('5.8 dBi Fiberglass N-Type');
  const [antennaNotes, setAntennaNotes] = useState<string>('Roof mast mount, clear LOS');
  const [benchmarks, setBenchmarks] = useState<AntennaBenchmarkEntry[]>([
    {
      id: 'seed-1',
      timestamp: '10:15:04',
      antennaLabel: 'Stock Rubber Duck Whip',
      targetNode: 'LaSalle Relay (!a84f12c0)',
      rssi: -104,
      snr: -2.5,
      fadeMarginDb: 17.5,
      hops: 0,
      notes: 'Baseline indoor window test'
    }
  ]);

  // Firmware UF2 Flasher State
  const [stagedUf2File, setStagedUf2File] = useState<File | null>(null);
  const [dfuStepStatus, setDfuStepStatus] = useState<string>('Ready — Stage your .uf2 firmware file or trigger 1200-baud DFU.');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Packet Inspector
  const [packets, setPackets] = useState<PacketLogEntry[]>([]);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(false);
  const [inspectorPaused, setInspectorPaused] = useState<boolean>(false);
  const inspectorPausedRef = useRef(false);
  inspectorPausedRef.current = inspectorPaused;

  // Help Modal
  const [helpOpen, setHelpOpen] = useState<boolean>(false);
  const [helpSection, setHelpSection] = useState<HelpSectionId>('power');

  const profile = BOARD_PROFILES[selectedBoard];

  const openHelp = (section: HelpSectionId) => {
    setHelpSection(section);
    setHelpOpen(true);
  };

  // Real Meshtastic Bridge Instance
  const bridgeRef = useRef<RealMeshtasticBridge | null>(null);
  if (!bridgeRef.current) {
    bridgeRef.current = new RealMeshtasticBridge({
      onStatusChange: (status, detail) => {
        if (status === 'disconnected') {
          setTransportMode('disconnected');
        }
        if (detail) setStatusBanner(detail);
      },
      onMyNodeInfo: (nodeNum) => {
        setMyNodeNum(nodeNum);
      },
      onNodeDiscovered: (node) => {
        setDiscoveredNodes((prev) => ({
          ...prev,
          [node.num]: { ...prev[node.num], ...node }
        }));
      },
      onTelemetry: (fromNodeNum, patch) => {
        // Update local telemetry if packet is from our attached node or if no local node ID is locked yet
        setTelemetry((prev) => {
          const isLocal = myNodeNum === null || fromNodeNum === myNodeNum;
          if (!isLocal && selectedTargetNode !== fromNodeNum) return prev;
          const next: TelemetrySnapshot = { ...prev, ...patch, timestamp: Date.now() };
          setHistory((h) => [...h.slice(-39), next]);
          return next;
        });
      },
      onRfMetrics: (fromNodeNum, snr, rssi, hopsAway) => {
        setDiscoveredNodes((prev) => {
          if (!prev[fromNodeNum]) return prev;
          return {
            ...prev,
            [fromNodeNum]: { ...prev[fromNodeNum], snr, rssi, hopsAway, lastHeard: Date.now() }
          };
        });
        setTelemetry((prev) => {
          const next = { ...prev, snr, rssi, hopsAway, timestamp: Date.now() };
          setHistory((h) => [...h.slice(-39), next]);
          return next;
        });
      },
      onPacketLog: (entry) => {
        if (inspectorPausedRef.current) return;
        setPackets((prev) => [entry, ...prev.slice(0, 49)]);
      }
    });
  }

  // Bench Simulator loop (runs ONLY when transportMode === 'sim')
  useEffect(() => {
    if (transportMode !== 'sim') return;
    const timer = setInterval(() => {
      setTelemetry((prev) => {
        const jitterV = (Math.random() - 0.5) * 0.012;
        const jitterCh = (Math.random() - 0.5) * 0.9;
        const jitterSnr = (Math.random() - 0.5) * 0.5;
        const next: TelemetrySnapshot = {
          ...prev,
          timestamp: Date.now(),
          voltage: Number(Math.max(3.25, Math.min(4.22, prev.voltage + jitterV)).toFixed(3)),
          channelUtilization: Number(Math.max(1.2, Math.min(48, prev.channelUtilization + jitterCh)).toFixed(1)),
          snr: Number(Math.max(-19.5, Math.min(12.5, prev.snr + jitterSnr)).toFixed(1)),
          rssi: Math.round(Math.max(-124, Math.min(-55, prev.rssi + (Math.random() - 0.5) * 2))),
          uptimeSeconds: prev.uptimeSeconds + 2
        };
        setHistory((h) => [...h.slice(-39), next]);
        return next;
      });
    }, 2000);
    return () => clearInterval(timer);
  }, [transportMode]);

  const handleSelectBoard = (id: BoardProfileId) => {
    setSelectedBoard(id);
    if (transportMode === 'sim') {
      const seed = { ...INITIAL_TELEMETRY[id], timestamp: Date.now() };
      setTelemetry(seed);
      setHistory((prev) => [...prev.slice(-23), seed]);
    }
  };

  const handleConnectBle = async () => {
    setErrorBanner(null);
    try {
      await bridgeRef.current!.connectBluetooth();
      setTransportMode('ble');
    } catch (err: any) {
      setErrorBanner(err?.message || 'Bluetooth connection cancelled or failed.');
    }
  };

  const handleConnectSerial = async () => {
    setErrorBanner(null);
    try {
      await bridgeRef.current!.connectSerial();
      setTransportMode('serial');
    } catch (err: any) {
      setErrorBanner(err?.message || 'USB Serial connection cancelled or failed.');
    }
  };

  const handleDisconnect = async () => {
    setErrorBanner(null);
    await bridgeRef.current!.disconnect();
    setTransportMode('disconnected');
  };

  const handleEnableSim = async () => {
    setErrorBanner(null);
    await bridgeRef.current!.disconnect();
    setTransportMode('sim');
    const seed = { ...INITIAL_TELEMETRY[selectedBoard], timestamp: Date.now() };
    setTelemetry(seed);
    setStatusBanner('Bench Simulator active — Using realistic nRF52840 test telemetry.');
  };

  const injectSimScenario = (scenario: 'normal' | 'cloud' | 'burst' | 'lowbatt') => {
    if (transportMode !== 'sim') {
      setErrorBanner('Scenario buttons only work in Bench Simulator mode so real node telemetry is never overwritten.');
      return;
    }
    setTelemetry((prev) => {
      if (scenario === 'normal') {
        return { ...prev, voltage: 4.14, batteryLevel: 92, solarWatts: 3.4, channelUtilization: 11.2, airUtilTx: 2.3, snr: 7.5, rssi: -84 };
      }
      if (scenario === 'cloud') {
        return { ...prev, voltage: 3.96, batteryLevel: 76, solarWatts: 0.2, channelUtilization: 12.0, snr: 6.0, rssi: -88 };
      }
      if (scenario === 'burst') {
        return { ...prev, channelUtilization: 31.8, airUtilTx: 11.4, snr: -1.5, rssi: -99 };
      }
      return { ...prev, voltage: 3.41, batteryLevel: 14, solarWatts: 0.0, snr: -12.0, rssi: -114 };
    });
  };

  const handleSendPing = async () => {
    setErrorBanner(null);
    const peerNums = Object.keys(discoveredNodes)
      .map(Number)
      .filter((n) => n !== myNodeNum);
    const targetNum =
      typeof selectedTargetNode === 'number'
        ? selectedTargetNode
        : peerNums.length > 0
        ? peerNums[0]
        : null;

    if (transportMode === 'ble' || transportMode === 'serial') {
      if (!targetNum) {
        setErrorBanner('No remote peer node discovered yet. Wait for a node packet or select a target node.');
        return;
      }
      try {
        await bridgeRef.current!.sendTraceroute(targetNum);
        setStatusBanner(`Traceroute ping transmitted to ${formatNodeHex(targetNum)}.`);
      } catch (err: any) {
        setErrorBanner(err?.message || 'Failed to transmit traceroute.');
      }
    } else {
      // Simulator ping
      setTelemetry((prev) => ({
        ...prev,
        snr: Number((prev.snr + (Math.random() * 1.4 - 0.5)).toFixed(1)),
        rssi: prev.rssi + Math.round(Math.random() * 4 - 2)
      }));
      setStatusBanner('Simulated Traceroute RF ping completed.');
    }
  };

  const handleLogAntennaBenchmark = () => {
    const fadeMarginDb = Number(Math.max(0, telemetry.snr - -20).toFixed(1));
    const targetName =
      typeof selectedTargetNode === 'number' && discoveredNodes[selectedTargetNode]
        ? `${discoveredNodes[selectedTargetNode].longName} (${discoveredNodes[selectedTargetNode].idHex})`
        : 'Local Mesh / Peer Link';

    const entry: AntennaBenchmarkEntry = {
      id: `${Date.now()}`,
      timestamp: new Date().toLocaleTimeString([], { hour12: false }),
      antennaLabel: antennaLabel.trim() || 'Unnamed Antenna',
      targetNode: targetName,
      rssi: telemetry.rssi,
      snr: telemetry.snr,
      fadeMarginDb,
      hops: telemetry.hopsAway,
      notes: antennaNotes.trim() || '—'
    };
    setBenchmarks((prev) => [entry, ...prev]);
  };

  const handleTrigger1200Dfu = async () => {
    setErrorBanner(null);
    try {
      setDfuStepStatus('Sending 1200-baud CDC touch to reboot nRF52840 into UF2 bootloader...');
      await bridgeRef.current!.trigger1200BaudDfu();
      setTransportMode('disconnected');
      setDfuStepStatus(
        `DFU triggered! Your computer should now mount ${profile.uf2DriveLabel} as a USB drive. Copy or write your .uf2 file onto it.`
      );
    } catch (err: any) {
      setDfuStepStatus('1200-baud trigger cancelled or failed. You can also double-click the physical RST button on the board.');
      setErrorBanner(err?.message || 'Could not trigger 1200-baud serial DFU.');
    }
  };

  const handleWriteUf2ToMountedDrive = async () => {
    setErrorBanner(null);
    if (!stagedUf2File) {
      setErrorBanner('Select a .uf2 firmware file first.');
      return;
    }
    if (!('showDirectoryPicker' in window)) {
      setErrorBanner(
        'Your browser does not support direct drive writing. Simply drag-and-drop the .uf2 file onto the mounted NRF52BOOT USB drive in File Explorer / Finder.'
      );
      return;
    }
    try {
      setDfuStepStatus(`Select the mounted ${profile.uf2DriveLabel} USB drive folder in the browser prompt...`);
      const dirHandle = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
      const fileHandle = await dirHandle.getFileHandle(stagedUf2File.name, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(stagedUf2File);
      await writable.close();
      setDfuStepStatus(
        `Success! Wrote ${stagedUf2File.name} to ${dirHandle.name}. The board will automatically flash and reboot in ~5 seconds.`
      );
    } catch (err: any) {
      setDfuStepStatus('Drive write cancelled. You can also copy the .uf2 file manually to the mounted USB drive.');
    }
  };

  // Radial SVG gauge math
  const clampedPct = Math.max(0, Math.min(100, telemetry.batteryLevel));
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const arcLength = circumference * 0.75; // 270 degree gauge
  const strokeDashoffset = arcLength - (arcLength * clampedPct) / 100;

  const fadeMargin = useMemo(() => Number(Math.max(0, telemetry.snr - -20).toFixed(1)), [telemetry.snr]);
  const peerList = useMemo(() => Object.values(discoveredNodes), [discoveredNodes]);

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Avionics Command Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#080c12]/90 backdrop-blur-md px-4 lg:px-6 py-3">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* Brand & Hardware Profile Switcher */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center text-cyan-400">
                <Radio className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold tracking-tight text-white text-sm">MESHBENCH</span>
                  <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                    nRF52840 LIVE
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">Seeed Studio Telemetry, RF & UF2 Workbench</p>
              </div>
            </div>

            {/* Device Profile Pills */}
            <div className="flex items-center bg-slate-900/90 p-1 rounded-lg border border-slate-800">
              {(['p1-pro', 'wio-l1-pro'] as BoardProfileId[]).map((id) => {
                const active = selectedBoard === id;
                return (
                  <button
                    key={id}
                    onClick={() => handleSelectBoard(id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                      active
                        ? 'bg-cyan-600 text-white shadow-sm'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {BOARD_PROFILES[id].shortName}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Connection Controls + Field Guide Button */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleConnectBle}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${
                transportMode === 'ble'
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                  : 'bg-slate-900 hover:bg-slate-800 text-cyan-300 border-cyan-500/40'
              }`}
            >
              <Bluetooth className="w-3.5 h-3.5" />
              {transportMode === 'ble' ? 'BLE Connected' : 'Connect Bluetooth'}
            </button>

            <button
              onClick={handleConnectSerial}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${
                transportMode === 'serial'
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                  : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-700'
              }`}
            >
              <Usb className="w-3.5 h-3.5" />
              {transportMode === 'serial' ? 'USB Serial Active' : 'Connect USB'}
            </button>

            {transportMode !== 'sim' ? (
              <button
                onClick={handleEnableSim}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white bg-slate-900 border border-slate-800"
                title="Switch back to built-in Bench Simulator"
              >
                <Play className="w-3.5 h-3.5" />
                Sim Mode
              </button>
            ) : (
              <span className="text-[11px] font-mono-num px-2.5 py-1.5 rounded-lg bg-amber-500/10 text-amber-300 border border-amber-500/30">
                SIMULATOR
              </span>
            )}

            {(transportMode === 'ble' || transportMode === 'serial') && (
              <button
                onClick={handleDisconnect}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs bg-rose-950/60 hover:bg-rose-900/70 text-rose-300 border border-rose-500/40"
              >
                <WifiOff className="w-3.5 h-3.5" />
                Disconnect
              </button>
            )}

            <button
              onClick={() => openHelp('power')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/40 transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5" />
              Help & Field Guide
            </button>
          </div>
        </div>
      </header>

      {/* Hardware Architecture & Status Strip */}
      <div className="border-b border-slate-800/80 bg-slate-950/60 px-4 lg:px-6 py-2">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3 text-slate-400">
            <span className="flex items-center gap-1.5 text-slate-200 font-medium">
              <Cpu className="w-3.5 h-3.5 text-cyan-400" />
              {profile.fullName}
            </span>
            <span className="hidden sm:inline text-slate-700">|</span>
            <span className="font-mono-num text-[11px]">{profile.mcu} • {profile.radio}</span>
            {myNodeNum && (
              <>
                <span className="text-slate-700">|</span>
                <span className="font-mono-num text-[11px] text-emerald-400">
                  Local ID: {formatNodeHex(myNodeNum)}
                </span>
              </>
            )}
          </div>
          <div className="text-[11px] font-mono-num text-cyan-300/90">{statusBanner}</div>
        </div>
      </div>

      {/* Error Alert Banner */}
      {errorBanner && (
        <div className="max-w-[1440px] w-full mx-auto px-4 lg:px-6 pt-3">
          <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-rose-950/70 border border-rose-500/40 text-xs text-rose-200">
            <span>{errorBanner}</span>
            <button onClick={() => setErrorBanner(null)} className="text-rose-300 hover:text-white underline">
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Workbench Grid */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 lg:px-6 py-5 space-y-5">
        {/* ROW 1: Power Gauge + Live Oscilloscope + Airtime/System */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Card 1: Battery & Solar Radial Gauge (4 cols) */}
          <section className="panel-card rounded-xl p-5 lg:col-span-4 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <BatteryCharging className="w-4 h-4 text-emerald-400" />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Power & Battery Pack
                </h2>
              </div>
              <button
                onClick={() => openHelp('power')}
                className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-cyan-300"
                title="Explain battery voltage & solar charging"
              >
                <HelpCircle className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-5 my-2">
              {/* SVG 270-deg Arc Gauge */}
              <div className="relative w-32 h-32 shrink-0 flex items-center justify-center">
                <svg className="w-32 h-32 -rotate-[225deg]" viewBox="0 0 128 128">
                  <circle
                    cx="64"
                    cy="64"
                    r={radius}
                    fill="none"
                    stroke="rgba(30,41,59,0.9)"
                    strokeWidth="10"
                    strokeDasharray={`${arcLength} ${circumference}`}
                    strokeLinecap="round"
                  />
                  <circle
                    cx="64"
                    cy="64"
                    r={radius}
                    fill="none"
                    stroke={telemetry.voltage >= 3.65 ? '#10b981' : '#f59e0b'}
                    strokeWidth="10"
                    strokeDasharray={`${arcLength} ${circumference}`}
                    strokeDashoffset={strokeDashoffset}
                    strokeLinecap="round"
                    className="transition-all duration-500"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-2xl font-bold font-mono-num text-white">
                    {telemetry.voltage.toFixed(2)}V
                  </span>
                  <span className="text-xs font-mono-num text-emerald-400">{clampedPct}%</span>
                </div>
              </div>

              <div className="flex-1 space-y-2.5 text-xs">
                <div className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800">
                  <div className="text-[11px] text-slate-400">Charge / Input</div>
                  <div className="font-mono-num font-semibold text-slate-100 mt-0.5 flex items-center gap-1.5">
                    {selectedBoard === 'p1-pro' ? (
                      <>
                        <Sun className="w-3.5 h-3.5 text-amber-400" />
                        {telemetry.solarWatts !== null ? `${telemetry.solarWatts.toFixed(1)} W Solar MPPT` : 'Solar MPPT Active'}
                      </>
                    ) : (
                      <>
                        <Zap className="w-3.5 h-3.5 text-cyan-400" />
                        {telemetry.chargeCurrentMa !== null ? `${telemetry.chargeCurrentMa} mA Charge` : 'USB-C / LiPo'}
                      </>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="p-2 rounded-lg bg-slate-900/90 border border-slate-800">
                    <div className="text-[10px] text-slate-400">Uptime</div>
                    <div className="font-mono-num text-xs text-slate-200 mt-0.5">
                      {formatUptime(telemetry.uptimeSeconds)}
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-900/90 border border-slate-800">
                    <div className="text-[10px] text-slate-400">Board Temp</div>
                    <div className="font-mono-num text-xs text-slate-200 mt-0.5">
                      {telemetry.temperatureC !== null ? `${telemetry.temperatureC.toFixed(1)}°C` : 'N/A'}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Simulator Scenario Triggers */}
            <div className="pt-3 mt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-[10px] font-mono-num text-slate-500">TEST STATES:</span>
              <div className="flex flex-wrap gap-1">
                <button
                  onClick={() => injectSimScenario('normal')}
                  className="px-2 py-0.5 rounded text-[11px] bg-slate-800 hover:bg-slate-700 text-slate-300"
                >
                  Normal Sun
                </button>
                <button
                  onClick={() => injectSimScenario('cloud')}
                  className="px-2 py-0.5 rounded text-[11px] bg-slate-800 hover:bg-slate-700 text-slate-300"
                >
                  Cloud Cover
                </button>
                <button
                  onClick={() => injectSimScenario('burst')}
                  className="px-2 py-0.5 rounded text-[11px] bg-slate-800 hover:bg-slate-700 text-amber-300"
                >
                  TX Burst
                </button>
                <button
                  onClick={() => injectSimScenario('lowbatt')}
                  className="px-2 py-0.5 rounded text-[11px] bg-slate-800 hover:bg-slate-700 text-rose-300"
                >
                  Low Batt
                </button>
              </div>
            </div>
          </section>

          {/* Card 2: Dual-Axis Live Telemetry Oscilloscope (5 cols) */}
          <section className="panel-card rounded-xl p-5 lg:col-span-5 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-cyan-400" />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Live Voltage & Channel Duty Scope
                </h2>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-mono-num">
                <span className="flex items-center gap-1 text-emerald-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" /> Voltage (V)
                </span>
                <span className="flex items-center gap-1 text-cyan-400">
                  <span className="w-2 h-2 rounded-full bg-cyan-400" /> ChUtil (%)
                </span>
              </div>
            </div>

            {/* Interactive SVG Chart */}
            <div className="relative h-44 w-full bg-slate-950/70 rounded-lg border border-slate-800/90 p-2">
              <svg
                className="w-full h-full overflow-visible"
                viewBox="0 0 400 140"
                preserveAspectRatio="none"
                onMouseLeave={() => setHoverIdx(null)}
              >
                {/* Gridlines */}
                {[28, 70, 112].map((y) => (
                  <line key={y} x1="0" y1={y} x2="400" y2={y} stroke="rgba(51,65,85,0.4)" strokeDasharray="3 3" />
                ))}

                {/* Voltage Polyline (3.2V - 4.3V mapped to 130..10) */}
                {history.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="#10b981"
                    strokeWidth="2.2"
                    points={history
                      .map((pt, i) => {
                        const x = (i / (history.length - 1)) * 400;
                        const normV = Math.max(0, Math.min(1, (pt.voltage - 3.2) / 1.1));
                        const y = 130 - normV * 115;
                        return `${x},${y}`;
                      })
                      .join(' ')}
                  />
                )}

                {/* Channel Util Polyline (0% - 50% mapped to 130..10) */}
                {history.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="#22d3ee"
                    strokeWidth="1.8"
                    strokeDasharray="4 2"
                    points={history
                      .map((pt, i) => {
                        const x = (i / (history.length - 1)) * 400;
                        const normC = Math.max(0, Math.min(1, pt.channelUtilization / 50));
                        const y = 130 - normC * 115;
                        return `${x},${y}`;
                      })
                      .join(' ')}
                  />
                )}

                {/* Hover Crosshair */}
                {hoverIdx !== null && history[hoverIdx] && (
                  <line
                    x1={(hoverIdx / Math.max(1, history.length - 1)) * 400}
                    y1="0"
                    x2={(hoverIdx / Math.max(1, history.length - 1)) * 400}
                    y2="140"
                    stroke="rgba(226,232,240,0.45)"
                    strokeWidth="1"
                  />
                )}

                {/* Invisible Hover Slices */}
                {history.map((_, i) => {
                  const sliceW = 400 / Math.max(1, history.length);
                  return (
                    <rect
                      key={i}
                      x={i * sliceW}
                      y="0"
                      width={sliceW}
                      height="140"
                      fill="transparent"
                      onMouseEnter={() => setHoverIdx(i)}
                    />
                  );
                })}
              </svg>

              {hoverIdx !== null && history[hoverIdx] && (
                <div className="absolute top-2 left-2 px-2.5 py-1 rounded bg-slate-900/95 border border-slate-700 text-[11px] font-mono-num text-slate-200 pointer-events-none">
                  {new Date(history[hoverIdx].timestamp).toLocaleTimeString([], { hour12: false })} •{' '}
                  <span className="text-emerald-400">{history[hoverIdx].voltage.toFixed(2)}V</span> •{' '}
                  <span className="text-cyan-400">{history[hoverIdx].channelUtilization.toFixed(1)}% ChUtil</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-400 mt-2">
              <span>Rolling {history.length} samples</span>
              <span className="font-mono-num text-slate-300">Chemistry: {profile.batteryChemistry}</span>
            </div>
          </section>

          {/* Card 3: LoRa Airtime & Mesh Utilization (3 cols) */}
          <section className="panel-card rounded-xl p-5 lg:col-span-3 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                LoRa Airtime Duty
              </h2>
              <button
                onClick={() => openHelp('power')}
                className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-cyan-300"
                title="Explain Channel Utilization & Air TX"
              >
                <HelpCircle className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              {/* Channel Utilization */}
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-400">Channel Utilization</span>
                  <span
                    className={`font-mono-num font-semibold ${
                      telemetry.channelUtilization > 25 ? 'text-amber-400' : 'text-cyan-300'
                    }`}
                  >
                    {telemetry.channelUtilization.toFixed(1)}%
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden relative">
                  <div
                    className={`h-full transition-all duration-300 ${
                      telemetry.channelUtilization > 25 ? 'bg-amber-400' : 'bg-cyan-400'
                    }`}
                    style={{ width: `${Math.min(100, telemetry.channelUtilization * 2)}%` }}
                  />
                </div>
                <div className="flex justify-between text-[10px] font-mono-num text-slate-500 mt-1">
                  <span>0%</span>
                  <span>25% Throttle Limit</span>
                  <span>50%</span>
                </div>
              </div>

              {/* Air TX Utilization */}
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-400">Local Air TX Duty</span>
                  <span className="font-mono-num font-semibold text-emerald-400">
                    {telemetry.airUtilTx.toFixed(1)}%
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-300"
                    style={{ width: `${Math.min(100, telemetry.airUtilTx * 5)}%` }}
                  />
                </div>
                <div className="flex justify-between text-[10px] font-mono-num text-slate-500 mt-1">
                  <span>0%</span>
                  <span>10% Heavy TX</span>
                  <span>20%</span>
                </div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-800/80 text-[11px] text-slate-400 leading-relaxed">
              {profile.notes}
            </div>
          </section>
        </div>

        {/* ROW 2: Antenna & RF Link Analyzer + nRF52840 UF2 Firmware Flasher */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Antenna & RF Link Analyzer (7 cols) */}
          <section className="panel-card rounded-xl p-5 lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Antenna className="w-4 h-4 text-cyan-400" />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Antenna & RF Link Analyzer
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={selectedTargetNode}
                  onChange={(e) =>
                    setSelectedTargetNode(e.target.value === 'local' ? 'local' : Number(e.target.value))
                  }
                  className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-200"
                >
                  <option value="local">Active Mesh Link ({peerList.length} nodes seen)</option>
                  {peerList.map((n) => (
                    <option key={n.num} value={n.num}>
                      {n.longName} ({n.idHex}) • SNR {n.snr}dB
                    </option>
                  ))}
                </select>

                <button
                  onClick={handleSendPing}
                  className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-medium transition-colors"
                >
                  <Send className="w-3 h-3" />
                  Ping / Traceroute
                </button>

                <button
                  onClick={() => openHelp('rf')}
                  className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-cyan-300"
                  title="Explain SNR, RSSI & Fade Margin"
                >
                  <HelpCircle className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* 3 RF Metric Boxes */}
            <div className="grid grid-cols-3 gap-3">
              <div className="p-3.5 rounded-lg bg-slate-900/90 border border-slate-800">
                <div className="text-[11px] text-slate-400">SNR (Signal/Noise)</div>
                <div
                  className={`text-xl font-bold font-mono-num mt-1 ${
                    telemetry.snr >= 0 ? 'text-emerald-400' : telemetry.snr >= -12 ? 'text-amber-400' : 'text-rose-400'
                  }`}
                >
                  {telemetry.snr > 0 ? `+${telemetry.snr.toFixed(1)}` : telemetry.snr.toFixed(1)} dB
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">Floor: -20.0 dB (LongFast)</div>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-900/90 border border-slate-800">
                <div className="text-[11px] text-slate-400">RSSI (Signal Power)</div>
                <div className="text-xl font-bold font-mono-num text-cyan-300 mt-1">
                  {telemetry.rssi} dBm
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">Connector: {profile.antennaConnector}</div>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-900/90 border border-slate-800">
                <div className="text-[11px] text-slate-400">Fade Margin Headroom</div>
                <div className="text-xl font-bold font-mono-num text-white mt-1">
                  {fadeMargin.toFixed(1)} dB
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {fadeMargin >= 15 ? 'Weatherproof margin' : 'Marginal headroom'}
                </div>
              </div>
            </div>

            {/* Antenna A/B Comparative Logger */}
            <div className="p-3.5 rounded-lg bg-slate-950/70 border border-slate-800/90 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={antennaLabel}
                  onChange={(e) => setAntennaLabel(e.target.value)}
                  placeholder="Antenna model (e.g., 5.8 dBi Fiberglass)"
                  className="flex-1 min-w-[180px] bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-slate-500"
                />
                <input
                  type="text"
                  value={antennaNotes}
                  onChange={(e) => setAntennaNotes(e.target.value)}
                  placeholder="Mount / location notes"
                  className="flex-1 min-w-[150px] bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-slate-500"
                />
                <button
                  onClick={handleLogAntennaBenchmark}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Log Reading
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                      <th className="py-1.5 pr-2">Time</th>
                      <th className="py-1.5 pr-2">Antenna Tested</th>
                      <th className="py-1.5 pr-2">SNR</th>
                      <th className="py-1.5 pr-2">RSSI</th>
                      <th className="py-1.5 pr-2">Margin</th>
                      <th className="py-1.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono-num">
                    {benchmarks.map((row) => (
                      <tr key={row.id} className="text-slate-200">
                        <td className="py-1.5 pr-2 text-slate-400">{row.timestamp}</td>
                        <td className="py-1.5 pr-2 font-sans">
                          <div className="font-medium text-white">{row.antennaLabel}</div>
                          <div className="text-[10px] text-slate-400">{row.notes}</div>
                        </td>
                        <td className="py-1.5 pr-2 text-emerald-400">
                          {row.snr > 0 ? `+${row.snr}` : row.snr} dB
                        </td>
                        <td className="py-1.5 pr-2 text-cyan-300">{row.rssi} dBm</td>
                        <td className="py-1.5 pr-2">{row.fadeMarginDb} dB</td>
                        <td className="py-1.5 text-right">
                          <button
                            onClick={() => setBenchmarks((b) => b.filter((x) => x.id !== row.id))}
                            className="p-1 text-slate-500 hover:text-rose-400"
                            title="Delete entry"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* nRF52840 UF2 Firmware Flasher (5 cols) */}
          <section className="panel-card rounded-xl p-5 lg:col-span-5 flex flex-col justify-between space-y-4">
            <div>
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-amber-400" />
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    nRF52840 UF2 Firmware Flasher
                  </h2>
                </div>
                <button
                  onClick={() => openHelp('dfu')}
                  className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-cyan-300"
                  title="How nRF52840 UF2 flashing works"
                >
                  <HelpCircle className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                {/* Step 1: Stage UF2 */}
                <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-800">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="font-semibold text-slate-200">1. Stage Official .uf2 Firmware</span>
                    <span className="text-[10px] font-mono-num text-slate-400">{profile.firmwarePrefix}*.uf2</span>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".uf2"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      setStagedUf2File(f);
                      if (f) setDfuStepStatus(`Staged ${f.name} (${(f.size / 1024).toFixed(1)} KB). Ready for DFU.`);
                    }}
                    className="hidden"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                    >
                      <FolderUp className="w-3.5 h-3.5 text-cyan-400" />
                      {stagedUf2File ? 'Change .uf2 File' : 'Select .uf2 File'}
                    </button>
                    <span className="font-mono-num text-[11px] text-slate-400 truncate">
                      {stagedUf2File ? stagedUf2File.name : 'No file selected'}
                    </span>
                  </div>
                </div>

                {/* Step 2: Enter DFU */}
                <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-800">
                  <div className="font-semibold text-slate-200 mb-1">2. Reboot Board into UF2 Bootloader</div>
                  <p className="text-[11px] text-slate-400 mb-2">
                    Triggers the 1200-baud USB serial reset so <span className="font-mono-num text-slate-300">{profile.uf2DriveLabel}</span> mounts as a USB drive.
                  </p>
                  <button
                    onClick={handleTrigger1200Dfu}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600/90 hover:bg-amber-500 text-white font-medium"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Trigger 1200-Baud DFU Reset
                  </button>
                </div>

                {/* Step 3: Write UF2 to Mounted Drive */}
                <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-800">
                  <div className="font-semibold text-slate-200 mb-1">3. Flash Staged Firmware to Drive</div>
                  <p className="text-[11px] text-slate-400 mb-2">
                    Select the mounted USB boot drive to copy the <span className="font-mono-num">.uf2</span> image directly, or drag-and-drop it in File Explorer.
                  </p>
                  <button
                    onClick={handleWriteUf2ToMountedDrive}
                    disabled={!stagedUf2File}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:pointer-events-none text-white font-medium"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Write .uf2 to Mounted USB Drive
                  </button>
                </div>
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-950/90 border border-slate-800 text-[11px] font-mono-num text-cyan-300">
              {dfuStepStatus}
            </div>
          </section>
        </div>

        {/* ROW 3: Collapsible Live Protobuf Packet Inspector */}
        <section className="panel-card rounded-xl overflow-hidden">
          <div className="px-5 py-3 flex items-center justify-between bg-slate-900/60">
            <button
              onClick={() => setInspectorOpen((o) => !o)}
              className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300 hover:text-white"
            >
              <Terminal className="w-4 h-4 text-cyan-400" />
              Live Protobuf Packet Inspector ({packets.length} captured)
              <span className="text-[10px] font-mono-num text-slate-400">
                {inspectorOpen ? '▲ Collapse' : '▼ Expand'}
              </span>
            </button>

            {inspectorOpen && (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setInspectorPaused((p) => !p)}
                  className="px-2.5 py-1 rounded text-xs bg-slate-800 hover:bg-slate-700 text-slate-200"
                >
                  {inspectorPaused ? 'Resume Stream' : 'Pause Stream'}
                </button>
                <button
                  onClick={() => setPackets([])}
                  className="px-2.5 py-1 rounded text-xs bg-slate-800 hover:bg-slate-700 text-slate-300"
                >
                  Clear
                </button>
              </div>
            )}
          </div>

          {inspectorOpen && (
            <div className="p-4 max-h-64 overflow-y-auto divide-y divide-slate-800/80 font-mono-num text-xs">
              {packets.length === 0 ? (
                <div className="py-6 text-center text-slate-500 font-sans">
                  No real packets captured yet. Connect your node via Bluetooth or USB Serial to inspect live FromRadio protobuf frames.
                </div>
              ) : (
                packets.map((pkt) => (
                  <details key={pkt.id} className="py-2 group">
                    <summary className="cursor-pointer flex flex-wrap items-center justify-between gap-2 text-slate-300 hover:text-white">
                      <div className="flex items-center gap-2">
                        <span className="text-slate-500">{pkt.time}</span>
                        <span className="px-1.5 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/30 text-[10px]">
                          {pkt.portnum}
                        </span>
                        <span>{pkt.summary}</span>
                      </div>
                      <span className="text-[11px] text-slate-400">
                        {pkt.snr !== undefined ? `SNR ${pkt.snr}dB` : ''} {pkt.rssi !== undefined ? `RSSI ${pkt.rssi}dBm` : ''}
                      </span>
                    </summary>
                    <pre className="mt-2 p-3 rounded bg-slate-950 border border-slate-800 text-[11px] text-emerald-300 overflow-x-auto">
                      {pkt.rawJson}
                    </pre>
                  </details>
                ))
              )}
            </div>
          )}
        </section>
      </main>

      {/* Help & Field Guide Modal */}
      <HelpModal
        isOpen={helpOpen}
        activeSection={helpSection}
        onSelectSection={setHelpSection}
        onClose={() => setHelpOpen(false)}
        telemetry={telemetry}
        profile={profile}
      />
    </div>
  );
}
