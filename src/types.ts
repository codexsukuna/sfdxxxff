export type Shift = 'day' | 'night';

export type DatasetDetail = 'sign' | 'plate' | 'language' | 'building';

export type ScreenStyle =
  | 'ceo'
  | 'dataset'
  | 'code'
  | 'scanner'
  | 'training'
  | 'design'
  | 'testing';

export type VendingItemId = 'chai' | 'biscuit' | 'samosa';

export interface VendingItem {
  id: VendingItemId;
  label: string;
  cost: number;
  energyGain: number;
  moodGain: number;
}

export interface AgentConfig {
  name: string;
  role: string;
  shift: Shift;
  seatIndex: number; // 0..6
  shirtColor: string;
  hairColor: string;
  skinTone: string;
  accentColor: string;
  deskTitle: string;
  taskLabel: string;
  screenStyle: ScreenStyle;
  pipelineLine: string;
}

export interface AgentState {
  coins: number;
  mood: number;
  energy: number;
  done: number;
}

export interface DatasetItem {
  file: string;
  size: number;
  label: string;
  details: DatasetDetail[];
  addedAt: string;
  shift: Shift;
}

export interface TeamTripPhoto {
  id: string;
  title: string;
  caption: string;
  addedAt: string;
}

export interface GitHubMeta {
  owner: string;
  repo: string;
  used: number; // estimated core-hours used this month
  lastCheck: number; // epoch ms
  csName: string;
  csState: string;
  isPublic?: boolean;
  coreCount?: number;
  monthlyLimit?: number;
}

export interface TrainingStats {
  queuedImages: number;
  trainedImages: number;
  batchCount: number;
  lastBatchLabel: string;
  activeStatus: 'idle' | 'collecting' | 'batch_delivered' | 'training_queued' | 'training_running';
  weekNumber: number;
  dayOfWeek: number; // 1..7 (Day 7 triggers Weekly Conference Meeting)
  weeklyMeetingsDone: number;
}

export interface OfficeState {
  shift: Shift;
  sel: number; // 0..6 selected seat index within current shift
  agents: Record<string, AgentState>;
  dataset: DatasetItem[];
  logs: string[];
  gh: GitHubMeta;
  tripPhotos: TeamTripPhoto[];
  autoRun?: boolean;
  cycleCount?: number;
  training?: TrainingStats;
}

export interface LocalSecrets {
  ghToken: string;
  telegramToken: string;
  aiApiKey: string;
}

export interface SpeechBubble {
  agentName: string;
  text: string;
  subtext?: string;
  expiresAt: number;
}

export interface AgentPose {
  name: string;
  x: number;
  y: number;
  facing: 'down' | 'up' | 'left' | 'right';
  walking: boolean;
  walkPhase: number;
  visible: boolean;
  bubble?: string;
  bubbleSub?: string;
  trail?: Array<{ x: number; y: number }>;
  highlightRing?: boolean;
  carryingBatch?: number;
  compactLabel?: boolean;
}
