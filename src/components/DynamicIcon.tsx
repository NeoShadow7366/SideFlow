import React from 'react';
import {
  Terminal,
  Globe,
  Music,
  MessageSquare,
  Figma,
  Database,
  Cpu,
  GitBranch,
  Share2,
  FileText,
  AppWindow,
  Folder,
  FolderOpen,
  Rocket,
  Check,
  FolderPlus,
  Mic,
  Code,
  Layers,
  Monitor,
  Zap,
  LucideProps,
} from 'lucide-react';
import { SideFlowIcon } from './SideFlowIcon';

const iconMap = {
  sideflow: SideFlowIcon,
  terminal: Terminal,
  globe: Globe,
  music: Music,
  'message-square': MessageSquare,
  figma: Figma,
  database: Database,
  cpu: Cpu,
  'git-branch': GitBranch,
  'share-2': Share2,
  'file-text': FileText,
  'app-window': AppWindow,
  folder: Folder,
  'folder-open': FolderOpen,
  rocket: Rocket,
  check: Check,
  'folder-plus': FolderPlus,
  mic: Mic,
  code: Code,
  layers: Layers,
  monitor: Monitor,
  zap: Zap,
} as const satisfies Record<string, React.ComponentType<LucideProps>>;

export type DynamicIconKey = keyof typeof iconMap;

export const DYNAMIC_ICON_LABELS: Record<DynamicIconKey, string> = {
  sideflow: 'SideFlow Brand',
  terminal: 'Terminal / CLI',
  globe: 'Browser / Web',
  music: 'Media / Audio',
  'message-square': 'Chat / Social',
  figma: 'Design / Creative',
  database: 'Database / Data',
  cpu: 'System Utility',
  'git-branch': 'Git / Version Control',
  'share-2': 'Diagram / Share',
  'file-text': 'Document / Note',
  'app-window': 'App Window',
  folder: 'Folder',
  'folder-open': 'Open Folder',
  rocket: 'Launcher / Rocket',
  check: 'Task / Check',
  'folder-plus': 'New Folder',
  mic: 'Voice / Microphone',
  code: 'Source Code',
  layers: 'Layers / Stack',
  monitor: 'Display / Monitor',
  zap: 'Quick Action / Zap',
};

export const DYNAMIC_ICON_KEYS = Object.keys(
  iconMap
) as readonly DynamicIconKey[];

export const DYNAMIC_ICON_CATALOG: readonly {
  key: DynamicIconKey;
  label: string;
}[] = DYNAMIC_ICON_KEYS.map((key) => ({
  key,
  label: DYNAMIC_ICON_LABELS[key],
}));

interface DynamicIconProps extends LucideProps {
  name: string;
}

export const DynamicIcon: React.FC<DynamicIconProps> = ({ name, ...props }) => {
  const IconComponent =
    (iconMap as Record<string, React.ComponentType<LucideProps>>)[name] ||
    AppWindow;
  return <IconComponent {...props} />;
};
